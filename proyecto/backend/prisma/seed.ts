import "dotenv/config";
import bcrypt from "bcrypt";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();
const SALT_ROUNDS = 12;

async function main() {
  console.log("Sembrando datos de desarrollo para Levalerie...");

  const users = [
    { email: "admin@levalerie.test", name: "Admin Levalerie", role: "ADMIN" as const, password: "Admin123!" },
    { email: "inventario@levalerie.test", name: "Encargado de Inventario", role: "INVENTARIO" as const, password: "Inventario123!" },
    { email: "cajero@levalerie.test", name: "Cajero Principal", role: "CAJERO" as const, password: "Cajero123!" },
  ];

  for (const u of users) {
    const passwordHash = await bcrypt.hash(u.password, SALT_ROUNDS);
    await prisma.user.upsert({
      where: { email: u.email },
      update: {},
      create: { email: u.email, name: u.name, role: u.role, passwordHash },
    });
  }

  const supplier = await prisma.supplier.upsert({
    where: { id: "00000000-0000-0000-0000-000000000001" },
    update: {},
    create: {
      id: "00000000-0000-0000-0000-000000000001",
      name: "Molinos del Valle",
      contact: "Laura Gómez",
      email: "ventas@molinosdelvalle.test",
      phone: "5555550101",
    },
  });

  const category = await prisma.category.upsert({
    where: { name: "Panes" },
    update: {},
    create: { name: "Panes", description: "Panes y bollería en general" },
  });

  const insumo = await prisma.insumo.upsert({
    where: { name: "Harina de trigo" },
    update: {},
    create: {
      name: "Harina de trigo",
      unit: "KG",
      minStock: 10,
      baseCost: 18.5,
      currentStock: 50,
      supplierId: supplier.id,
    },
  });

  await prisma.product.upsert({
    where: { name: "Concha de vainilla" },
    update: {},
    create: {
      name: "Concha de vainilla",
      description: "Pan dulce tradicional con cubierta de azúcar",
      type: "Pan dulce",
      unit: "PIEZA",
      price: 15,
      stock: 40,
      categoryId: category.id,
    },
  });

  console.log("Listo. Usuarios de prueba:");
  for (const u of users) console.log(`  - ${u.role}: ${u.email} / ${u.password}`);
  console.log(`Insumo de ejemplo: ${insumo.name} (proveedor: ${supplier.name})`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
