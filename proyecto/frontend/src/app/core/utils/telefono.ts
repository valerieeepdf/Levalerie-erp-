// Teléfonos en formato internacional E.164 (+525512345678), que es como
// Firebase entrega el número verificado por SMS y como se guarda en la BD.

const E164 = /^\+[1-9]\d{7,14}$/;

/**
 * Convierte lo que escribe la persona a E.164, o devuelve null si no es un
 * número válido. Acepta espacios, guiones y paréntesis; un número de 10
 * dígitos sin lada se toma como de México (+52).
 */
export function normalizarTelefono(texto: string): string | null {
  const limpio = texto.replace(/[\s\-().]/g, "");
  if (limpio === "") return null;
  let numero = limpio;
  if (/^\d{10}$/.test(limpio)) numero = `+52${limpio}`;
  else if (/^52\d{10}$/.test(limpio)) numero = `+${limpio}`;
  return E164.test(numero) ? numero : null;
}

/** Muestra el número con espacios para leerlo mejor: +52 55 1234 5678. */
export function telefonoLegible(e164: string | null | undefined): string {
  if (!e164) return "";
  const m = /^\+52(\d{2})(\d{4})(\d{4})$/.exec(e164);
  return m ? `+52 ${m[1]} ${m[2]} ${m[3]}` : e164;
}
