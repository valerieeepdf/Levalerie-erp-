import { getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { env } from "../../env.js";
import { Errors } from "../../errors.js";

// Recuperación de contraseña por SMS con Firebase Phone Auth.
//
// El navegador pide el código a Firebase (Firebase manda el SMS) y, al
// escribirlo bien, recibe un «ID token» firmado por Google que dice qué número
// se verificó. Aquí solo se comprueba ese token: la firma, que sea de nuestro
// proyecto, que no haya expirado y que el acceso haya sido por teléfono.
// Para verificar tokens basta el ID del proyecto (las llaves públicas de
// Google se descargan solas); no hace falta una cuenta de servicio.

// El código se tuvo que escribir hace poco: un token viejo no sirve para
// cambiar la contraseña aunque siga vigente.
const MAX_ANTIGUEDAD_SEGUNDOS = 10 * 60;

function firebaseAuth() {
  const app = getApps()[0] ?? initializeApp({ projectId: env.firebaseProjectId });
  return getAuth(app);
}

/** Devuelve el teléfono (E.164) verificado por SMS, o lanza 400. */
export async function verifiedPhoneFromIdToken(idToken: string): Promise<string> {
  let decoded;
  try {
    decoded = await firebaseAuth().verifyIdToken(idToken);
  } catch {
    throw Errors.badRequest("El código no es válido o ya expiró. Pide uno nuevo.");
  }

  const phone = decoded.phone_number;
  const proveedor = decoded.firebase?.sign_in_provider;
  const antiguedad = Math.floor(Date.now() / 1000) - decoded.auth_time;

  if (!phone || proveedor !== "phone" || antiguedad > MAX_ANTIGUEDAD_SEGUNDOS) {
    throw Errors.badRequest("El código no es válido o ya expiró. Pide uno nuevo.");
  }
  return phone;
}
