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

  // Uno o varios orígenes separados por coma (p. ej. la web en Firebase Hosting).
  corsOrigin: (process.env.CORS_ORIGIN ?? "http://localhost:4200").split(",").map((o) => o.trim()).filter(Boolean),

  // En la nube (Render) hay un proxy delante: sin esto todas las peticiones
  // parecerían venir de la misma IP y el rate limit/bloqueo sería compartido.
  trustProxy: process.env.TRUST_PROXY === "1",

  // La web en otro dominio (web.app → onrender.com) necesita SameSite=None
  // (siempre con Secure) para que el navegador mande la cookie de refresh.
  cookieSameSite: (process.env.COOKIE_SAMESITE ?? "strict") as "strict" | "lax" | "none",

  // Proyecto de Firebase con el que se verifican los códigos SMS de la
  // recuperación de contraseña (Firebase Phone Auth). Es un dato público
  // (aparece en la configuración web), no un secreto.
  firebaseProjectId: process.env.FIREBASE_PROJECT_ID ?? "levalerie-produccion-ddi",

  loginMaxAttempts: Number(process.env.LOGIN_MAX_ATTEMPTS ?? 5),
  loginLockoutMinutes: Number(process.env.LOGIN_LOCKOUT_MINUTES ?? 15),
};

if (env.isProduction) {
  const insecureDefaults = new Set(["CHANGE_ME_ACCESS_SECRET", "CHANGE_ME_REFRESH_SECRET"]);
  if (insecureDefaults.has(env.jwtAccessSecret) || insecureDefaults.has(env.jwtRefreshSecret)) {
    throw new Error("Debes configurar secretos JWT reales antes de producción.");
  }
}
