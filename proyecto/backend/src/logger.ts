import { env } from "./env.js";

// Logger centralizado (SEC22): en dev usa pino-pretty; en prod, JSON plano
// para agregadores de logs. `redact` evita que credenciales/tokens terminen
// en los logs aunque algún día alguien loguee el objeto request/body completo.
export const loggerOptions = {
  level: env.isProduction ? "info" : "debug",
  transport: env.isProduction
    ? undefined
    : {
        target: "pino-pretty",
        options: { colorize: true, translateTime: "HH:MM:ss", ignore: "pid,hostname" },
      },
  redact: {
    paths: [
      "req.headers.authorization",
      "req.headers.cookie",
      "body.password",
      "body.newPassword",
      "body.currentPassword",
      "*.password",
      "*.passwordHash",
      "*.token",
      "*.accessToken",
      "*.refreshToken",
    ],
    remove: true,
  },
};
