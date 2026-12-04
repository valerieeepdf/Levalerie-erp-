import type { FastifyInstance } from "fastify";
import { prisma } from "../../prisma.js";

// Productos con stock igual o menor a este valor se consideran "stock bajo"
// (mismo umbral que la métrica de la vista Productos).
export const LOW_PRODUCT_STOCK = 5;

function startOfDay(date = new Date()): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function dayKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

// Métricas generales de stock, costos y ventas (reporte, 4.2). Solo ADMIN:
// mezcla información de inventario y de ventas.
export async function dashboardRoutes(app: FastifyInstance) {
  app.get(
    "/dashboard/summary",
    { onRequest: [app.authenticate, app.authorize(["ADMIN"])] },
    async (_request, reply) => {
      const today = startOfDay();
      const monthStart = new Date(today.getFullYear(), today.getMonth(), 1);
      const weekStart = new Date(today);
      weekStart.setDate(weekStart.getDate() - 6);

      const [
        salesToday,
        salesMonth,
        weekSales,
        topItems,
        criticalInsumos,
        lowProducts,
        activeInsumos,
        pendingPurchases,
        purchasesMonth,
        activeRecipes,
      ] = await Promise.all([
        prisma.sale.aggregate({ where: { createdAt: { gte: today } }, _sum: { total: true }, _count: true }),
        prisma.sale.aggregate({ where: { createdAt: { gte: monthStart } }, _sum: { total: true }, _count: true }),
        prisma.sale.findMany({ where: { createdAt: { gte: weekStart } }, select: { createdAt: true, total: true } }),
        prisma.saleItem.groupBy({
          by: ["productId"],
          where: { sale: { createdAt: { gte: monthStart } } },
          _sum: { quantity: true },
          orderBy: { _sum: { quantity: "desc" } },
          take: 5,
        }),
        // Comparación columna contra columna: stock actual <= stock mínimo.
        prisma.insumo.findMany({
          where: { active: true, currentStock: { lte: prisma.insumo.fields.minStock } },
          select: { id: true, name: true, unit: true, currentStock: true, minStock: true },
          orderBy: { name: "asc" },
        }),
        prisma.product.findMany({
          where: { active: true, stock: { lte: LOW_PRODUCT_STOCK } },
          select: { id: true, name: true, unit: true, stock: true },
          orderBy: { stock: "asc" },
        }),
        prisma.insumo.findMany({ where: { active: true }, select: { currentStock: true, baseCost: true } }),
        prisma.purchase.count({ where: { status: "PENDIENTE" } }),
        prisma.purchase.aggregate({ where: { purchaseDate: { gte: monthStart } }, _sum: { total: true } }),
        prisma.recipe.count({ where: { active: true } }),
      ]);

      // Ventas por día de los últimos 7 días (incluye días sin ventas en 0).
      const byDay = new Map<string, number>();
      for (let i = 0; i < 7; i++) {
        const d = new Date(weekStart);
        d.setDate(d.getDate() + i);
        byDay.set(dayKey(d), 0);
      }
      for (const sale of weekSales) {
        const key = dayKey(sale.createdAt);
        byDay.set(key, (byDay.get(key) ?? 0) + Number(sale.total));
      }

      const topProducts = topItems.length
        ? await prisma.product.findMany({
            where: { id: { in: topItems.map((t) => t.productId) } },
            select: { id: true, name: true, unit: true },
          })
        : [];
      const productById = new Map(topProducts.map((p) => [p.id, p]));

      return reply.send({
        sales: {
          todayCount: salesToday._count,
          todayTotal: Number(salesToday._sum.total ?? 0),
          monthCount: salesMonth._count,
          monthTotal: Number(salesMonth._sum.total ?? 0),
          last7Days: [...byDay.entries()].map(([date, total]) => ({ date, total: Math.round(total * 100) / 100 })),
          topProducts: topItems.map((t) => ({
            productId: t.productId,
            name: productById.get(t.productId)?.name ?? "—",
            unit: productById.get(t.productId)?.unit ?? "PIEZA",
            quantity: Number(t._sum.quantity ?? 0),
          })),
        },
        stock: {
          insumosValue:
            Math.round(activeInsumos.reduce((s, i) => s + Number(i.currentStock) * Number(i.baseCost), 0) * 100) / 100,
          criticalInsumos: criticalInsumos.map((i) => ({
            ...i,
            currentStock: Number(i.currentStock),
            minStock: Number(i.minStock),
          })),
          lowStockProducts: lowProducts.map((p) => ({ ...p, stock: Number(p.stock) })),
        },
        purchases: {
          pending: pendingPurchases,
          monthTotal: Number(purchasesMonth._sum.total ?? 0),
        },
        recipes: { active: activeRecipes },
      });
    },
  );
}
