import { defineConfig } from "@playwright/test";

// Práctica 8 - configuración de la prueba E2E.
// Necesita levantados: la base de pruebas (Docker, puerto 5435),
// el backend (npm run dev en ../backend, puerto 3000) y el frontend (ng serve).
export default defineConfig({
  testDir: "./e2e",
  timeout: 60_000,
  reporter: [["list"], ["html", { outputFolder: "playwright-report", open: "never" }]],
  use: {
    baseURL: "http://localhost:4200",
    viewport: { width: 1280, height: 800 },
    screenshot: "on",
    trace: "retain-on-failure",
  },
});
