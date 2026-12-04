import type { FastifyInstance } from "fastify";
import { prisma } from "../../prisma.js";
import { EMAIL_PATTERN, uuidParam } from "../../schemas/common.js";

// Teléfono numérico (RF6 de Proveedores): solo dígitos, con "+" opcional al
// inicio para lada internacional.
const PHONE_PATTERN = String.raw`^\+?[0-9]{7,15}$`;

const supplierBodySchema = {
  type: "object",
  required: ["name", "contact", "email", "phone"],
  additionalProperties: false,
  properties: {
    name: { type: "string", minLength: 1, maxLength: 150 },
    contact: { type: "string", minLength: 1, maxLength: 150 },
    email: { type: "string", pattern: EMAIL_PATTERN, maxLength: 200 },
    phone: { type: "string", pattern: PHONE_PATTERN },
  },
};

const listQuerySchema = {
  type: "object",
  additionalProperties: false,
  properties: {
    includeInactive: { type: "string", enum: ["true", "false"] },
  },
};

type SupplierBody = { name: string; contact: string; email: string; phone: string };

export async function suppliersRoutes(app: FastifyInstance) {
  // Cualquier usuario autenticado puede listar (Insumos y Compras lo usan
  // para poblar su selector). Por defecto solo activos (RNF4: proveedores
  // inactivos no aparecen en formularios de inventario/recetas).
  app.get(
    "/suppliers",
    { onRequest: [app.authenticate], schema: { querystring: listQuerySchema } },
    async (request, reply) => {
      const { includeInactive } = request.query as { includeInactive?: string };
      const [suppliers, total, active] = await Promise.all([
        prisma.supplier.findMany({
          where: includeInactive === "true" ? {} : { active: true },
          orderBy: { name: "asc" },
        }),
        prisma.supplier.count(),
        prisma.supplier.count({ where: { active: true } }),
      ]);
      return reply.send({ suppliers, metrics: { total, active } });
    },
  );

  app.post(
    "/suppliers",
    {
      onRequest: [app.authenticate, app.authorize(["ADMIN"])],
      schema: { body: supplierBodySchema },
    },
    async (request, reply) => {
      const body = request.body as SupplierBody;

      const existing = await prisma.supplier.findFirst({ where: { name: body.name } });
      if (existing) throw app.httpErrors.conflict("Ya existe un proveedor con ese nombre.");

      const supplier = await prisma.supplier.create({ data: body });
      await prisma.auditLog.create({
        data: { action: "SUPPLIER_CREATED", entityType: "Supplier", entityId: supplier.id, userId: request.user.sub },
      });
      return reply.code(201).send({ supplier });
    },
  );

  app.put(
    "/suppliers/:id",
    {
      onRequest: [app.authenticate, app.authorize(["ADMIN"])],
      schema: { params: uuidParam, body: supplierBodySchema },
    },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const body = request.body as SupplierBody;

      const current = await prisma.supplier.findUnique({ where: { id } });
      if (!current) throw app.httpErrors.notFound("Proveedor no encontrado.");

      const nameTaken = await prisma.supplier.findFirst({ where: { name: body.name, NOT: { id } } });
      if (nameTaken) throw app.httpErrors.conflict("Ya existe un proveedor con ese nombre.");

      const supplier = await prisma.supplier.update({ where: { id }, data: body });
      await prisma.auditLog.create({
        data: { action: "SUPPLIER_UPDATED", entityType: "Supplier", entityId: id, userId: request.user.sub },
      });
      return reply.send({ supplier });
    },
  );

  app.patch(
    "/suppliers/:id/deactivate",
    {
      onRequest: [app.authenticate, app.authorize(["ADMIN"])],
      schema: { params: uuidParam },
    },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const current = await prisma.supplier.findUnique({ where: { id } });
      if (!current) throw app.httpErrors.notFound("Proveedor no encontrado.");

      const supplier = await prisma.supplier.update({ where: { id }, data: { active: false } });
      await prisma.auditLog.create({
        data: { action: "SUPPLIER_DEACTIVATED", entityType: "Supplier", entityId: id, userId: request.user.sub },
      });
      return reply.send({ supplier });
    },
  );
}
