import fastifyJwt from "@fastify/jwt";
import fp from "fastify-plugin";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { env } from "../env.js";
import { Errors } from "../errors.js";

export type Role = "ADMIN" | "INVENTARIO" | "CAJERO";

export interface AccessTokenPayload {
  sub: string; // user id
  email: string;
  role: Role;
}

declare module "fastify" {
  interface FastifyInstance {
    authenticate: (request: FastifyRequest, reply: FastifyReply) => Promise<void>;
    authorize: (roles: Role[]) => (request: FastifyRequest, reply: FastifyReply) => Promise<void>;
  }
}

// `request.user` lo declara @fastify/jwt; su tipo se fija aquí vía
// FastifyJWT.user (redeclararlo en FastifyRequest rompe `tsc`).
declare module "@fastify/jwt" {
  interface FastifyJWT {
    namespaces: "access" | "refresh";
    user: AccessTokenPayload;
  }
}

// SEC1: JWT firmado con expiración corta para access token; el refresh token
// vive en una cookie httpOnly aparte (ver módulo auth) y usa un secreto
// distinto para que la fuga de uno no comprometa al otro.
async function authPlugin(app: FastifyInstance) {
  await app.register(fastifyJwt, {
    secret: env.jwtAccessSecret,
    namespace: "access",
    sign: { expiresIn: env.jwtAccessExpiresIn },
  });

  await app.register(fastifyJwt, {
    secret: env.jwtRefreshSecret,
    namespace: "refresh",
    sign: { expiresIn: env.jwtRefreshExpiresIn },
  });

  // SEC12: middleware de autenticación en el backend — nunca se confía solo
  // en el guard de Angular (ese es únicamente una capa de UX, SEC11).
  app.decorate("authenticate", async (request: FastifyRequest, _reply: FastifyReply) => {
    const header = request.headers.authorization;
    if (!header?.startsWith("Bearer ")) {
      throw Errors.unauthorized();
    }
    const token = header.slice("Bearer ".length);
    try {
      const payload = app.jwt.access.verify<AccessTokenPayload>(token);
      request.user = payload;
    } catch {
      throw Errors.unauthorized();
    }
  });

  // SEC10: control de acceso basado en roles, validado en cada endpoint del
  // backend (no solo ocultando botones en el frontend).
  app.decorate("authorize", (roles: Role[]) => {
    return async (request: FastifyRequest, _reply: FastifyReply) => {
      if (!request.user) {
        throw Errors.unauthorized();
      }
      if (!roles.includes(request.user.role)) {
        throw Errors.forbidden();
      }
    };
  });
}

export default fp(authPlugin, { name: "auth-plugin" });
