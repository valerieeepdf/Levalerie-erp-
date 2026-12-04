// URL base del backend (nunca apuntar al mismo origen con wildcard de CORS —
// ver SEC19 en el backend).
// - Abierta en la PC (localhost:4200): usa el backend local.
// - Publicada en Firebase Hosting: usa el backend en la nube (Render, HTTPS).
const API_LOCAL = "http://localhost:3000";
export const API_NUBE = "https://levalerie-api.onrender.com";

const esLocal =
  typeof location === "undefined" || ["localhost", "127.0.0.1"].includes(location.hostname);

export const API_BASE_URL = esLocal ? API_LOCAL : API_NUBE;
