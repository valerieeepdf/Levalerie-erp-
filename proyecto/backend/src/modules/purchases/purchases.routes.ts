import type { FastifyInstance } from "fastify";
import type { Prisma } from "@prisma/client";
import { prisma } from "../../prisma.js";
import { UUID_PATTERN, uuidParam } from "../../schemas/common.js";

const DATE_PATTERN = String.raw`^\d{4}-\d{2}-\d{2}$`;

const purchaseBodySchema = {
  type: "object",
  required: ["supplierId", "purchaseDate", "items"],
  additionalProperties: false,
  properties: {
    supplierId: { type: "string", pattern: UUID_PATTERN },
    purchaseDate: { type: "string", pattern: DATE_PATTERN },
    warehouse: { type: "string", minLength: 1, maxLength: 100 },
    notes: { type: "string", maxLength: 1000 },
    // true = la mercancía llegó al registrar la compra (sube stock de inmediato).
    received: { type: "boolean" },
    items: {
      type: "array",
      minItems: 1,
      maxItems: 100,
      items: {
        type: "object",
        required: ["insumoId", "quantity", "unitCost"],
        additionalProperties: false,
        properties: {
          insumoId: { type: "string", pattern: UUID_PATTERN },
          quantity: { type: "number", exclusiveMinimum: 0, maximum: 1000000 },
          unitCost: { type: "number", minimum: 0, maximum: 1000000 },
        },
      },
    },
  },
};

const listQuerySchema = {
  type: "object",
  additionalProperties: false,
  properties: {
    status: { type: "string", enum: ["PENDIENTE", "RECIBIDA"] },
    supplierId: { type: "string", pattern: UUID_PATTERN },
  },
};

type PurchaseBody = {
  supplierId: string;
  purchaseDate: string;
  warehouse?: string;
  notes?: string;
  received?: boolean;
  items: { insumoId: string; quantity: number; unitCost: number }[];
};

const canManagePurchases = ["ADMIN", "INVENTARIO"] as const;

const purchaseInclude = {
  supplier: true,
  createdBy: { select: { id: true, name: true } },
  items: { include: { insumo: true } },
} as const;

// RNF4 de Compras: al recibir una compra se incrementa el stock de cada
// insumo y su costo base pasa a ser el costo promedio ponderado entre el
// stock existente y lo recibido.
async function applyReception(
  tx: Prisma.TransactionClient,
  items: { insumoId: string; quantity: unknown; unitCost: unknown }[],
) {
  for (const item of items) {
    const insumo = await tx.insumo.findUniqueOrThrow({ where: { id: item.insumoId } });
    const currentStock = Math.max(Number(insumo.currentStock), 0);
    const quantity = Number(item.quantity);
    const newStock = currentStock + quantity;
    const averageCost =
      newStock > 0
        ? (currentStock * Number(insumo.baseCost) + quantity * Number(item.unitCost)) / newStock
        : Number(item.unitCost);

    await tx.insumo.update({
      where: { id: item.insumoId },
      data: {
        currentStock: { increment: quantity },
        baseCost: Math.round(averageCost * 100) / 100,
      },
    });
  }
}

function startOfMonth(): Date {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), 1);
}

export async function purchasesRoutes(app: FastifyInstance) {
  app.get(
    "/purchases",
    {
      onRequest: [app.authenticate, app.authorize([...canManagePurchases])],
      schema: { querystring: listQuerySchema },
    },
    async (request, reply) => {
      const { status, supplierId } = request.query as { status?: "PENDIENTE" | "RECIBIDA"; supplierId?: string };

      const [purchases, monthly, pending] = await Promise.all([
        prisma.purchase.findMany({
          where: { ...(status ? { status } : {}), ...(supplierId ? { supplierId } : {}) },
          include: purchaseInclude,
          orderBy: [{ purchaseDate: "desc" }, { folio: "desc" }],
        }),
        prisma.purchase.aggregate({ _sum: { total: true }, where: { purchaseDate: { gte: startOfMonth() } } }),
        prisma.purchase.count({ where: { status: "PENDIENTE" } }),
      ]);

      return reply.send({
        purchases,
        metrics: { monthlyTotal: Number(monthly._sum.total ?? 0), pending },
      });
    },
  );

  app.get(
    "/purchases/:id",
    {
      onRequest: [app.authenticate, app.authorize([...canManagePurchases])],
      schema: { params: uuidParam },
    },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const purchase = await prisma.purchase.findUnique({ where: { id }, include: purchaseInclude });
      if (!purchase) throw app.httpErrors.notFound("Compra no encontrada.");
      return reply.send({ purchase });
    },
  );

  app.post(
    "/purchases",
    {
      onRequest: [app.authenticate, app.authorize([...canManagePurchases])],
      schema: { body: purchaseBodySchema },
    },
    async (request, reply) => {
      const body = request.body as PurchaseBody;

      const purchaseDate = new Date(`${body.purchaseDate}T00:00:00Z`);
      if (Number.isNaN(purchaseDate.getTime())) throw app.httpErrors.badRequest("Fecha de compra inválida.");

      const supplier = await prisma.supplier.findUnique({ where: { id: body.supplierId } });
      if (!supplier?.active) throw app.httpErrors.badRequest("Proveedor inválido.");

      const insumoIds = body.items.map((i) => i.insumoId);
      if (new Set(insumoIds).size !== insumoIds.length) {
        throw app.httpErrors.badRequest("Un insumo aparece más de una vez en la compra.");
      }
      const activeCount = await prisma.insumo.count({ where: { id: { in: insumoIds }, active: true } });
      if (activeCount !== insumoIds.length) {
        throw app.httpErrors.badRequest("Uno o más insumos no existen o están inactivos.");
      }

      // El total siempre se calcula en el servidor (cantidad × costo unitario).
      const total = body.items.reduce((sum, i) => sum + i.quantity * i.unitCost, 0);
      const received = body.received === true;

      const purchase = await prisma.$transaction(async (tx) => {
        const created = await tx.purchase.create({
          data: {
            supplierId: body.supplierId,
            purchaseDate,
            warehouse: body.warehouse?.trim() || undefined,
            notes: body.notes?.trim() || null,
            total: Math.round(total * 100) / 100,
            status: received ? "RECIBIDA" : "PENDIENTE",
            receivedAt: received ? new Date() : null,
            createdById: request.user.sub,
            items: { create: body.items },
          },
          include: purchaseInclude,
        });
        if (received) await applyReception(tx, created.items);

        await tx.auditLog.create({
          data: {
            action: "PURCHASE_CREATED",
            entityType: "Purchase",
            entityId: created.id,
            userId: request.user.sub,
            metadata: { total: Number(created.total), status: created.status, itemCount: created.items.length },
          },
        });
        return created;
      });

      return reply.code(201).send({ purchase });
    },
  );

  app.patch(
    "/purchases/:id/receive",
    {
      onRequest: [app.authenticate, app.authorize([...canManagePurchases])],
      schema: { params: uuidParam },
    },
    async (request, reply) => {
      const { id } = request.params as { id: string };

      const purchase = await prisma.$transaction(async (tx) => {
        // updateMany condicionado a PENDIENTE: si dos solicitudes llegan a la
        // vez, solo una cambia el estado y aplica el stock.
        const { count } = await tx.purchase.updateMany({
          where: { id, status: "PENDIENTE" },
          data: { status: "RECIBIDA", receivedAt: new Date() },
        });
        if (count === 0) {
          const exists = await tx.purchase.findUnique({ where: { id } });
          if (!exists) throw app.httpErrors.notFound("Compra no encontrada.");
          throw app.httpErrors.conflict("La compra ya fue recibida.");
        }

        const updated = await tx.purchase.findUniqueOrThrow({ where: { id }, include: purchaseInclude });
        await applyReception(tx, updated.items);
        await tx.auditLog.create({
          data: { action: "PURCHASE_RECEIVED", entityType: "Purchase", entityId: id, userId: request.user.sub },
        });
        return tx.purchase.findUniqueOrThrow({ where: { id }, include: purchaseInclude });
      });

      return reply.send({ purchase });
    },
  );
}
