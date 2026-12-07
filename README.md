# Levalerie — ERP + Evaluación 2 Remedial de Seguridad

Rama `evaluacion-2-remedial` — Auditoría de seguridad sobre el proyecto real
Levalerie (ERP de panadería), conforme a `docs/SEGG_Evaluacion_2_Remedial.pdf`.

## Nombre y objetivo del proyecto

**Levalerie ERP**: plataforma de gestión integral para una panadería
(catálogo de productos e insumos, categorías, punto de venta, recetas y
compras), con dos clientes móviles: un reloj Wear OS para el panadero y un
teléfono Android de producción. Objetivo de
esta rama: demostrar el ciclo completo de auditoría de seguridad —
comprender → modelar → analizar → identificar → corregir → probar →
documentar → explicar — sobre este proyecto real.

Basado en `docs/Levalerie_Requerimientos_ERP.pdf`.

## Tecnologías y versiones relevantes

| Capa          | Tecnología                                          |
| ------------- | ---------------------------------------------------- |
| Frontend      | Angular 21 (standalone components, signals), SCSS    |
| Backend       | Fastify 5 + TypeScript, Prisma ORM 6.12               |
| Base de datos | PostgreSQL 18 en Neon (nube) y PostgreSQL 16 en Docker (pruebas) |
| Reloj         | Flutter (Wear OS 5)                                  |
| Teléfono      | Kotlin + Jetpack Compose, Wearable Data Layer, Cloud Firestore |
| Auth          | JWT (access + refresh), bcrypt, RBAC                  |
| SAST          | Semgrep, SonarQube (ver `evidencias/sast/`)           |
| DAST          | OWASP ZAP baseline (ver `evidencias/dast/`)           |
| SCA           | npm audit y OSV-Scanner (ver `evidencias/sca/`)       |
| DAST móvil    | Pruebas OWASP MASTG con adb (ver `evidencias/dast/dispositivos/`) |

## Alcance funcional actual (MVP)

- **Login** — email/password, JWT, bloqueo por intentos fallidos, recuperación de contraseña
  con código por SMS (Firebase Phone Auth; el administrador registra el celular de cada usuario).
- **Categorías** — CRUD (solo ADMIN).
- **Proveedores** — CRUD con métricas (total/activos); crear, editar y
  desactivar solo ADMIN, consulta ADMIN/INVENTARIO.
- **Insumos** — CRUD con stock, costo y proveedor asociado (ADMIN/INVENTARIO).
- **Productos** — CRUD con imagen, categoría y stock (solo ADMIN).
- **Punto de Venta** — carrito, cobro, ticket (ADMIN/CAJERO). El precio y el
  stock siempre se recalculan en el servidor, nunca se confía en lo enviado
  por el cliente.

- **Recetas, Compras e Historial de Ventas** — implementados.
- **Reloj (Wear OS)** — alertas de stock crítico y registro de producción.
- **Teléfono de producción** — controla la producción en el reloj y registra
  fallas de equipo en Cloud Firestore.

## Requisitos

- Node.js 22+ y npm 10+
- Docker Desktop (para PostgreSQL)

## Instalación y ejecución

### 1. Base de datos

```bash
cd proyecto
docker compose up -d
```

Levanta Postgres en el puerto **5433** (no 5432 — ver nota abajo).

> **Nota:** este proyecto mapea Postgres a `5433:5432` en `docker-compose.yml`
> porque en el entorno de desarrollo original el puerto 5432 tenía un estado
> de NAT corrupto en Docker Desktop para Windows (conexiones desde el host
> fallaban con error de autenticación aunque las credenciales eran
> correctas — confirmado probando la misma conexión exitosamente *dentro*
> del contenedor). Si tu entorno no tiene ese problema, puedes cambiar el
> mapeo a `5432:5432` y ajustar `DATABASE_URL` en `proyecto/backend/.env`.

### 2. Backend

```bash
cd proyecto/backend
cp .env.example .env
# Genera tus propios secretos JWT (no uses el ejemplo en producción):
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
# Pega el resultado en JWT_ACCESS_SECRET y JWT_REFRESH_SECRET de .env (valores distintos para cada uno)

npm install
npm run prisma:migrate   # crea las tablas (usa DIRECT_URL, el dueño de la base)

# Usuario de mínimo privilegio con el que se conecta la app (DATABASE_URL):
docker exec -i levalerie-db psql -U levalerie -d levalerie < prisma/permisos_app.sql
docker exec levalerie-db psql -U levalerie -d levalerie -c "ALTER ROLE levalerie_app PASSWORD 'la-misma-de-DATABASE_URL'"

npm run prisma:seed      # usuarios y datos de prueba
npm run dev               # http://localhost:3000
```

> En Windows, `tsx watch` puede no cerrar limpiamente el proceso anterior al
> recargar por cambios de archivo, dejando dos procesos compitiendo por el
> puerto. Si el servidor deja de reflejar tus cambios, verifica con
> `netstat -ano | findstr :3000` y mata el proceso viejo, o corre
> `npx tsx src/server.ts` (sin watch) y reinicia manualmente.

Usuarios de prueba (creados por el seed). Las contraseñas no se escriben aquí: el seed las toma de `backend/.env` (ver `.env.example`).

| Rol        | Email                      | Password         |
| ---------- | --------------------------- | ---------------- |
| ADMIN      | admin@levalerie.test        | `SEED_PW_ADMIN` en `backend/.env` |
| INVENTARIO | inventario@levalerie.test   | `SEED_PW_INVENTARIO` en `backend/.env` |
| CAJERO     | cajero@levalerie.test       | `SEED_PW_CAJERO` en `backend/.env` |

### 3. Frontend

```bash
cd proyecto/frontend
npm install
npm start   # http://localhost:4200
```

### 4. Enlace reloj (emulador) ↔ teléfono físico

El reloj Wear OS del emulador llega al teléfono por un puente USB
(`adb forward tcp:5601 tcp:5601`). La primera vez se empareja desde la app
Wear OS del teléfono (menú ⋮ → *Pair with emulator*). Ese puente se pierde si
adb se reinicia o el cable parpadea, así que durante la demo se deja corriendo
el vigilante:

```powershell
powershell -ExecutionPolicy Bypass -File proyecto/enlace_reloj_telefono.ps1
```

Detecta solo el teléfono por USB, rehace el puente si falta y reactiva los
servicios de Google del reloj si no se reconecta (recupera el enlace en
~15 s). Los registros de producción que el reloj guarda sin enlace viajan
como `DataItem` y llegan solos al teléfono al reconectar.

### Pruebas de remediación (R5)

Ver `evidencias/pruebas/` — cada prueba (P1 normal, P2 entrada inválida, P3
regresión, más la prueba de reversión) documenta objetivo, pasos, resultado
esperado/obtenido y evidencia.

## Configuración y variables de entorno

Ver `proyecto/backend/.env.example` — documenta cada variable. Ninguna
contiene un secreto real; los valores de ejemplo deben reemplazarse
localmente y nunca subirse a control de versiones (`.env` está en
`.gitignore`).

Variables clave:

- `DATABASE_URL` — conexión de la app con el usuario `levalerie_app`
  (mínimo privilegio, se crea con `proyecto/backend/prisma/permisos_app.sql`).
- `DIRECT_URL` — conexión del dueño de la base; solo la usan las migraciones.
- `JWT_ACCESS_SECRET` / `JWT_REFRESH_SECRET` — secretos independientes para
  cada tipo de token (así una fuga de uno no compromete el otro).
- `CORS_ORIGIN` — origen exacto permitido (sin wildcard).
- `LOGIN_MAX_ATTEMPTS` / `LOGIN_LOCKOUT_MINUTES` — política de bloqueo.

## Seguridad implementada (ver sección 11 del documento de requerimientos)

- JWT con expiración corta (15 min) + refresh token en cookie `httpOnly`,
  `SameSite=Strict`, con rotación y revocación en logout.
- Contraseñas con bcrypt (salt rounds 12).
- Bloqueo temporal de cuenta tras 5 intentos fallidos.
- Rate limiting global (`@fastify/rate-limit`) y estricto en endpoints de
  autenticación (5 req/min).
- RBAC validado en el backend en cada endpoint (`admin`, `inventario`,
  `cajero`) — los guards de Angular son solo una capa de UX.
- Validación de entrada vía JSON Schema en todas las rutas.
- Cabeceras de seguridad HTTP (`@fastify/helmet`), CORS restringido a un
  origen explícito.
- Validación de tipo/tamaño (máx. 5MB) en carga de imágenes de producto.
- Precio y stock de ventas recalculados siempre en el servidor.
- Logs sin datos sensibles (contraseñas/tokens redactados), manejo
  centralizado de errores sin exponer stack traces en producción.
- Auditoría de eventos críticos (login, cambios de contraseña, CRUD,
  ventas) en la tabla `AuditLog`.

### Seguridad de la base de datos

- Conexión cifrada con Neon (`sslmode=require`, `channel_binding=require`).
- Mínimo privilegio: la app usa `levalerie_app`, que solo puede hacer lo que
  el código hace. No puede crear ni borrar tablas, ni modificar o borrar la
  bitácora (`AuditLog`) o las ventas (`prisma/permisos_app.sql`).
- Integridad en la propia base (migración `20261204120000_integridad`):
  nombre de proveedor único (corrige DEF-01), stock y costos no negativos,
  precios y cantidades mayores a 0, y una compra recibida siempre tiene
  fecha de recepción.
- Contraseñas con bcrypt y tokens de sesión guardados solo como hash.
- Pruebas: `npm run test:integracion` (11 pruebas, incluidas las de
  permisos y de integridad). Por seguridad solo corren contra una base de
  pruebas en el puerto **5435** (borran y crean datos): por ejemplo
  `docker run -d --name levalerie-pruebas -e POSTGRES_USER=levalerie -e POSTGRES_PASSWORD=levalerie_dev_only -e POSTGRES_DB=levalerie -p 5435:5432 postgres:16-alpine`,
  y en `.env` usar `localhost:5435`. Se comprobó desde un clon limpio:
  migraciones, usuario `levalerie_app`, seed, compilación y 11 de 11 pruebas.

Dependencias: `npm audit` reporta 0 vulnerabilidades en el backend salvo un
hallazgo alto en `deepmerge-ts`, transitivo del **CLI de Prisma** (paquete de
desarrollo, no se empaqueta en producción); el fix disponible obliga a
downgradear Prisma a una versión con un cambio de configuración incompatible
con este proyecto, por lo que se documenta como riesgo aceptado.

## Ubicación de evidencias

| Área       | Carpeta                  |
| ---------- | ------------------------- |
| STRIDE     | `evidencias/stride/`      |
| SAST       | `evidencias/sast/`        |
| DAST       | `evidencias/dast/`        |
| SCA        | `evidencias/sca/`         |
| Hardening  | `evidencias/hardening/`   |
| Remediación | `evidencias/remediacion/`|
| Pruebas    | `evidencias/pruebas/`     |
| Matriz de hallazgos y cobertura por cliente | `evidencias/R3_matriz_integrada.md` |
| Reporte E2 integrado | `reporte/E2_Remedial_Seguridad.pdf` |

**Ampliación del 4 de diciembre de 2026 (versión 2.0 del E2):** el reloj, el
teléfono y la base de datos tienen su propio STRIDE, SAST, DAST, SCA y
hardening, en las subcarpetas `dispositivos/` y `bd/` de cada área. Resumen en
la sección «Ampliación» del reporte E2.

## Dos vulnerabilidades corregidas

Detalle completo (causa raíz, CVSS, cadena de ataque, evidencia
antes/después y pruebas) en `evidencias/remediacion/R5_remediacion.md`.

1. **H-01 — Validación de archivo basada en el `mimetype` declarado por el
   cliente** (`uploads.routes.ts`, CWE-434, CVSS 3.1 = 3.8 Low). Se
   demostró subiendo un HTML con `<script>` disfrazado de `image/png`.
   Corregido detectando el tipo real por firma binaria (magic bytes),
   ignorando el header declarado por el cliente.
2. **H-02 — Ausencia de `Cache-Control` en las respuestas de la API**
   (CWE-524, CVSS 3.1 = 3.7 Low, hallazgo DAST de OWASP ZAP). Corregido
   con un hook global que agrega `Cache-Control: no-store` a toda
   respuesta salvo las imágenes públicas de producto.

## Commits de remediación

Ver `evidencias/remediacion/commits.txt` para el hash y mensaje completo.
Commit: `99a34f545d1e79c142d23cb6ea50727d102e0b48` (`git show 99a34f5`).

## Estructura del repositorio (rama evaluacion-2-remedial)

```
evaluacion-2-remedial/
├── README.md
├── docs/                     # PDFs de referencia (requerimientos, guía SEGG)
├── reporte/
│   └── E2_Remedial_Seguridad.pdf
├── evidencias/
│   ├── stride/
│   ├── sast/
│   ├── dast/
│   ├── sca/
│   ├── hardening/
│   ├── remediacion/
│   └── pruebas/
└── proyecto/
    ├── docker-compose.yml
    ├── backend/               # API Fastify + Prisma
    │   ├── prisma/              # schema.prisma, migraciones, seed
    │   └── src/
    │       ├── modules/          # auth, categories, insumos, products, sales, uploads
    │       ├── plugins/          # security (helmet/cors/rate-limit), auth (jwt/rbac)
    │       └── schemas/          # fragmentos de JSON Schema reutilizables
    ├── reloj/                 # App Flutter para Wear OS
    ├── telefono/              # App Kotlin del teléfono de producción
    └── frontend/              # Angular 21 (PWA)
        └── src/app/
            ├── core/             # guards, interceptor, services, models
            ├── features/         # auth, categorias, insumos, productos, punto-venta
            └── shared/           # shell (layout), toast
```

## Limitaciones y pendientes

- Recuperación de contraseña por SMS: el navegador verifica el código con
  Firebase Phone Auth y el backend comprueba ese token
  (`POST /users/reset-password-phone`, ver `firebase-phone.ts`). El proyecto
  de Firebase está en el plan Spark, que no envía SMS reales; se prueba con
  el número de prueba configurado en la consola (Authentication → Método de
  acceso → Teléfono). Para SMS reales hace falta el plan Blaze.
- La recuperación por correo (`/users/recover-password`) se conserva en la
  API, pero no hay proveedor de email configurado y la web ya no la usa.
- En desarrollo local la API se usa por HTTP; en la nube (Render y Firebase
  Hosting) todo el tráfico va por HTTPS.
- Las apps del reloj y del teléfono se probaron como compilaciones de
  depuración; falta una versión release firmada.
- `google-services.json` del teléfono no se sube al repositorio: se descarga
  de la consola de Firebase del proyecto.
- Riesgos residuales aceptados: H-14 (sesión de Firebase Auth en el
  almacenamiento privado del teléfono) y las vulnerabilidades de la imagen
  oficial de PostgreSQL que aún no tienen corrección (H-15).
