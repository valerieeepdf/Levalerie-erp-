// Práctica 8 - prueba de integración que reproduce el defecto DEF-01
// (Práctica 7): dos altas del mismo proveedor al mismo tiempo (doble clic)
// quedaban guardadas las dos, porque la base no tenía índice único en el nombre.
//
// Corregido el 4 dic 2026 con la migración 20261204120000_integridad (índice
// único en Supplier.name): ahora una de las dos altas recibe 409.
import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import type { FastifyInstance } from "fastify";

import { buildApp } from "../src/app.js";
import { PrismaClient } from "@prisma/client";
import { prisma } from "../src/prisma.js";

// La app (levalerie_app) no puede borrar proveedores: la limpieza la hace el dueño.
const limpieza = new PrismaClient({ datasourceUrl: process.env.DIRECT_URL });

let app: FastifyInstance;
let token = "";
let url = "";

describe("Proveedores (API + base de datos de pruebas)", () => {
  before(async () => {
    assert.match(process.env.DATABASE_URL ?? "", /:5435\//, "Las pruebas solo corren contra la base de pruebas (puerto 5435)");
    app = await buildApp();
    // Se levanta en un puerto real: con inject() las peticiones se atienden
    // una tras otra y la carrera no se presenta; por HTTP sí.
    url = await app.listen({ port: 0, host: "127.0.0.1" });
    const login = await app.inject({
      method: "POST",
      url: "/users/login",
      payload: { email: "admin@levalerie.test", password: process.env.SEED_PW_ADMIN! },
    });
    token = login.json().accessToken;
  });

  after(async () => {
    await app.close();
    await prisma.$disconnect();
    await limpieza.$disconnect();
  });

  it("DEF-01: dos altas iguales al mismo tiempo deben dejar un solo proveedor", async () => {
    // La carrera no pasa siempre, por eso se intenta 10 veces.
    let duplicados = 0;
    for (let i = 0; i < 10; i++) {
      const nombre = `Concurrencia P8 ${Date.now().toString().slice(-6)}-${i}`;
      const alta = () =>
        fetch(`${url}/suppliers`, {
          method: "POST",
          headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
          body: JSON.stringify({ name: nombre, contact: "Prueba", email: "concurrencia@p8.test", phone: "4421234567" }),
        });
      const respuestas = await Promise.all([alta(), alta()]);
      const codigos = respuestas.map((r) => r.status).sort();
      const guardados = await prisma.supplier.count({ where: { name: nombre } });
      if (guardados > 1) duplicados++;
      assert.deepEqual(codigos, [201, 409], `respuestas: ${codigos}`);
      // La base de pruebas queda limpia
      await limpieza.supplier.deleteMany({ where: { name: nombre } });
    }

    console.log(`DEF-01 -> intentos con proveedor duplicado: ${duplicados} de 10`);
    assert.equal(duplicados, 0);
  });
});
