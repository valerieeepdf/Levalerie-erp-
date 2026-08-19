import { PrismaClient } from "@prisma/client";

// Cliente único de Prisma para toda la app. Todas las queries pasan por el
// query builder de Prisma (SEC15): nunca se concatenan strings SQL.
export const prisma = new PrismaClient();
