import type { FastifyInstance } from "fastify";
import { prisma } from "../../prisma.js";
import { UUID_PATTERN, uuidParam } from "../../schemas/common.js";

const STOCK_UNITS = ["KG", "G", "L", "ML", "PIEZA"];

const recipeBodySchema = {
  type: "object",
  required: ["name", "instructions", "productId", "yieldQty", "yieldUnit", "items"],
  additionalProperties: false,
  properties: {
    name: { type: "string", minLength: 1, maxLength: 150 },
    instructions: { type: "string", minLength: 1, maxLength: 5000 },
    productId: { type: "string", pattern: UUID_PATTERN },
    yieldQty: { type: "number", exclusiveMinimum: 0, maximum: 100000 },
    yieldUnit: { type: "string", enum: STOCK_UNITS },
    // Validación de Recetas: no se permiten recetas sin insumos.
    items: {
      type: "array",
      minItems: 1,
      maxItems: 100,
      items: {
        type: "object",
        required: ["insumoId", "quantity"],
        additionalProperties: false,
        properties: {
          insumoId: { type: "string", pattern: UUID_PATTERN },
          quantity: { type: "number", exclusiveMinimum: 0, maximum: 100000 },
        },
      },
    },
  },
};

const listQuerySchema = {
  type: "object",
  additionalProperties: false,
  properties: {
    search: { type: "string", maxLength: 150 },
    categoryId: { type: "string", pattern: UUID_PATTERN },
    status: { type: "string", enum: ["activo", "inactivo"] },
  },
};

type RecipeBody = {
  name: string;
  instructions: string;
  productId: string;
  yieldQty: number;
  yieldUnit: string;
  items: { insumoId: string; quantity: number }[];
};

const canManageRecipes = ["ADMIN", "INVENTARIO"] as const;

const recipeInclude = {
  product: { include: { category: true } },
  items: { include: { insumo: true } },
} as const;

type RecipeWithRelations = NonNullable<
  Awaited<ReturnType<typeof prisma.recipe.findFirst<{ include: typeof recipeInclude }>>>
>;

// Costos calculados siempre a partir del costo base actual de cada insumo
// (cantidad × costo base), nunca enviados por el cliente.
function withComputedFields(recipe: RecipeWithRelations) {
  const totalCost = recipe.items.reduce(
    (sum, item) => sum + Number(item.quantity) * Number(item.insumo.baseCost),
    0,
  );
  const yieldQty = Number(recipe.yieldQty);
  // Cuántas veces se puede preparar la receta con el stock actual de insumos.
  const possibleBatches = recipe.items.length
    ? Math.floor(
        Math.min(...recipe.items.map((i) => Number(i.insumo.currentStock) / Number(i.quantity))),
      )
    : 0;

  return {
    ...recipe,
    ingredientCount: recipe.items.length,
    totalCost: Math.round(totalCost * 100) / 100,
    unitCost: yieldQty > 0 ? Math.round((totalCost / yieldQty) * 100) / 100 : 0,
    productStock: Number(recipe.product.stock),
    possibleBatches,
  };
}

async function validateRecipeRefs(app: FastifyInstance, body: RecipeBody) {
  const product = await prisma.product.findUnique({ where: { id: body.productId } });
  if (!product?.active) throw app.httpErrors.badRequest("Producto final inválido.");

  const insumoIds = body.items.map((i) => i.insumoId);
  if (new Set(insumoIds).size !== insumoIds.length) {
    throw app.httpErrors.badRequest("Un insumo aparece más de una vez en la receta.");
  }

  // RNF4 de Insumos: los insumos inactivos no pueden usarse en recetas.
  const activeCount = await prisma.insumo.count({ where: { id: { in: insumoIds }, active: true } });
  if (activeCount !== insumoIds.length) {
    throw app.httpErrors.badRequest("Uno o más insumos no existen o están inactivos.");
  }
}

export async function recipesRoutes(app: FastifyInstance) {
  app.get(
    "/recipes",
    {
      onRequest: [app.authenticate, app.authorize([...canManageRecipes])],
      schema: { querystring: listQuerySchema },
    },
    async (request, reply) => {
      const { search, categoryId, status } = request.query as {
        search?: string;
        categoryId?: string;
        status?: "activo" | "inactivo";
      };

      const recipes = await prisma.recipe.findMany({
        where: {
          ...(status ? { active: status === "activo" } : {}),
          ...(categoryId ? { product: { categoryId } } : {}),
          ...(search
            ? {
                OR: [
                  { name: { contains: search, mode: "insensitive" } },
                  { product: { name: { contains: search, mode: "insensitive" } } },
                ],
              }
            : {}),
        },
        include: recipeInclude,
        orderBy: { name: "asc" },
      });

      const computed = recipes.map(withComputedFields);
      const activeRecipes = computed.filter((r) => r.active);
      // Stock disponible de los productos finales asociados a recetas
      // activas (cada producto se cuenta una sola vez).
      const productStock = new Map(activeRecipes.map((r) => [r.productId, r.productStock]));

      return reply.send({
        recipes: computed,
        metrics: {
          total: computed.length,
          active: activeRecipes.length,
          availableStock: [...productStock.values()].reduce((sum, s) => sum + s, 0),
        },
      });
    },
  );

  app.get(
    "/recipes/:id",
    {
      onRequest: [app.authenticate, app.authorize([...canManageRecipes])],
      schema: { params: uuidParam },
    },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const recipe = await prisma.recipe.findUnique({ where: { id }, include: recipeInclude });
      if (!recipe) throw app.httpErrors.notFound("Receta no encontrada.");
      return reply.send({ recipe: withComputedFields(recipe) });
    },
  );

  app.post(
    "/recipes",
    {
      onRequest: [app.authenticate, app.authorize([...canManageRecipes])],
      schema: { body: recipeBodySchema },
    },
    async (request, reply) => {
      const body = request.body as RecipeBody;

      const existing = await prisma.recipe.findUnique({ where: { name: body.name } });
      if (existing) throw app.httpErrors.conflict("Ya existe una receta con ese nombre.");
      await validateRecipeRefs(app, body);

      const recipe = await prisma.recipe.create({
        data: {
          name: body.name,
          instructions: body.instructions,
          productId: body.productId,
          yieldQty: body.yieldQty,
          yieldUnit: body.yieldUnit as never,
          items: { create: body.items },
        },
        include: recipeInclude,
      });

      await prisma.auditLog.create({
        data: { action: "RECIPE_CREATED", entityType: "Recipe", entityId: recipe.id, userId: request.user.sub },
      });
      return reply.code(201).send({ recipe: withComputedFields(recipe) });
    },
  );

  app.put(
    "/recipes/:id",
    {
      onRequest: [app.authenticate, app.authorize([...canManageRecipes])],
      schema: { params: uuidParam, body: recipeBodySchema },
    },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const body = request.body as RecipeBody;

      const current = await prisma.recipe.findUnique({ where: { id } });
      if (!current) throw app.httpErrors.notFound("Receta no encontrada.");

      const nameTaken = await prisma.recipe.findFirst({ where: { name: body.name, NOT: { id } } });
      if (nameTaken) throw app.httpErrors.conflict("Ya existe una receta con ese nombre.");
      await validateRecipeRefs(app, body);

      // Los ingredientes se reemplazan completos en una sola transacción.
      const recipe = await prisma.$transaction(async (tx) => {
        await tx.recipeItem.deleteMany({ where: { recipeId: id } });
        return tx.recipe.update({
          where: { id },
          data: {
            name: body.name,
            instructions: body.instructions,
            productId: body.productId,
            yieldQty: body.yieldQty,
            yieldUnit: body.yieldUnit as never,
            items: { create: body.items },
          },
          include: recipeInclude,
        });
      });

      await prisma.auditLog.create({
        data: { action: "RECIPE_UPDATED", entityType: "Recipe", entityId: id, userId: request.user.sub },
      });
      return reply.send({ recipe: withComputedFields(recipe) });
    },
  );

  app.patch(
    "/recipes/:id/deactivate",
    {
      onRequest: [app.authenticate, app.authorize([...canManageRecipes])],
      schema: { params: uuidParam },
    },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const current = await prisma.recipe.findUnique({ where: { id } });
      if (!current) throw app.httpErrors.notFound("Receta no encontrada.");

      const recipe = await prisma.recipe.update({
        where: { id },
        data: { active: false },
        include: recipeInclude,
      });
      await prisma.auditLog.create({
        data: { action: "RECIPE_DEACTIVATED", entityType: "Recipe", entityId: id, userId: request.user.sub },
      });
      return reply.send({ recipe: withComputedFields(recipe) });
    },
  );
}
