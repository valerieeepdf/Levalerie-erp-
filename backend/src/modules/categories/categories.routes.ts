import type { FastifyInstance } from "fastify";
import { prisma } from "../../prisma.js";
import { uuidParam } from "../../schemas/common.js";

const categoryBodySchema = {
  type: "object",
  required: ["name", "description"],
  additionalProperties: false,
  properties: {
    name: { type: "string", minLength: 1, maxLength: 120 },
    description: { type: "string", minLength: 1, maxLength: 500 },
  },
};

export async function categoriesRoutes(app: FastifyInstance) {
  // Cualquier usuario autenticado puede listar (lo necesitan Insumos,
  // Productos y Recetas para poblar sus selects/filtros).
  app.get("/categories", { onRequest: [app.authenticate] }, async (request, reply) => {
    const { includeInactive } = request.query as { includeInactive?: string };
    const categories = await prisma.category.findMany({
      where: includeInactive === "true" ? {} : { active: true },
      orderBy: { name: "asc" },
    });
    return reply.send({ categories });
  });

  app.post(
    "/categories",
    {
      onRequest: [app.authenticate, app.authorize(["ADMIN"])],
      schema: { body: categoryBodySchema },
    },
    async (request, reply) => {
      const { name, description } = request.body as { name: string; description: string };

      const existing = await prisma.category.findUnique({ where: { name } });
      if (existing) {
        throw app.httpErrors.conflict("Ya existe una categoría con ese nombre.");
      }

      const category = await prisma.category.create({ data: { name, description } });
      await prisma.auditLog.create({
        data: {
          action: "CATEGORY_CREATED",
          entityType: "Category",
          entityId: category.id,
          userId: request.user.sub,
        },
      });
      return reply.code(201).send({ category });
    },
  );

  app.put(
    "/categories/:id",
    {
      onRequest: [app.authenticate, app.authorize(["ADMIN"])],
      schema: { params: uuidParam, body: categoryBodySchema },
    },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const { name, description } = request.body as { name: string; description: string };

      const current = await prisma.category.findUnique({ where: { id } });
      if (!current) throw app.httpErrors.notFound("Categoría no encontrada.");

      const nameTaken = await prisma.category.findFirst({ where: { name, NOT: { id } } });
      if (nameTaken) throw app.httpErrors.conflict("Ya existe una categoría con ese nombre.");

      const category = await prisma.category.update({ where: { id }, data: { name, description } });
      await prisma.auditLog.create({
        data: {
          action: "CATEGORY_UPDATED",
          entityType: "Category",
          entityId: id,
          userId: request.user.sub,
        },
      });
      return reply.send({ category });
    },
  );

  app.patch(
    "/categories/:id/deactivate",
    {
      onRequest: [app.authenticate, app.authorize(["ADMIN"])],
      schema: { params: uuidParam },
    },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const current = await prisma.category.findUnique({ where: { id } });
      if (!current) throw app.httpErrors.notFound("Categoría no encontrada.");

      const category = await prisma.category.update({ where: { id }, data: { active: false } });
      await prisma.auditLog.create({
        data: {
          action: "CATEGORY_DEACTIVATED",
          entityType: "Category",
          entityId: id,
          userId: request.user.sub,
        },
      });
      return reply.send({ category });
    },
  );
}
