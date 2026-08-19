# R4 — Configuración segura y hardening

## Cabeceras de seguridad HTTP

Evidencia: `headers-health-endpoint.txt` (captura real con `curl -i`).

Cabeceras confirmadas activas en cada respuesta (vía `@fastify/helmet`):
`Content-Security-Policy` (restrictiva: `default-src 'self'`, `object-src
'none'`, `script-src 'self'` sin `unsafe-inline`), `X-Content-Type-Options:
nosniff`, `X-Frame-Options: SAMEORIGIN`, `Referrer-Policy: no-referrer`,
`Cross-Origin-Opener-Policy`, `Cross-Origin-Resource-Policy`. En producción
(`env.isProduction`) se añade además `Strict-Transport-Security` — no se
fuerza en desarrollo porque no hay HTTPS local.

## Secretos

Evidencia: `secretos-verificacion.txt`.

- Ningún archivo `.env` está trackeado por git (`.gitignore` líneas 5-8).
- Búsqueda de patrones `password=`, `secret=`, `api_key=` con valor
  literal en `src/` de backend y frontend: sin resultados.
- Todos los secretos (JWT, credenciales de BD) se leen exclusivamente de
  variables de entorno (`src/env.ts`), con validación de que existan al
  arrancar (`required()`) y un chequeo adicional que impide arrancar en
  producción con los valores de ejemplo del `.env.example`.

## Logging

Evidencia: `logging-redaction.txt`.

- Configuración de redacción en `logger.ts`: `password`, `passwordHash`,
  `token`, `accessToken`, `refreshToken` y cabeceras `authorization`/
  `cookie` se eliminan (`remove: true`) antes de escribirse a log.
- Prueba en vivo: se envió una contraseña de prueba fácilmente
  identificable (`esta-password-no-debe-aparecer-en-logs`) en un intento de
  login fallido; se confirmó que **no aparece en ninguna línea del log del
  servidor** (`grep -c` → 0 coincidencias).

## Defaults seguros

- **Roles:** un usuario nuevo se crea por defecto con rol `CAJERO` (el
  menos privilegiado), nunca `ADMIN` (`schema.prisma`, `model User`).
- **Categorías/Productos/Insumos:** se crean `active: true` pero requieren
  acción explícita de un ADMIN para desactivarse — no hay un estado
  "oculto por defecto" que pueda ocultar accidentalmente datos, y a la
  inversa, los inactivos se excluyen por defecto de los listados
  (`where: { active: true }` salvo que se pida explícitamente lo contrario).
- **CORS:** origen explícito (`CORS_ORIGIN`), nunca wildcard `*`, ni
  siquiera en desarrollo.
- **Errores:** en producción (`env.isProduction`) el mensaje de error 500
  genérico oculta el detalle real (`app.ts`, `setErrorHandler`); en
  desarrollo se muestra el mensaje real para depurar. Nunca se expone
  stack trace al cliente en ningún entorno.

## Defensa en profundidad

Ejemplo concreto tomado del propio proyecto — el endpoint
`POST /categories` está protegido por **cuatro capas independientes**:

1. **Autenticación:** `app.authenticate` exige un JWT válido y no expirado.
2. **Autorización:** `app.authorize(["ADMIN"])` valida el rol contra el
   token — verificado en pruebas: un CAJERO autenticado recibe `403
   FORBIDDEN` al intentarlo directamente por API (sin pasar por la UI).
3. **Validación de entrada:** JSON Schema (`categoryBodySchema`) rechaza
   payloads mal formados antes de que la lógica de negocio los toque.
4. **Integridad a nivel de datos:** restricción `@unique` en `name` a nivel
   de base de datos, más una verificación explícita de duplicados en la
   ruta — dos capas independientes contra el mismo problema (nombre
   duplicado), una en la aplicación y otra en el motor de base de datos.

Ninguna de estas capas depende de que el frontend "se porte bien": el
guard de Angular (`roleGuard`) es solo una capa adicional de UX, documentada
explícitamente como no-autoritativa en el propio código
(`core/guards/role.guard.ts`).
