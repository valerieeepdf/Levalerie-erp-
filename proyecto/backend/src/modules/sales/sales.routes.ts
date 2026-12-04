import type { FastifyInstance } from "fastify";
import { prisma } from "../../prisma.js";
import { UUID_PATTERN, uuidParam } from "../../schemas/common.js";

const saleBodySchema = {
  type: "object",
  required: ["items"],
  additionalProperties: false,
  properties: {
    items: {
      type: "array",
      minItems: 1,
      maxItems: 100,
      items: {
        type: "object",
        required: ["productId", "quantity"],
        additionalProperties: false,
        properties: {
          productId: { type: "string", pattern: UUID_PATTERN },
          quantity: { type: "number", exclusiveMinimum: 0, maximum: 10000 },
        },
      },
    },
  },
};

const DATE_PATTERN = String.raw`^\d{4}-\d{2}-\d{2}$`;

const salesQuerySchema = {
  type: "object",
  additionalProperties: false,
  properties: {
    from: { type: "string", pattern: DATE_PATTERN },
    to: { type: "string", pattern: DATE_PATTERN },
  },
};

const canSell = ["ADMIN", "CAJERO"] as const;

export async function salesRoutes(app: FastifyInstance) {
  app.post(
    "/sales",
    {
      onRequest: [app.authenticate, app.authorize([...canSell])],
      schema: { body: saleBodySchema },
    },
    async (request, reply) => {
      const { items } = request.body as { items: { productId: string; quantity: number }[] };

      // Precios y stock siempre se recalculan en el servidor a partir de la
      // base de datos: nunca se confía en el precio/subtotal enviado por el
      // cliente (evita manipulación del carrito).
      const sale = await prisma.$transaction(async (tx) => {
        let total = 0;
        const lineItems: { productId: string; quantity: number; unitPrice: number }[] = [];

        for (const item of items) {
          const product = await tx.product.findUnique({ where: { id: item.productId } });
          if (!product?.active) {
            throw app.httpErrors.badRequest(`Producto no disponible: ${item.productId}`);
          }
          if (Number(product.stock) < item.quantity) {
            throw app.httpErrors.badRequest(`Stock insuficiente para "${product.name}".`);
          }

          const unitPrice = Number(product.price);
          total += unitPrice * item.quantity;
          lineItems.push({ productId: product.id, quantity: item.quantity, unitPrice });

          await tx.product.update({
            where: { id: product.id },
            data: { stock: { decrement: item.quantity } },
          });
        }

        const created = await tx.sale.create({
          data: {
            total,
            cashierId: request.user.sub,
            items: { create: lineItems },
          },
          include: {
            items: { include: { product: true } },
            cashier: { select: { id: true, name: true } },
          },
        });

        await tx.auditLog.create({
          data: {
            action: "SALE_CREATED",
            entityType: "Sale",
            entityId: created.id,
            userId: request.user.sub,
            metadata: { total, itemCount: lineItems.length },
          },
        });

        return created;
      });

      return reply.code(201).send({ sale: toTicket(sale) });
    },
  );

  // Historial de ventas (RF1/RF2 de Historial): filtro por rango de fechas,
  // ambos extremos inclusivos, en la zona horaria del servidor.
  app.get(
    "/sales",
    {
      onRequest: [app.authenticate, app.authorize([...canSell])],
      schema: { querystring: salesQuerySchema },
    },
    async (request, reply) => {
      const { from, to } = request.query as { from?: string; to?: string };
      const createdAt: { gte?: Date; lt?: Date } = {};
      if (from) createdAt.gte = new Date(`${from}T00:00:00`);
      if (to) {
        const end = new Date(`${to}T00:00:00`);
        end.setDate(end.getDate() + 1);
        createdAt.lt = end;
      }
      if (createdAt.gte && createdAt.lt && createdAt.gte >= createdAt.lt) {
        throw app.httpErrors.badRequest("La fecha inicial debe ser anterior o igual a la final.");
      }

      const where = from || to ? { createdAt } : {};
      const [sales, summary] = await Promise.all([
        prisma.sale.findMany({
          where,
          include: { cashier: { select: { name: true } }, _count: { select: { items: true } } },
          orderBy: { createdAt: "desc" },
          take: 500,
        }),
        prisma.sale.aggregate({ where, _sum: { total: true }, _count: true }),
      ]);

      return reply.send({
        sales: sales.map((s) => ({
          id: s.id,
          ticketNo: s.ticketNo,
          date: s.createdAt,
          total: Number(s.total),
          cashierName: s.cashier.name,
          itemCount: s._count.items,
        })),
        metrics: { count: summary._count, total: Number(summary._sum.total ?? 0) },
      });
    },
  );

  app.get(
    "/sales/:id",
    {
      onRequest: [app.authenticate, app.authorize([...canSell])],
      schema: { params: uuidParam },
    },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const sale = await prisma.sale.findUnique({
        where: { id },
        include: { items: { include: { product: true } }, cashier: { select: { id: true, name: true } } },
      });
      if (!sale) throw app.httpErrors.notFound("Venta no encontrada.");
      return reply.send({ sale: toTicket(sale) });
    },
  );
}

function toTicket(sale: {
  id: string;
  ticketNo: number;
  total: unknown;
  createdAt: Date;
  cashier: { name: string };
  items: { quantity: unknown; unitPrice: unknown; product: { name: string } }[];
}) {
  return {
    id: sale.id,
    ticketNo: sale.ticketNo,
    storeName: "Levalerie",
    cashierName: sale.cashier.name,
    date: sale.createdAt,
    total: Number(sale.total),
    items: sale.items.map((i) => ({
      productName: i.product.name,
      quantity: Number(i.quantity),
      unitPrice: Number(i.unitPrice),
    })),
  };
}
