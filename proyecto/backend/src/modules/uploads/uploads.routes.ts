import crypto from "node:crypto";
import path from "node:path";
import fs from "node:fs/promises";
import type { FastifyInstance } from "fastify";
import { detectImageType } from "../../utils/file-signature.js";

// SEC16: validación de tipo, tamaño y extensión en carga de imágenes de
// producto. El límite de tamaño (5MB) ya se aplica globalmente en el plugin
// @fastify/multipart (ver plugins/security.ts).
//
// Remediación H-01 (evidencias/remediacion/H-01): el tipo de archivo se
// determina a partir del contenido real (magic bytes, ver utils/
// file-signature.ts), NUNCA del `mimetype` que declara el cliente en el
// request — ese header es controlado por el atacante y se demostró
// explotable subiendo un archivo HTML/script disfrazado de `image/png`.
const EXT_BY_DETECTED_TYPE: Record<string, string> = {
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

      let buffer: Buffer;
      try {
        buffer = await file.toBuffer();
      } catch {
        throw app.httpErrors.badRequest("No se pudo procesar la imagen (posiblemente excede 5MB).");
      }

      // Se ignora deliberadamente `file.mimetype` (declarado por el
      // cliente) para decidir si el archivo es válido; solo cuenta lo que
      // el contenido realmente es.
      const detectedType = detectImageType(buffer);
      if (!detectedType) {
        request.log.warn(
          { declaredMimetype: file.mimetype, filename: file.filename },
          "Upload rechazado: el contenido no coincide con ningún formato de imagen soportado",
        );
        throw app.httpErrors.badRequest(
          "El archivo no es una imagen válida (PNG, JPG o WEBP). El contenido no coincide con ningún formato soportado.",
        );
      }

      const filename = `${crypto.randomUUID()}${EXT_BY_DETECTED_TYPE[detectedType]}`;
      const destination = path.join(UPLOADS_DIR, filename);

      try {
        await fs.writeFile(destination, buffer);
      } catch {
        throw app.httpErrors.badRequest("No se pudo guardar la imagen.");
      }

      return reply.code(201).send({ imageUrl: `/uploads/products/${filename}` });
    },
  );
}
