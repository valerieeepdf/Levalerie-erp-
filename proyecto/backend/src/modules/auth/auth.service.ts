import crypto from "node:crypto";
import bcrypt from "bcrypt";
import type { FastifyInstance } from "fastify";
import { env } from "../../env.js";
import { Errors } from "../../errors.js";
import { prisma } from "../../prisma.js";
import type { Role } from "../../plugins/auth.js";

const BCRYPT_SALT_ROUNDS = 12; // SEC2: hash bcrypt, salt rounds >= 10.

function hashToken(token: string): string {
  // Los refresh/reset tokens se guardan solo como hash (igual que una
  // contraseña): si la BD se filtra, no se pueden reutilizar directamente.
  return crypto.createHash("sha256").update(token).digest("hex");
}

export async function verifyCredentials(email: string, password: string) {
  const user = await prisma.user.findUnique({ where: { email } });

  // SEC5: bloqueo temporal tras N intentos fallidos consecutivos.
  if (user?.lockedUntil && user.lockedUntil > new Date()) {
    const minutesLeft = Math.ceil((user.lockedUntil.getTime() - Date.now()) / 60000);
    throw Errors.accountLocked(minutesLeft);
  }

  const passwordOk = user?.active ? await bcrypt.compare(password, user.passwordHash) : false;

  if (!user?.active || !passwordOk) {
    if (user?.active) {
      const attempts = user.failedLoginAttempts + 1;
      const shouldLock = attempts >= env.loginMaxAttempts;
      await prisma.user.update({
        where: { id: user.id },
        data: {
          failedLoginAttempts: shouldLock ? 0 : attempts,
          lockedUntil: shouldLock
            ? new Date(Date.now() + env.loginLockoutMinutes * 60_000)
            : undefined,
        },
      });
      await prisma.auditLog.create({
        data: { action: "LOGIN_FAILED", entityType: "User", entityId: user.id, userId: user.id },
      });
    }
    // Mensaje genérico: no revela si el email existe o si fue la contraseña
    // (evita enumeración de usuarios).
    throw Errors.invalidCredentials();
  }

  if (user.failedLoginAttempts > 0 || user.lockedUntil) {
    await prisma.user.update({
      where: { id: user.id },
      data: { failedLoginAttempts: 0, lockedUntil: null },
    });
  }

  await prisma.auditLog.create({
    data: { action: "LOGIN_SUCCESS", entityType: "User", entityId: user.id, userId: user.id },
  });

  return user;
}

export function signAccessToken(app: FastifyInstance, user: { id: string; email: string; role: Role }) {
  return app.jwt.access.sign({ sub: user.id, email: user.email, role: user.role });
}

export async function issueRefreshToken(app: FastifyInstance, userId: string) {
  // `jti` aleatorio: sin él, dos tokens emitidos al mismo usuario en el mismo
  // segundo (p.ej. login y refresh inmediato desde el reloj) serían idénticos
  // y chocarían con el índice único de tokenHash.
  const token = app.jwt.refresh.sign({ sub: userId, jti: crypto.randomUUID() });
  const decoded = app.jwt.refresh.decode<{ exp: number }>(token);
  await prisma.refreshToken.create({
    data: {
      tokenHash: hashToken(token),
      userId,
      expiresAt: new Date((decoded?.exp ?? Math.floor(Date.now() / 1000) + 604800) * 1000),
    },
  });
  return token;
}

export async function rotateRefreshToken(app: FastifyInstance, presentedToken: string) {
  let payload: { sub: string };
  try {
    payload = app.jwt.refresh.verify<{ sub: string }>(presentedToken);
  } catch {
    throw Errors.unauthorized();
  }

  const stored = await prisma.refreshToken.findUnique({
    where: { tokenHash: hashToken(presentedToken) },
  });

  // SEC4: si el token no existe, ya fue revocado (logout) o expiró en BD,
  // se rechaza aunque la firma JWT siga siendo válida.
  if (!stored || stored.revokedAt || stored.expiresAt < new Date()) {
    throw Errors.unauthorized();
  }

  const user = await prisma.user.findUnique({ where: { id: payload.sub } });
  if (!user?.active) {
    throw Errors.unauthorized();
  }

  // Rotación: se invalida el token usado y se emite uno nuevo.
  await prisma.refreshToken.update({
    where: { id: stored.id },
    data: { revokedAt: new Date() },
  });

  const newRefreshToken = await issueRefreshToken(app, user.id);
  const newAccessToken = signAccessToken(app, user);
  return { user, accessToken: newAccessToken, refreshToken: newRefreshToken };
}

export async function revokeRefreshToken(presentedToken: string) {
  const tokenHash = hashToken(presentedToken);
  await prisma.refreshToken.updateMany({
    where: { tokenHash, revokedAt: null },
    data: { revokedAt: new Date() },
  });
}

export async function createPasswordResetToken(email: string) {
  const user = await prisma.user.findUnique({ where: { email } });
  // Siempre se responde igual exista o no el usuario (evita enumeración).
  if (!user?.active) return null;

  const rawToken = crypto.randomBytes(32).toString("hex");
  await prisma.passwordResetToken.create({
    data: {
      tokenHash: hashToken(rawToken),
      userId: user.id,
      expiresAt: new Date(Date.now() + 15 * 60_000), // SEC3: expiración corta.
    },
  });
  return rawToken;
}

export async function resetPassword(rawToken: string, newPassword: string) {
  const tokenHash = hashToken(rawToken);
  const record = await prisma.passwordResetToken.findUnique({ where: { tokenHash } });

  if (!record || record.usedAt || record.expiresAt < new Date()) {
    throw Errors.badRequest("El enlace de recuperación no es válido o ya expiró.");
  }

  const passwordHash = await bcrypt.hash(newPassword, BCRYPT_SALT_ROUNDS);
  await prisma.$transaction([
    prisma.user.update({ where: { id: record.userId }, data: { passwordHash } }),
    prisma.passwordResetToken.update({ where: { id: record.id }, data: { usedAt: new Date() } }),
    // Cerrar todas las sesiones activas tras un cambio de contraseña.
    prisma.refreshToken.updateMany({
      where: { userId: record.userId, revokedAt: null },
      data: { revokedAt: new Date() },
    }),
    prisma.auditLog.create({
      data: { action: "PASSWORD_RESET", entityType: "User", entityId: record.userId, userId: record.userId },
    }),
  ]);
}

/**
 * Cambia la contraseña de la cuenta que tiene registrado [phone], ya
 * verificado por SMS (ver firebase-phone.ts). También quita un bloqueo por
 * intentos fallidos y cierra todas las sesiones abiertas.
 */
export async function resetPasswordByPhone(phone: string, newPassword: string) {
  const user = await prisma.user.findUnique({ where: { phone } });
  if (!user?.active) {
    // Quien llega aquí ya demostró que el número es suyo, así que decir que
    // no hay cuenta con él no expone a nadie más.
    throw Errors.badRequest("Ese número no está registrado en ninguna cuenta activa. Pide al administrador que lo agregue.");
  }

  const passwordHash = await bcrypt.hash(newPassword, BCRYPT_SALT_ROUNDS);
  await prisma.$transaction([
    prisma.user.update({
      where: { id: user.id },
      data: { passwordHash, failedLoginAttempts: 0, lockedUntil: null },
    }),
    prisma.refreshToken.updateMany({
      where: { userId: user.id, revokedAt: null },
      data: { revokedAt: new Date() },
    }),
    prisma.auditLog.create({
      data: { action: "PASSWORD_RESET_SMS", entityType: "User", entityId: user.id, userId: user.id },
    }),
  ]);
}

export { BCRYPT_SALT_ROUNDS, hashToken };
