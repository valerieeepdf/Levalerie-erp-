import type { FastifyInstance } from "fastify";
import { prisma } from "../../prisma.js";
import { UUID_PATTERN, uuidParam } from "../../schemas/common.js";

const STOCK_UNITS = ["KG", "G", "L", "ML", "PIEZA"];

const insumoBodySchema = {
  type: "object",
  required: ["name", "unit", "minStock", "supplierId", "baseCost", "initialStock"],
  additionalProperties: false,
  properties: {
    name: { type: "string", minLength: 1, maxLength: 150 },
    unit: { type: "string", enum: STOCK_UNITS },
    minStock: { type: "number", minimum: 0 },
    baseCost: { type: "number", minimum: 0 },
    initialStock: { type: "number", minimum: 0 },
    supplierId: { type: "string", pattern: UUID_PATTERN },
  },
};

const insumoUpdateSchema = {
  type: "object",
  required: ["name", "unit", "minStock", "supplierId", "baseCost"],
  additionalProperties: false,
  properties: {
    name: { type: "string", minLength: 1, maxLength: 150 },
    unit: { type: "string", enum: STOCK_UNITS },
    minStock: { type: "number", minimum: 0 },
    baseCost: { type: "number", minimum: 0 },
    supplierId: { type: "string", pattern: UUID_PATTERN },
  },
};

const canManageInsumos = ["ADMIN", "INVENTARIO"] as const;

export async function insumosRoutes(app: FastifyInstance) {
  app.get("/insumos", { onRequest: [app.authenticate] }, async (request, reply) => {
    const { search, supplierId, stockStatus } = request.query as {
      search?: string;
      supplierId?: string;
      stockStatus?: "critico" | "suficiente";
    };

    const insumos = await prisma.insumo.findMany({
      where: {
        active: true,
        ...(search ? { name: { contains: search, mode: "insensitive" } } : {}),
        ...(supplierId ? { supplierId } : {}),
      },
      include: { supplier: true },
      orderBy: { name: "asc" },
    });

    const withStatus = insumos.map((i) => ({
      ...i,
      stockStatus: Number(i.currentStock) <= Number(i.minStock) ? "critico" : "suficiente",
    }));

    const filtered = stockStatus ? withStatus.filter((i) => i.stockStatus === stockStatus) : withStatus;

    return reply.send({
      insumos: filtered,
      metrics: {
        total: insumos.length,
        stockValue: insumos.reduce((sum, i) => sum + Number(i.currentStock) * Number(i.baseCost), 0),
      },
    });
  });

  app.post(
    "/insumos",
    {
      onRequest: [app.authenticate, app.authorize([...canManageInsumos])],
      schema: { body: insumoBodySchema },
    },
    async (request, reply) => {
      const body = request.body as {
        name: string;
        unit: string;
        minStock: number;
        baseCost: number;
        initialStock: number;
        supplierId: string;
      };

      const existing = await prisma.insumo.findUnique({ where: { name: body.name } });
      if (existing) throw app.httpErrors.conflict("Ya existe un insumo con ese nombre.");

      const supplier = await prisma.supplier.findUnique({ where: { id: body.supplierId } });
      if (!supplier || !supplier.active) throw app.httpErrors.badRequest("Proveedor inválido.");

      const insumo = await prisma.insumo.create({
        data: {
          name: body.name,
          unit: body.unit as never,
          minStock: body.minStock,
          baseCost: body.baseCost,
          currentStock: body.initialStock,
          supplierId: body.supplierId,
        },
      });

      await prisma.auditLog.create({
        data: { action: "INSUMO_CREATED", entityType: "Insumo", entityId: insumo.id, userId: request.user.sub },
      });
      return reply.code(201).send({ insumo });
    },
  );

  app.put(
    "/insumos/:id",
    {
      onRequest: [app.authenticate, app.authorize([...canManageInsumos])],
      schema: { params: uuidParam, body: insumoUpdateSchema },
    },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const body = request.body as {
        name: string;
        unit: string;
        minStock: number;
        baseCost: number;
        supplierId: string;
      };

      const current = await prisma.insumo.findUnique({ where: { id } });
      if (!current) throw app.httpErrors.notFound("Insumo no encontrado.");

      const nameTaken = await prisma.insumo.findFirst({ where: { name: body.name, NOT: { id } } });
      if (nameTaken) throw app.httpErrors.conflict("Ya existe un insumo con ese nombre.");

      const insumo = await prisma.insumo.update({
        where: { id },
        data: {
          name: body.name,
          unit: body.unit as never,
          minStock: body.minStock,
          baseCost: body.baseCost,
          supplierId: body.supplierId,
        },
      });

      await prisma.auditLog.create({
        data: { action: "INSUMO_UPDATED", entityType: "Insumo", entityId: id, userId: request.user.sub },
      });
      return reply.send({ insumo });
    },
  );
}
