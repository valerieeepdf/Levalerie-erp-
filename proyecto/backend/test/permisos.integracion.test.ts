// Seguridad de la base de datos: el backend se conecta con levalerie_app,
// un usuario con mínimo privilegio (prisma/permisos_app.sql).
// Las pruebas no borran nada: los where no coinciden con ninguna fila, pero
// PostgreSQL revisa el permiso antes de buscar filas.
import { after, describe, it } from "node:test";
import assert from "node:assert/strict";

import { prisma } from "../src/prisma.js";

const ninguno = { where: { id: "no-existe" } };

describe("Usuario de la BD con mínimo privilegio (levalerie_app)", () => {
  after(async () => {
    await prisma.$disconnect();
  });

  it("la app se conecta con levalerie_app y no con el dueño de la base", async () => {
    assert.match(process.env.DATABASE_URL ?? "", /:5435\//, "Las pruebas solo corren contra la base de pruebas (puerto 5435)");
    const [fila] = await prisma.$queryRaw<{ usuario: string }[]>`select current_user as usuario`;
    assert.equal(fila.usuario, "levalerie_app");
  });

  it("no puede modificar ni borrar la bitácora (AuditLog)", async () => {
    await assert.rejects(prisma.auditLog.updateMany({ ...ninguno, data: { action: "X" } }), /permission denied/i);
    await assert.rejects(prisma.auditLog.deleteMany(ninguno), /permission denied/i);
  });

  it("no puede modificar ni borrar ventas", async () => {
    await assert.rejects(prisma.sale.updateMany({ ...ninguno, data: { total: 0 } }), /permission denied/i);
    await assert.rejects(prisma.sale.deleteMany(ninguno), /permission denied/i);
  });

  it("no puede crear tablas ni leer la tabla de migraciones", async () => {
    await assert.rejects(prisma.$executeRawUnsafe("CREATE TABLE prueba_permiso (id int)"), /permission denied/i);
    await assert.rejects(prisma.$queryRawUnsafe("SELECT * FROM _prisma_migrations"), /permission denied/i);
  });

  it("sí puede leer y hacer su trabajo normal", async () => {
    assert.ok((await prisma.product.count()) >= 0);
    assert.ok((await prisma.auditLog.count()) >= 0);
  });
});
