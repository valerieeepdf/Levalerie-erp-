import type { FastifyInstance } from "fastify";
import { prisma } from "../../prisma.js";
import type { Role } from "../../plugins/auth.js";
import { LOW_PRODUCT_STOCK } from "../dashboard/dashboard.routes.js";

// Alertas para el Smart Device (reloj inteligente, Reporte Levalerie §3 y
// §4.3): insumos en stock crítico, productos con stock bajo y compras
// pendientes de recibir. Se calculan al momento a partir del estado real del
// inventario, así que una alerta desaparece sola cuando se resuelve (p.ej. al
// recibir la compra o reponer stock).
//
// Cada alerta lleva un `id` estable (tipo:entidad). El cliente del reloj
// guarda los ids que ya notificó y solo vibra/notifica por los nuevos.

type AlertType = "INSUMO_CRITICO" | "PRODUCTO_STOCK_BAJO" | "COMPRA_PENDIENTE";
// "critical" = sin existencias; "warning" = por debajo del umbral.
type AlertSeverity = "critical" | "warning";

interface Alert {
  id: string;
  type: AlertType;
  severity: AlertSeverity;
  title: string;
  message: string;
  entityId: string;
  since: Date;
}

// Qué alertas recibe cada rol (mismo reparto que los permisos de la web).
const ALERT_TYPES_BY_ROLE: Record<Role, AlertType[]> = {
  ADMIN: ["INSUMO_CRITICO", "PRODUCTO_STOCK_BAJO", "COMPRA_PENDIENTE"],
  INVENTARIO: ["INSUMO_CRITICO", "COMPRA_PENDIENTE"],
  CAJERO: ["PRODUCTO_STOCK_BAJO"],
};

const fmt = (value: number) => Number(value.toFixed(3)).toString();

const quickQuerySchema = {
  type: "object",
  required: ["q"],
  additionalProperties: false,
  properties: {
    q: { type: "string", minLength: 1, maxLength: 60 },
  },
};

export async function alertsRoutes(app: FastifyInstance) {
  app.get(
    "/alerts",
    // El reloj consulta periódicamente; se le da margen sobre el límite
    // global sin quitarle el rate limiting.
    { onRequest: [app.authenticate], config: { rateLimit: { max: 30, timeWindow: "1 minute" } } },
    async (request, reply) => {
      const types = ALERT_TYPES_BY_ROLE[request.user.role] ?? [];
      const alerts: Alert[] = [];

      if (types.includes("INSUMO_CRITICO")) {
        const insumos = await prisma.insumo.findMany({
          where: { active: true, currentStock: { lte: prisma.insumo.fields.minStock } },
          orderBy: { currentStock: "asc" },
        });
        for (const i of insumos) {
          const stock = Number(i.currentStock);
          alerts.push({
            id: `insumo-critico:${i.id}`,
            type: "INSUMO_CRITICO",
            severity: stock <= 0 ? "critical" : "warning",
            title: stock <= 0 ? `Sin ${i.name}` : `${i.name} en nivel crítico`,
            message: `Quedan ${fmt(stock)} ${i.unit} (mínimo ${fmt(Number(i.minStock))})`,
            entityId: i.id,
            since: i.updatedAt,
          });
        }
      }

      if (types.includes("PRODUCTO_STOCK_BAJO")) {
        const products = await prisma.product.findMany({
          where: { active: true, stock: { lte: LOW_PRODUCT_STOCK } },
          orderBy: { stock: "asc" },
        });
        for (const p of products) {
          const stock = Number(p.stock);
          alerts.push({
            id: `producto-stock-bajo:${p.id}`,
            type: "PRODUCTO_STOCK_BAJO",
            severity: stock <= 0 ? "critical" : "warning",
            title: stock <= 0 ? `${p.name} agotado` : `${p.name} con stock bajo`,
            message: `Quedan ${fmt(stock)} ${p.unit}`,
            entityId: p.id,
            since: p.updatedAt,
          });
        }
      }

      if (types.includes("COMPRA_PENDIENTE")) {
        const purchases = await prisma.purchase.findMany({
          where: { status: "PENDIENTE" },
          include: { supplier: { select: { name: true } }, _count: { select: { items: true } } },
          orderBy: { purchaseDate: "asc" },
        });
        for (const p of purchases) {
          alerts.push({
            id: `compra-pendiente:${p.id}`,
            type: "COMPRA_PENDIENTE",
            severity: "warning",
            title: `Compra #${p.folio} por recibir`,
            message: `${p.supplier.name} · ${p._count.items} insumo(s) · $${Number(p.total).toFixed(2)}`,
            entityId: p.id,
            since: p.createdAt,
          });
        }
      }

      // Primero las críticas, luego las más recientes.
      alerts.sort(
        (a, b) =>
          (a.severity === b.severity ? 0 : a.severity === "critical" ? -1 : 1) ||
          b.since.getTime() - a.since.getTime(),
      );

      return reply.send({
        generatedAt: new Date(),
        count: alerts.length,
        counts: {
          INSUMO_CRITICO: alerts.filter((a) => a.type === "INSUMO_CRITICO").length,
          PRODUCTO_STOCK_BAJO: alerts.filter((a) => a.type === "PRODUCTO_STOCK_BAJO").length,
          COMPRA_PENDIENTE: alerts.filter((a) => a.type === "COMPRA_PENDIENTE").length,
        },
        alerts,
      });
    },
  );

  // Consulta rápida de stock desde el reloj (Reporte §4.3): respuesta corta,
  // máximo 10 resultados, solo lo que el rol puede ver.
  app.get(
    "/stock/quick",
    { onRequest: [app.authenticate], schema: { querystring: quickQuerySchema } },
    async (request, reply) => {
      const { q } = request.query as { q: string };
      const role = request.user.role;
      const seesInsumos = role === "ADMIN" || role === "INVENTARIO";
      const seesProducts = role === "ADMIN" || role === "CAJERO";
      const nameFilter = { contains: q.trim(), mode: "insensitive" as const };

      const [insumos, products] = await Promise.all([
        seesInsumos
          ? prisma.insumo.findMany({ where: { active: true, name: nameFilter }, orderBy: { name: "asc" }, take: 10 })
          : Promise.resolve([]),
        seesProducts
          ? prisma.product.findMany({ where: { active: true, name: nameFilter }, orderBy: { name: "asc" }, take: 10 })
          : Promise.resolve([]),
      ]);

      const results = [
        ...insumos.map((i) => {
          const stock = Number(i.currentStock);
          return {
            kind: "insumo" as const,
            id: i.id,
            name: i.name,
            stock,
            unit: i.unit,
            status: stock <= 0 ? "agotado" : stock <= Number(i.minStock) ? "critico" : "suficiente",
          };
        }),
        ...products.map((p) => {
          const stock = Number(p.stock);
          return {
            kind: "producto" as const,
            id: p.id,
            name: p.name,
            stock,
            unit: p.unit,
            status: stock <= 0 ? "agotado" : stock <= LOW_PRODUCT_STOCK ? "bajo" : "suficiente",
          };
        }),
      ].slice(0, 10);

      return reply.send({ results });
    },
  );
}
