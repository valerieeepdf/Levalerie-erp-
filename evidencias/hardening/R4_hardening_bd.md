# R4 (ampliación) — Hardening de la base de datos

Base de datos: PostgreSQL 18 en Neon (nube) y PostgreSQL 16 en Docker (pruebas,
puerto 5435). Fecha: 4 de diciembre de 2026.

## 1. Conexión cifrada

La cadena de conexión a Neon exige `sslmode=require` y
`channel_binding=require`: el tráfico va cifrado con TLS y el canal queda
ligado a la autenticación (SCRAM), lo que evita un intermediario. Las cadenas
de conexión solo están en `backend/.env` y `backend/.env.nube`, que están en
`.gitignore`.

## 2. Mínimo privilegio (`prisma/permisos_app.sql`)

Antes, el backend se conectaba con el dueño de la base (`neondb_owner` en Neon
y el superusuario `levalerie` en local), que puede crear, modificar y borrar
cualquier tabla. Ahora usa `levalerie_app`, con solo los permisos que el
código necesita. Se obtuvieron revisando todas las operaciones de Prisma del
backend:

| Tabla | Permisos de `levalerie_app` |
| --- | --- |
| `AuditLog` | SELECT, INSERT (no puede modificar ni borrar la bitácora) |
| `Sale`, `SaleItem` | SELECT, INSERT (una venta no se modifica ni se borra) |
| `PurchaseItem` | SELECT, INSERT |
| `RecipeItem` | SELECT, INSERT, DELETE (al editar una receta se reemplazan sus insumos) |
| `User`, `Category`, `Supplier`, `Insumo`, `Product`, `Recipe`, `Purchase`, `RefreshToken`, `PasswordResetToken` | SELECT, INSERT, UPDATE (las bajas son lógicas) |
| `_prisma_migrations` | Sin acceso |
| Esquema `public` | USAGE, sin CREATE (no puede crear tablas) |

Las migraciones usan la conexión del dueño (`DIRECT_URL` en
`schema.prisma`). La contraseña de `levalerie_app` no está en el código.

**Verificación:**

- Local: `test/permisos.integracion.test.ts` (5 pruebas). Además, una prueba
  de humo de las 24 rutas que escriben en la base, conectada como
  `levalerie_app`: todas responden bien, sin errores de permisos.
- Neon, consultas como `levalerie_app`:

  ```
  delete from "AuditLog" ...        -> permission denied for table AuditLog
  update "Sale" set total=0 ...     -> permission denied for table Sale
  create table prueba_permiso ...   -> permission denied for schema public
  select * from _prisma_migrations  -> permission denied for table _prisma_migrations
  ```

## 3. Integridad en la propia base (migración `20261204120000_integridad`)

La API ya valida los datos, pero la base no debe depender solo de ella. Si
alguien se salta la API o llegan dos peticiones al mismo tiempo, la base
rechaza los datos inconsistentes:

- Índice único `Supplier_name_key`: corrige **DEF-01**. Un doble clic en
  «Guardar» creaba dos proveedores, porque revisar y luego insertar no es
  atómico.
- 20 reglas `CHECK`:
  - Nombres no vacíos en los 5 catálogos.
  - Stock, stock mínimo, costos y totales mayores o iguales a 0.
  - Precio de producto, rendimiento de receta y cantidades mayores a 0.
  - Una compra `RECIBIDA` siempre tiene `receivedAt`, y una `PENDIENTE`
    nunca la tiene.
  - Los intentos de login fallidos no pueden ser negativos.
- La API traduce estos errores a `409` con un mensaje genérico, sin detalles
  internos (`app.ts`).

**Verificación** (`evidencias/pruebas/bd-integracion-y-permisos.txt`):

- DEF-01: 0 de 10 intentos simultáneos crearon duplicados; una petición
  recibe 201 y la otra 409.
- Un `UPDATE` directo que dejaría el stock negativo es rechazado por la base.
- Las 11 pruebas de integración pasan.

## 4. Limpieza de datos

Las bases tenían datos de las prácticas: proveedores duplicados, categorías
«Pruebas P8», productos con precio 0, insumos neutralizados, usuarios de
prueba y sesiones vencidas. El 4 de diciembre se reiniciaron con datos de
demostración:

1. Primero se hizo un respaldo completo (sección 5).
2. El reinicio se hizo en una sola transacción.
3. **La bitácora no se tocó.** Se agregó un registro `DATA_RESET` con el
   motivo, el nombre del respaldo y el número de filas borradas y creadas.
4. Se conservaron los 3 usuarios reales y se borraron las sesiones vencidas
   o revocadas.
5. Un diagnóstico posterior (duplicados, negativos, totales de ventas y
   compras, referencias a registros inactivos, correos y datos de prueba)
   salió sin ningún hallazgo.

## 5. Respaldos y recuperación

| Mecanismo | Cómo | Evidencia |
| --- | --- | --- |
| Restauración a un punto anterior (Neon) | Neon guarda el historial de cambios y permite restaurar la base o crear una rama a un momento anterior (consola de Neon → *Restore*). | Función del servicio, configurada en la cuenta del proyecto. |
| Respaldo lógico (`pg_dump`) | `docker run --rm -e NEON -v <carpeta>:/out postgres:18-alpine pg_dump "$NEON" --format=custom --no-owner --file=/out/<archivo>.dump` | `respaldos_bd/neon_2026-12-04_despues_de_limpiar.dump` (fuera del proyecto, porque contiene hashes) |
| Prueba de restauración | El respaldo se restauró con `pg_restore` en un contenedor limpio, se contaron las tablas y se borró el contenedor. | `bd-prueba-restauracion.txt`: 6 productos, 13 insumos, 5 ventas, 477 registros de bitácora, 20 CHECK, 4 migraciones, sin errores |

**Procedimiento recomendado:** hacer un respaldo antes de cada migración o
cambio masivo de datos, probar periódicamente que se pueda restaurar y
guardar los archivos fuera del repositorio.

## Pendiente para activarlo en la nube

En Render: cambiar `DATABASE_URL` por la conexión de `levalerie_app`
(`NEON_DATABASE_URL_APP` en `.env.nube`), agregar `DIRECT_URL` con la del
dueño y desplegar el backend. La migración de integridad ya está aplicada
en Neon y registrada en `_prisma_migrations`, así que el despliegue no la
repite.
