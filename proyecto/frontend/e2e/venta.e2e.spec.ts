import { expect, test } from "@playwright/test";

// Práctica 8 - prueba E2E del flujo crítico: el cajero inicia sesión, vende
// un producto en el punto de venta y la venta aparece en el historial.
// También se revisa en la API que el stock bajó (persistencia).
const API = "http://localhost:3000";

// La contraseña del cajero no va en el código: se lee de backend/.env (SEED_PW_CAJERO).
function contrasenaCajero(): string {
  const fs = require("fs");
  const path = require("path");
  const env = fs.readFileSync(path.join(__dirname, "..", "..", "backend", ".env"), "utf8");
  const linea = env.split(/\r?\n/).find((l: string) => l.startsWith("SEED_PW_CAJERO="));
  if (!linea) throw new Error("Falta SEED_PW_CAJERO en backend/.env");
  return linea.slice("SEED_PW_CAJERO=".length).trim();
}

async function stockDe(request: any, token: string, nombre: string) {
  const res = await request.get(`${API}/products`, { headers: { authorization: `Bearer ${token}` } });
  const { products } = await res.json();
  return Number(products.find((p: any) => p.name === nombre).stock);
}

test("el cajero registra una venta y la ve en el historial", async ({ page, request }) => {
  const producto = "Concha de vainilla";

  // 1. Iniciar sesión como cajero (se guarda el token para consultar la API).
  await page.goto("/login");
  await page.fill("#email", "cajero@levalerie.test");
  await page.fill("#password", contrasenaCajero());
  const respLogin = page.waitForResponse((r) => r.url().endsWith("/users/login"));
  await page.click("button[type=submit]");
  const token = (await (await respLogin).json()).accessToken;
  await expect(page).not.toHaveURL(/login/);
  const stockAntes = await stockDe(request, token, producto);

  // 2. Agregar 2 piezas al carrito y cobrar.
  await page.getByRole("link", { name: "Punto de venta" }).click();
  await page.fill("input.search", "vainilla");
  await page.locator(".prod-btn", { hasText: producto }).click();
  await page.locator(".cart-line button", { hasText: "+" }).click();
  await expect(page.locator(".total")).toContainText("30.00");
  await page.click("button.cobrar");

  // 3. Se muestra el ticket con el total correcto.
  const ticket = page.locator(".ticket");
  await expect(ticket).toBeVisible();
  await expect(ticket).toContainText(`2 x ${producto}`);
  await expect(ticket).toContainText("30.00");
  const numero = (await ticket.locator(".ticket-meta").first().innerText()).match(/#(\d+)/)![1];
  await page.screenshot({ path: "e2e-resultados/01_ticket.png" });
  await page.getByRole("button", { name: "Nueva venta" }).click();

  // 4. La venta aparece en el historial.
  await page.getByRole("link", { name: "Historial de ventas" }).click();
  await expect(page.locator("tbody")).toContainText(`#${numero}`);
  await page.screenshot({ path: "e2e-resultados/02_historial.png" });

  // 5. El stock bajó 2 piezas.
  expect(await stockDe(request, token, producto)).toBe(stockAntes - 2);
});
