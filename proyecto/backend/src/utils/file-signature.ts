// Remediación H-01 (evidencias/remediacion/H-01): detección del tipo real
// de archivo a partir de sus "magic bytes" (firma binaria), en vez de
// confiar en el `mimetype` que el cliente declara en el request — ese
// valor es un header HTTP arbitrario que cualquier cliente puede falsificar
// (demostrado en evidencias/remediacion/H-01-antes.txt).
export type DetectedImageType = "image/png" | "image/jpeg" | "image/webp" | null;

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const JPEG_SIGNATURE = [0xff, 0xd8, 0xff];

function matchesSignature(buffer: Buffer, signature: number[]): boolean {
  if (buffer.length < signature.length) return false;
  return signature.every((byte, index) => buffer[index] === byte);
}

function isWebp(buffer: Buffer): boolean {
  // RIFF....WEBP: bytes 0-3 "RIFF", bytes 8-11 "WEBP".
  if (buffer.length < 12) return false;
  const riff = buffer.subarray(0, 4).toString("ascii");
  const webp = buffer.subarray(8, 12).toString("ascii");
  return riff === "RIFF" && webp === "WEBP";
}

export function detectImageType(buffer: Buffer): DetectedImageType {
  if (matchesSignature(buffer, PNG_SIGNATURE)) return "image/png";
  if (matchesSignature(buffer, JPEG_SIGNATURE)) return "image/jpeg";
  if (isWebp(buffer)) return "image/webp";
  return null;
}
