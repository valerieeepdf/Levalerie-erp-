import Fastify, { type FastifyError } from "fastify";
import fastifyStatic from "@fastify/static";
import { env } from "./env.js";
import { loggerOptions } from "./logger.js";
import { HttpError } from "./errors.js";
import { registerSecurityPlugins } from "./plugins/security.js";
import authPlugin from "./plugins/auth.js";
import { authRoutes } from "./modules/auth/auth.routes.js";
import { categoriesRoutes } from "./modules/categories/categories.routes.js";
import { suppliersRoutes } from "./modules/suppliers/suppliers.routes.js";
import { insumosRoutes } from "./modules/insumos/insumos.routes.js";
import { productsRoutes } from "./modules/products/products.routes.js";
import { salesRoutes } from "./modules/sales/sales.routes.js";
import { recipesRoutes } from "./modules/recipes/recipes.routes.js";
import { purchasesRoutes } from "./modules/purchases/purchases.routes.js";
import { usersRoutes } from "./modules/users/users.routes.js";
import { dashboardRoutes } from "./modules/dashboard/dashboard.routes.js";
import { alertsRoutes } from "./modules/alerts/alerts.routes.js";
import { uploadsRoutes, UPLOADS_DIR, ensureUploadsDir } from "./modules/uploads/uploads.routes.js";

export async function buildApp() {
  const app = Fastify({
    logger: loggerOptions,
    // No exponer el header "X-Powered-By"-like banner de Fastify de más de
    // lo necesario; trustProxy solo si hay un proxy real delante (ajustar en
    // despliegue detrás de nginx/load balancer).
    trustProxy: env.trustProxy,
  });

  // SEC23: manejo centralizado de errores. Se registra ANTES que cualquier
  // ruta: Fastify resuelve el error handler de cada ruta en el momento en
  // que esta se registra (no dinámicamente en cada request), así que un
  // setErrorHandler tardío no aplicaría a las rutas ya definidas. En
  // producción nunca se expone el stack trace ni detalles internos.
  //
  // Nota de implementación: el handler devuelve el payload como valor de
  // retorno (sin encadenar `reply.send()`), porque Fastify llama a
  // `reply.send()` con lo que se retorne aquí. Devolver el objeto `reply`
  // (p.ej. `return reply.code(x).send(y)`) provoca un doble envío que hace
  // que Fastify caiga a su propio serializador de error por defecto,
  // perdiendo el formato personalizado.
  app.setErrorHandler((error: FastifyError, request, reply) => {
    if (error instanceof HttpError) {
      reply.code(error.statusCode);
      return {
        statusCode: error.statusCode,
        code: error.code,
        message: error.message,
      };
    }

    if (error.validation) {
      reply.code(400);
      return {
        statusCode: 400,
        code: "VALIDATION_ERROR",
        message: "Los datos enviados no son válidos.",
      };
    }

    // Reglas de la propia base de datos (migración 20261204120000_integridad).
    // Normalmente la API ya validó antes; esto cubre lo que solo la BD
    // detecta, como dos peticiones al mismo tiempo.
    const codigoBd = (error as { code?: string }).code;
    if (codigoBd === "P2002") {
      reply.code(409);
      return { statusCode: 409, code: "CONFLICT", message: "Ya existe un registro con ese nombre." };
    }
    if (codigoBd === "P2004" || /check constraint|23514/i.test(error.message)) {
      request.log.warn({ err: error }, "Regla de integridad de la BD");
      reply.code(409);
      return { statusCode: 409, code: "CONFLICT", message: "La operación dejaría datos inconsistentes (por ejemplo, stock negativo)." };
    }

    if ((error as { statusCode?: number }).statusCode) {
      const statusCode = (error as { statusCode: number }).statusCode;
      request.log.warn({ err: error }, "Request error");
      reply.code(statusCode);
      return {
        statusCode,
        code: "REQUEST_ERROR",
        message: statusCode === 429 ? "Demasiadas solicitudes. Intenta más tarde." : error.message,
      };
    }

    request.log.error({ err: error }, "Unhandled error");
    reply.code(500);
    return {
      statusCode: 500,
      code: "INTERNAL_ERROR",
      message: env.isProduction ? "Ocurrió un error inesperado." : error.message,
    };
  });

  await registerSecurityPlugins(app);
  await app.register(authPlugin);

  // Remediación H-02 (evidencias/remediacion/H-02, hallazgo DAST ZAP
  // "Storable and Cacheable Content", CWE-524): esta es una API con datos
  // dinámicos y específicos por usuario autenticado (tokens, ventas,
  // stock). Ninguna respuesta debe quedar en una caché compartida, donde
  // podría entregarse a un usuario distinto del que la generó. Se excluyen
  // las imágenes públicas de producto (`/uploads/products/*`), que no son
  // sensibles y sí se benefician de caching normal de archivos estáticos.
  app.addHook("onSend", async (request, reply, payload) => {
    if (!request.url.startsWith("/uploads/products/")) {
      reply.header("Cache-Control", "no-store, max-age=0");
      reply.header("Pragma", "no-cache");
    } else {
      // Helmet pone `Cross-Origin-Resource-Policy: same-origin` en todo, lo
      // que impide al frontend (otro origen: :4200 vs :3000) mostrar las
      // imágenes de producto. Solo para ellas se relaja: en local basta
      // `same-site`; en la nube la web (web.app) y la API (onrender.com) son
      // sitios distintos (por eso la cookie usa SameSite=None), así que ahí
      // se usa `cross-origin`. Son imágenes públicas, sin datos sensibles.
      reply.header(
        "Cross-Origin-Resource-Policy",
        env.cookieSameSite === "none" ? "cross-origin" : "same-site",
      );
    }
    return payload;
  });

  await ensureUploadsDir();

  // Sirve /uploads/products/* de forma read-only, sin listado de directorio
  // (evita path traversal / enumeración — ver SEC16 y npm audit fix de
  // @fastify/static aplicado en package.json).
  await app.register(fastifyStatic, {
    root: UPLOADS_DIR,
    prefix: "/uploads/products/",
    index: false,
    list: false,
    decorateReply: false,
  });

  app.get("/health", async () => ({ status: "ok" }));

  await app.register(authRoutes);
  await app.register(categoriesRoutes);
  await app.register(suppliersRoutes);
  await app.register(insumosRoutes);
  await app.register(productsRoutes);
  await app.register(salesRoutes);
  await app.register(recipesRoutes);
  await app.register(purchasesRoutes);
  await app.register(usersRoutes);
  await app.register(dashboardRoutes);
  await app.register(alertsRoutes);
  await app.register(uploadsRoutes);

  return app;
}
