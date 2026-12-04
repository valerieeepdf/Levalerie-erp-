// Práctica 8 - pruebas de integración del registro de ventas.
// Usan la API real (buildApp + inject) y la base de datos de pruebas real
// (contenedor levalerie-dwi-pruebas, puerto 5435). No hay mocks.
//
// Ejecutar:  npm run test:integracion
import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import type { FastifyInstance } from "fastify";

import { buildApp } from "../src/app.js";
import { PrismaClient } from "@prisma/client";
import { prisma } from "../src/prisma.js";

// La app (levalerie_app) no puede borrar ventas ni productos: la limpieza la hace el dueño.
const limpieza = new PrismaClient({ datasourceUrl: process.env.DIRECT_URL });

let app: FastifyInstance;
let token = "";
const sufijo = Date.now().toString().slice(-6);

async function crearProducto(nombre: string, precio: number, stock: number, categoryId: string) {
  const res = await app.inject({
    method: "POST",
    url: "/products",
    headers: { authorization: `Bearer ${token}` },
    payload: { name: nombre, description: "Producto de prueba P8", type: "Pan dulce", categoryId, price: precio, initialStock: stock, unit: "PIEZA" },
  });
  assert.equal(res.statusCode, 201, res.body);
  return res.json().product.id as string;
}

async function vender(items: { productId: string; quantity: number }[]) {
  return app.inject({
    method: "POST",
    url: "/sales",
    headers: { authorization: `Bearer ${token}` },
    payload: { items },
  });
}

async function stockDe(id: string) {
  const p = await prisma.product.findUniqueOrThrow({ where: { id } });
  return Number(p.stock);
}

describe("Registro de ventas (API + base de datos de pruebas)", () => {
  let categoria = "";
  let concha = "";
  let bolillo = "";

  before(async () => {
    // Se comprueba que es la base de pruebas y no otra.
    assert.match(process.env.DATABASE_URL ?? "", /:5435\//, "Las pruebas solo corren contra la base de pruebas (puerto 5435)");

    app = await buildApp();
    await app.ready();

    const login = await app.inject({
      method: "POST",
      url: "/users/login",
      payload: { email: "admin@levalerie.test", password: process.env.SEED_PW_ADMIN! },
    });
    assert.equal(login.statusCode, 200, login.body);
    token = login.json().accessToken;

    const cat = await app.inject({
      method: "POST",
      url: "/categories",
      headers: { authorization: `Bearer ${token}` },
      payload: { name: `Pruebas P8 ${sufijo}`, description: "Categoría para las pruebas de integración" },
    });
    assert.equal(cat.statusCode, 201, cat.body);
    categoria = cat.json().category.id;

    concha = await crearProducto(`Concha P8 ${sufijo}`, 12.5, 10, categoria);
    bolillo = await crearProducto(`Bolillo P8 ${sufijo}`, 3, 2, categoria);
  });

  after(async () => {
    // La base de pruebas queda limpia: se borra lo que crearon estas pruebas.
    await limpieza.sale.deleteMany({ where: { items: { some: { productId: { in: [concha, bolillo] } } } } });
    await limpieza.product.deleteMany({ where: { id: { in: [concha, bolillo] } } });
    await limpieza.category.deleteMany({ where: { id: categoria } });
    await app.close();
    await prisma.$disconnect();
    await limpieza.$disconnect();
  });

  it("flujo correcto: la venta se guarda, el total lo calcula el servidor y el stock baja", async () => {
    const res = await vender([{ productId: concha, quantity: 4 }]);

    assert.equal(res.statusCode, 201);
    const ticket = res.json().sale;
    assert.equal(ticket.total, 50); // 4 x 12.50

    // Se revisa directo en la base de datos.
    assert.equal(await stockDe(concha), 6);
    const guardada = await prisma.sale.findUniqueOrThrow({ where: { id: ticket.id }, include: { items: true } });
    assert.equal(guardada.items.length, 1);
    assert.equal(Number(guardada.items[0].quantity), 4); // Prisma lo regresa como Decimal
    assert.equal(Number(guardada.total), 50);
  });

  it("error: si un producto no tiene stock suficiente se rechaza toda la venta y nada cambia", async () => {
    const ventasAntes = await prisma.sale.count();
    const conchaAntes = await stockDe(concha);

    // El primer renglón sí tiene stock; el segundo no (stock 2).
    const res = await vender([
      { productId: concha, quantity: 1 },
      { productId: bolillo, quantity: 5 },
    ]);

    assert.equal(res.statusCode, 400);
    assert.match(res.json().message, /Stock insuficiente/);
    // La transacción se deshizo: no se descontó la concha ni se guardó la venta.
    assert.equal(await stockDe(concha), conchaAntes);
    assert.equal(await stockDe(bolillo), 2);
    assert.equal(await prisma.sale.count(), ventasAntes);
  });

  it("error: no se puede vender un producto desactivado", async () => {
    const des = await app.inject({
      method: "PATCH",
      url: `/products/${bolillo}/deactivate`,
      headers: { authorization: `Bearer ${token}` },
    });
    assert.equal(des.statusCode, 200, des.body);

    const res = await vender([{ productId: bolillo, quantity: 1 }]);

    assert.equal(res.statusCode, 400);
    assert.match(res.json().message, /Producto no disponible/);
    assert.equal(await stockDe(bolillo), 2);
  });

  it("validación: la API rechaza una cantidad de 0 antes de tocar la base", async () => {
    const res = await vender([{ productId: concha, quantity: 0 }]);
    assert.equal(res.statusCode, 400);
  });

  it("integridad: la base de datos no deja el stock en negativo aunque se salte la API", async () => {
    // Migración 20261204120000_integridad: CHECK (stock >= 0).
    const antes = await stockDe(concha);
    await assert.rejects(
      prisma.product.update({ where: { id: concha }, data: { stock: { decrement: antes + 1 } } }),
    );
    assert.equal(await stockDe(concha), antes);
  });
});
