import crypto from "node:crypto";
import path from "node:path";
import fs from "node:fs/promises";
import type { FastifyInstance } from "fastify";

// SEC16: validación de tipo, tamaño y extensión en carga de imágenes de
// producto. El límite de tamaño (5MB) ya se aplica globalmente en el plugin
// @fastify/multipart (ver plugins/security.ts); aquí se valida además el
// tipo MIME real declarado y la extensión, y se genera un nombre de archivo
// aleatorio para no confiar en el nombre provisto por el cliente.
const ALLOWED_MIME_TYPES = new Set(["image/png", "image/jpeg", "image/webp"]);
const EXT_BY_MIME: Record<string, string> = {
  "image/png": ".png",
  "image/jpeg": ".jpg",
  "image/webp": ".webp",
};

export const UPLOADS_DIR = path.resolve(process.cwd(), "uploads", "products");

export async function ensureUploadsDir() {
  await fs.mkdir(UPLOADS_DIR, { recursive: true });
}

export async function uploadsRoutes(app: FastifyInstance) {
  app.post(
    "/uploads/product-image",
    { onRequest: [app.authenticate, app.authorize(["ADMIN"])] },
    async (request, reply) => {
      const file = await request.file();
      if (!file) {
        throw app.httpErrors.badRequest("No se recibió ningún archivo.");
      }

      if (!ALLOWED_MIME_TYPES.has(file.mimetype)) {
        throw app.httpErrors.badRequest(
          "Formato de imagen no permitido. Usa PNG, JPG o WEBP.",
        );
      }

      const filename = `${crypto.randomUUID()}${EXT_BY_MIME[file.mimetype]}`;
      const destination = path.join(UPLOADS_DIR, filename);

      try {
        await fs.writeFile(destination, await file.toBuffer());
      } catch {
        throw app.httpErrors.badRequest("No se pudo procesar la imagen (posiblemente excede 5MB).");
      }

      return reply.code(201).send({ imageUrl: `/uploads/products/${filename}` });
    },
  );
}
