import bcrypt from "bcrypt";
import type { FastifyInstance } from "fastify";
import { prisma } from "../../prisma.js";
import { EMAIL_PATTERN, PHONE_PATTERN, uuidParam } from "../../schemas/common.js";
import { BCRYPT_SALT_ROUNDS } from "../auth/auth.service.js";

const ROLES = ["ADMIN", "INVENTARIO", "CAJERO"];

const createUserSchema = {
  type: "object",
  required: ["name", "email", "password", "role"],
  additionalProperties: false,
  properties: {
    name: { type: "string", minLength: 1, maxLength: 150 },
    email: { type: "string", pattern: EMAIL_PATTERN, maxLength: 200 },
    password: { type: "string", minLength: 8, maxLength: 200 },
    role: { type: "string", enum: ROLES },
    // Celular para recuperar la contraseña por SMS (opcional).
    phone: { type: "string", pattern: PHONE_PATTERN },
  },
};

const updateUserSchema = {
  type: "object",
  required: ["name", "role"],
  additionalProperties: false,
  properties: {
    name: { type: "string", minLength: 1, maxLength: 150 },
    role: { type: "string", enum: ROLES },
    // Opcional: si viene, el ADMIN restablece la contraseña del usuario.
    password: { type: "string", minLength: 8, maxLength: 200 },
    // Celular para recuperar la contraseña; null lo quita.
    phone: { anyOf: [{ type: "string", pattern: PHONE_PATTERN }, { type: "null" }] },
  },
};

// Nunca se expone passwordHash ni datos de bloqueo internos.
const publicUserSelect = {
  id: true,
  email: true,
  name: true,
  role: true,
  phone: true,
  active: true,
  lockedUntil: true,
  createdAt: true,
} as const;

type Role = "ADMIN" | "INVENTARIO" | "CAJERO";

// Evita dejar el sistema sin ningún ADMIN activo (por cambio de rol o
// desactivación del último administrador).
// Un mismo celular no puede quedar en dos cuentas: el SMS no sabría a cuál
// cambiarle la contraseña.
async function assertPhoneFree(app: FastifyInstance, phone: string | null | undefined, exceptId?: string) {
  if (!phone) return;
  const owner = await prisma.user.findUnique({ where: { phone } });
  if (owner && owner.id !== exceptId) {
    throw app.httpErrors.conflict("Ese número ya está registrado en otro usuario.");
  }
}

async function assertNotLastAdmin(app: FastifyInstance, userId: string) {
  const otherAdmins = await prisma.user.count({
    where: { role: "ADMIN", active: true, NOT: { id: userId } },
  });
  if (otherAdmins === 0) {
    throw app.httpErrors.conflict("Debe existir al menos un administrador activo.");
  }
}

// Gestión de usuarios y roles (reporte, 4.2): solo ADMIN.
export async function usersRoutes(app: FastifyInstance) {
  const adminOnly = { onRequest: [app.authenticate, app.authorize(["ADMIN"])] };

  app.get("/users", adminOnly, async (_request, reply) => {
    const users = await prisma.user.findMany({ select: publicUserSelect, orderBy: { name: "asc" } });
    return reply.send({
      users,
      metrics: {
        total: users.length,
        active: users.filter((u) => u.active).length,
        byRole: Object.fromEntries(ROLES.map((r) => [r, users.filter((u) => u.role === r && u.active).length])),
      },
    });
  });

  app.post("/users", { ...adminOnly, schema: { body: createUserSchema } }, async (request, reply) => {
    const body = request.body as { name: string; email: string; password: string; role: Role; phone?: string };
    const email = body.email.toLowerCase();

    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) throw app.httpErrors.conflict("Ya existe un usuario con ese correo.");
    await assertPhoneFree(app, body.phone);

    const passwordHash = await bcrypt.hash(body.password, BCRYPT_SALT_ROUNDS);
    const user = await prisma.user.create({
      data: { name: body.name, email, role: body.role, passwordHash, phone: body.phone ?? null },
      select: publicUserSelect,
    });
    await prisma.auditLog.create({
      data: {
        action: "USER_CREATED",
        entityType: "User",
        entityId: user.id,
        userId: request.user.sub,
        metadata: { role: user.role },
      },
    });
    return reply.code(201).send({ user });
  });

  app.put(
    "/users/:id",
    { ...adminOnly, schema: { params: uuidParam, body: updateUserSchema } },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const body = request.body as { name: string; role: Role; password?: string; phone?: string | null };

      const current = await prisma.user.findUnique({ where: { id } });
      if (!current) throw app.httpErrors.notFound("Usuario no encontrado.");
      await assertPhoneFree(app, body.phone, id);

      if (current.role !== body.role) {
        if (id === request.user.sub) {
          throw app.httpErrors.badRequest("No puedes cambiar tu propio rol.");
        }
        if (current.role === "ADMIN" && current.active) await assertNotLastAdmin(app, id);
      }

      const passwordHash = body.password ? await bcrypt.hash(body.password, BCRYPT_SALT_ROUNDS) : undefined;

      const user = await prisma.$transaction(async (tx) => {
        const updated = await tx.user.update({
          where: { id },
          data: {
            name: body.name,
            role: body.role,
            ...(passwordHash ? { passwordHash } : {}),
            // Si no viene «phone» se deja como estaba; null lo borra.
            ...(body.phone !== undefined ? { phone: body.phone } : {}),
          },
          select: publicUserSelect,
        });
        // Un cambio de rol o contraseña cierra las sesiones abiertas para que
        // el nuevo permiso aplique al renovar el token.
        if (passwordHash || current.role !== body.role) {
          await tx.refreshToken.updateMany({
            where: { userId: id, revokedAt: null },
            data: { revokedAt: new Date() },
          });
        }
        await tx.auditLog.create({
          data: {
            action: passwordHash ? "USER_UPDATED_PASSWORD_RESET" : "USER_UPDATED",
            entityType: "User",
            entityId: id,
            userId: request.user.sub,
            metadata: { fromRole: current.role, toRole: body.role },
          },
        });
        return updated;
      });

      return reply.send({ user });
    },
  );

  app.patch("/users/:id/deactivate", { ...adminOnly, schema: { params: uuidParam } }, async (request, reply) => {
    const { id } = request.params as { id: string };
    if (id === request.user.sub) throw app.httpErrors.badRequest("No puedes desactivar tu propia cuenta.");

    const current = await prisma.user.findUnique({ where: { id } });
    if (!current) throw app.httpErrors.notFound("Usuario no encontrado.");
    if (current.role === "ADMIN" && current.active) await assertNotLastAdmin(app, id);

    const user = await prisma.$transaction(async (tx) => {
      const updated = await tx.user.update({ where: { id }, data: { active: false }, select: publicUserSelect });
      await tx.refreshToken.updateMany({
        where: { userId: id, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      await tx.auditLog.create({
        data: { action: "USER_DEACTIVATED", entityType: "User", entityId: id, userId: request.user.sub },
      });
      return updated;
    });
    return reply.send({ user });
  });

  app.patch("/users/:id/activate", { ...adminOnly, schema: { params: uuidParam } }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const current = await prisma.user.findUnique({ where: { id } });
    if (!current) throw app.httpErrors.notFound("Usuario no encontrado.");

    // Reactivar también limpia un bloqueo por intentos fallidos.
    const user = await prisma.user.update({
      where: { id },
      data: { active: true, failedLoginAttempts: 0, lockedUntil: null },
      select: publicUserSelect,
    });
    await prisma.auditLog.create({
      data: { action: "USER_ACTIVATED", entityType: "User", entityId: id, userId: request.user.sub },
    });
    return reply.send({ user });
  });
}
