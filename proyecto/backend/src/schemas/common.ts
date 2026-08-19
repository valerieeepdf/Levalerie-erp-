// Patrones y fragmentos de JSON Schema reutilizables entre módulos (SEC13:
// validación estricta de esquemas de entrada en todos los endpoints).

// RFC-5322 simplificado; suficiente para validar formato sin depender de
// ajv-formats.
export const EMAIL_PATTERN = String.raw`^[^\s@]+@[^\s@]+\.[^\s@]+$`;

export const errorResponseSchema = {
  type: "object",
  properties: {
    statusCode: { type: "number" },
    code: { type: "string" },
    message: { type: "string" },
  },
};

export const UUID_PATTERN = String.raw`^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$`;

export const uuidParam = {
  type: "object",
  required: ["id"],
  properties: {
    id: { type: "string", pattern: UUID_PATTERN },
  },
} as const;
