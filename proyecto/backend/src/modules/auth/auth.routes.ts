import type { FastifyInstance } from "fastify";
import { env } from "../../env.js";
import { EMAIL_PATTERN } from "../../schemas/common.js";
import {
  createPasswordResetToken,
  issueRefreshToken,
  resetPassword,
  resetPasswordByPhone,
  revokeRefreshToken,
  rotateRefreshToken,
  signAccessToken,
  verifyCredentials,
} from "./auth.service.js";
import { verifiedPhoneFromIdToken } from "./firebase-phone.js";

const REFRESH_COOKIE = "levalerie_refresh";

const loginSchema = {
  body: {
    type: "object",
    required: ["email", "password"],
    additionalProperties: false,
    properties: {
      email: { type: "string", pattern: EMAIL_PATTERN, maxLength: 200 },
      password: { type: "string", minLength: 8, maxLength: 200 },
    },
  },
};

const recoverSchema = {
  body: {
    type: "object",
    required: ["email"],
    additionalProperties: false,
    properties: {
      email: { type: "string", pattern: EMAIL_PATTERN, maxLength: 200 },
    },
  },
};

const resetSchema = {
  body: {
    type: "object",
    required: ["token", "newPassword"],
    additionalProperties: false,
    properties: {
      token: { type: "string", minLength: 10, maxLength: 512 },
      newPassword: { type: "string", minLength: 8, maxLength: 200 },
    },
  },
};

const resetByPhoneSchema = {
  body: {
    type: "object",
    required: ["idToken", "newPassword"],
    additionalProperties: false,
    properties: {
      // ID token de Firebase que se obtiene al escribir el código del SMS.
      idToken: { type: "string", minLength: 20, maxLength: 4096 },
      newPassword: { type: "string", minLength: 8, maxLength: 200 },
    },
  },
};

// SEC7: rate limiting estricto y específico para endpoints sensibles,
// independiente del límite global de la API (SEC6).
const strictAuthRateLimit = {
  rateLimit: {
    max: 5,
    timeWindow: "1 minute",
  },
};

function setRefreshCookie(reply: import("fastify").FastifyReply, token: string) {
  reply.setCookie(REFRESH_COOKIE, token, {
    httpOnly: true,
    secure: env.isProduction || env.cookieSameSite === "none",
    sameSite: env.cookieSameSite,
    path: "/users",
    maxAge: 7 * 24 * 60 * 60,
  });
}

export async function authRoutes(app: FastifyInstance) {
  app.post(
    "/users/login",
    { schema: loginSchema, config: strictAuthRateLimit },
    async (request, reply) => {
      const { email, password } = request.body as { email: string; password: string };
      const user = await verifyCredentials(email, password);

      const accessToken = signAccessToken(app, user);
      const refreshToken = await issueRefreshToken(app, user.id);
      setRefreshCookie(reply, refreshToken);

      return reply.send({
        accessToken,
        user: { id: user.id, email: user.email, name: user.name, role: user.role },
      });
    },
  );

  app.post("/users/refresh", { config: strictAuthRateLimit }, async (request, reply) => {
    const presented = request.cookies[REFRESH_COOKIE];
    if (!presented) {
      throw app.httpErrors.unauthorized();
    }
    const { user, accessToken, refreshToken } = await rotateRefreshToken(app, presented);
    setRefreshCookie(reply, refreshToken);
    return reply.send({
      accessToken,
      user: { id: user.id, email: user.email, name: user.name, role: user.role },
    });
  });

  app.post("/users/logout", async (request, reply) => {
    const presented = request.cookies[REFRESH_COOKIE];
    if (presented) {
      await revokeRefreshToken(presented);
    }
    reply.clearCookie(REFRESH_COOKIE, { path: "/users", sameSite: env.cookieSameSite, secure: env.isProduction || env.cookieSameSite === "none" });
    return reply.send({ ok: true });
  });

  app.post(
    "/users/recover-password",
    { schema: recoverSchema, config: strictAuthRateLimit },
    async (request, reply) => {
      const { email } = request.body as { email: string };
      const token = await createPasswordResetToken(email);

      // El token nunca se envía en la respuesta en producción (se enviaría
      // por correo); en desarrollo se expone para poder probar el flujo
      // sin un proveedor de email configurado.
      const devPayload = !env.isProduction && token ? { devToken: token } : {};
      return reply.send({
        message: "Si el correo existe, se enviaron instrucciones de recuperación.",
        ...devPayload,
      });
    },
  );

  app.post(
    "/users/reset-password",
    { schema: resetSchema, config: strictAuthRateLimit },
    async (request, reply) => {
      const { token, newPassword } = request.body as { token: string; newPassword: string };
      await resetPassword(token, newPassword);
      return reply.send({ ok: true });
    },
  );

  // Recuperar la contraseña con el código enviado por SMS (Firebase Phone Auth).
  app.post(
    "/users/reset-password-phone",
    { schema: resetByPhoneSchema, config: strictAuthRateLimit },
    async (request, reply) => {
      const { idToken, newPassword } = request.body as { idToken: string; newPassword: string };
      const phone = await verifiedPhoneFromIdToken(idToken);
      await resetPasswordByPhone(phone, newPassword);
      return reply.send({ ok: true });
    },
  );

  app.get("/users/me", { onRequest: [app.authenticate] }, async (request, reply) => {
    return reply.send({ user: request.user });
  });
}
