import "dotenv/config";

// Falla rápido si falta una variable de entorno crítica (SEC20: nada
// hardcodeado, todo viene de configuración explícita).
function required(name: string): string {
  const value = process.env[name];
  if (!value || value.trim() === "") {
    throw new Error(`Falta la variable de entorno requerida: ${name}`);
  }
  return value;
}

export const env = {
  nodeEnv: process.env.NODE_ENV ?? "development",
  isProduction: process.env.NODE_ENV === "production",
  port: Number(process.env.PORT ?? 3000),
  host: process.env.HOST ?? "0.0.0.0",

  databaseUrl: required("DATABASE_URL"),

  jwtAccessSecret: required("JWT_ACCESS_SECRET"),
  jwtRefreshSecret: required("JWT_REFRESH_SECRET"),
  jwtAccessExpiresIn: process.env.JWT_ACCESS_EXPIRES_IN ?? "15m",
  jwtRefreshExpiresIn: process.env.JWT_REFRESH_EXPIRES_IN ?? "7d",

  corsOrigin: process.env.CORS_ORIGIN ?? "http://localhost:4200",

  loginMaxAttempts: Number(process.env.LOGIN_MAX_ATTEMPTS ?? 5),
  loginLockoutMinutes: Number(process.env.LOGIN_LOCKOUT_MINUTES ?? 15),
};

if (env.isProduction) {
  const insecureDefaults = ["CHANGE_ME_ACCESS_SECRET", "CHANGE_ME_REFRESH_SECRET"];
  if (
    insecureDefaults.includes(env.jwtAccessSecret) ||
    insecureDefaults.includes(env.jwtRefreshSecret)
  ) {
    throw new Error("Debes configurar secretos JWT reales antes de producción.");
  }
}
