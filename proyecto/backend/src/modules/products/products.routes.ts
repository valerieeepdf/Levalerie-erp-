import type { FastifyInstance } from "fastify";
import { prisma } from "../../prisma.js";
import { UUID_PATTERN, uuidParam } from "../../schemas/common.js";

const STOCK_UNITS = ["KG", "G", "L", "ML", "PIEZA"];

const productBodySchema = {
  type: "object",
  required: ["name", "description", "type", "categoryId", "price", "initialStock", "unit"],
  additionalProperties: false,
  properties: {
    name: { type: "string", minLength: 1, maxLength: 150 },
    description: { type: "string", minLength: 1, maxLength: 500 },
    type: { type: "string", minLength: 1, maxLength: 80 },
    categoryId: { type: "string", pattern: UUID_PATTERN },
    imageUrl: { type: "string", maxLength: 300 },
    unit: { type: "string", enum: STOCK_UNITS },
    price: { type: "number", exclusiveMinimum: 0 },
    initialStock: { type: "number", minimum: 0 },
  },
};

const productUpdateSchema = {
  type: "object",
  required: ["name", "description", "type", "categoryId", "price", "unit"],
  additionalProperties: false,
  properties: {
    name: { type: "string", minLength: 1, maxLength: 150 },
    description: { type: "string", minLength: 1, maxLength: 500 },
    type: { type: "string", minLength: 1, maxLength: 80 },
    categoryId: { type: "string", pattern: UUID_PATTERN },
    imageUrl: { type: "string", maxLength: 300 },
    unit: { type: "string", enum: STOCK_UNITS },
    price: { type: "number", exclusiveMinimum: 0 },
  },
};

export async function productsRoutes(app: FastifyInstance) {
  app.get("/products", { onRequest: [app.authenticate] }, async (request, reply) => {
    const { search, categoryId, status } = request.query as {
      search?: string;
      categoryId?: string;
      status?: "activo" | "inactivo";
    };

    const products = await prisma.product.findMany({
      where: {
        ...(status ? { active: status === "activo" } : { active: true }),
        ...(categoryId ? { categoryId } : {}),
        ...(search ? { name: { contains: search, mode: "insensitive" } } : {}),
      },
      include: { category: true },
      orderBy: { name: "asc" },
    });

    return reply.send({
      products,
      metrics: {
        total: products.length,
        active: products.filter((p) => p.active).length,
        lowStock: products.filter((p) => Number(p.stock) <= 5).length,
      },
    });
  });

  app.post(
    "/products",
    {
      onRequest: [app.authenticate, app.authorize(["ADMIN"])],
      schema: { body: productBodySchema },
    },
    async (request, reply) => {
      const body = request.body as {
        name: string;
        description: string;
        type: string;
        categoryId: string;
        imageUrl?: string;
        unit: string;
        price: number;
        initialStock: number;
      };

      const existing = await prisma.product.findUnique({ where: { name: body.name } });
      if (existing) throw app.httpErrors.conflict("Ya existe un producto con ese nombre.");

      const category = await prisma.category.findUnique({ where: { id: body.categoryId } });
      if (!category?.active) throw app.httpErrors.badRequest("Categoría inválida.");

      const product = await prisma.product.create({
        data: {
          name: body.name,
          description: body.description,
          type: body.type,
          categoryId: body.categoryId,
          imageUrl: body.imageUrl,
          unit: body.unit as never,
          price: body.price,
          stock: body.initialStock,
        },
      });

      await prisma.auditLog.create({
        data: { action: "PRODUCT_CREATED", entityType: "Product", entityId: product.id, userId: request.user.sub },
      });
      return reply.code(201).send({ product });
    },
  );

  app.put(
    "/products/:id",
    {
      onRequest: [app.authenticate, app.authorize(["ADMIN"])],
      schema: { params: uuidParam, body: productUpdateSchema },
    },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const body = request.body as {
        name: string;
        description: string;
        type: string;
        categoryId: string;
        imageUrl?: string;
        unit: string;
        price: number;
      };

      const current = await prisma.product.findUnique({ where: { id } });
      if (!current) throw app.httpErrors.notFound("Producto no encontrado.");

      const nameTaken = await prisma.product.findFirst({ where: { name: body.name, NOT: { id } } });
      if (nameTaken) throw app.httpErrors.conflict("Ya existe un producto con ese nombre.");

      const product = await prisma.product.update({
        where: { id },
        data: {
          name: body.name,
          description: body.description,
          type: body.type,
          categoryId: body.categoryId,
          imageUrl: body.imageUrl,
          unit: body.unit as never,
          price: body.price,
        },
      });

      await prisma.auditLog.create({
        data: { action: "PRODUCT_UPDATED", entityType: "Product", entityId: id, userId: request.user.sub },
      });
      return reply.send({ product });
    },
  );

  app.patch(
    "/products/:id/deactivate",
    {
      onRequest: [app.authenticate, app.authorize(["ADMIN"])],
      schema: { params: uuidParam },
    },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const current = await prisma.product.findUnique({ where: { id } });
      if (!current) throw app.httpErrors.notFound("Producto no encontrado.");

      const product = await prisma.product.update({ where: { id }, data: { active: false } });
      await prisma.auditLog.create({
        data: { action: "PRODUCT_DEACTIVATED", entityType: "Product", entityId: id, userId: request.user.sub },
      });
      return reply.send({ product });
    },
  );
}
