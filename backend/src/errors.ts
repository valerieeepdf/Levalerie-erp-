export class HttpError extends Error {
  statusCode: number;
  code: string;

  constructor(statusCode: number, code: string, message: string) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
  }
}

export const Errors = {
  invalidCredentials: () =>
    new HttpError(401, "INVALID_CREDENTIALS", "Email o contraseña incorrectos."),
  accountLocked: (minutes: number) =>
    new HttpError(
      423,
      "ACCOUNT_LOCKED",
      `Cuenta bloqueada temporalmente por múltiples intentos fallidos. Intenta de nuevo en ${minutes} minutos.`,
    ),
  unauthorized: () => new HttpError(401, "UNAUTHORIZED", "Debes iniciar sesión."),
  forbidden: () => new HttpError(403, "FORBIDDEN", "No tienes permisos para esta acción."),
  notFound: (entity: string) => new HttpError(404, "NOT_FOUND", `${entity} no encontrado.`),
  conflict: (message: string) => new HttpError(409, "CONFLICT", message),
  badRequest: (message: string) => new HttpError(400, "BAD_REQUEST", message),
};
