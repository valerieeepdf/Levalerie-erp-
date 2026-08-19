import type { FastifyInstance } from "fastify";
import { prisma } from "../../prisma.js";

// CRUD completo de Proveedores se implementa en una fase posterior (ver
// README, sección "Limitaciones o pendientes"). Por ahora solo se expone el
// listado, necesario para que la vista de Insumos pueda asociar proveedor.
export async function suppliersRoutes(app: FastifyInstance) {
  app.get("/suppliers", { onRequest: [app.authenticate] }, async (request, reply) => {
    const suppliers = await prisma.supplier.findMany({
      where: { active: true },
      orderBy: { name: "asc" },
    });
    return reply.send({ suppliers });
  });
}
