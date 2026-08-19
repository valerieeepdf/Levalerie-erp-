import cookie from "@fastify/cookie";
import cors from "@fastify/cors";
import helmet from "@fastify/helmet";
import multipart from "@fastify/multipart";
import rateLimit from "@fastify/rate-limit";
import sensible from "@fastify/sensible";
import type { FastifyInstance } from "fastify";
import { env } from "../env.js";

// Agrupa los plugins transversales de seguridad de la plataforma (sección 11
// del documento de requerimientos). Se registran una sola vez, globalmente.
export async function registerSecurityPlugins(app: FastifyInstance) {
  // SEC18: cabeceras de seguridad HTTP.
  await app.register(helmet, {
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        imgSrc: ["'self'", "data:"],
        objectSrc: ["'none'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'"],
        upgradeInsecureRequests: env.isProduction ? [] : null,
      },
    },
    hsts: env.isProduction ? { maxAge: 31536000, includeSubDomains: true } : false,
  });

  // SEC19: CORS restringido a un origen explícito, sin wildcard.
  await app.register(cors, {
    origin: env.corsOrigin,
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE"],
  });

  // Necesario para leer/escribir el refresh token como cookie httpOnly (SEC1).
  await app.register(cookie);

  // SEC6/SEC8: rate limiting global; los endpoints sensibles imponen límites
  // más estrictos vía `config.rateLimit` por ruta (ver módulo auth).
  await app.register(rateLimit, {
    max: 100,
    timeWindow: "1 minute",
    addHeadersOnExceeding: { "x-ratelimit-limit": true, "x-ratelimit-remaining": true },
    addHeaders: { "retry-after": true },
  });

  // Helpers httpErrors (app.httpErrors.notFound(), etc.) y utilidades varias.
  await app.register(sensible);

  // SEC16: validación de tamaño/tipo en carga de imágenes de productos.
  await app.register(multipart, {
    limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  });
}
