# Levalerie — ERP + Evaluación 2 Remedial de Seguridad

Rama `evaluacion-2-remedial` — Auditoría de seguridad sobre el proyecto real
Levalerie (ERP de panadería), conforme a `docs/SEGG_Evaluacion_2_Remedial.pdf`.

## Nombre y objetivo del proyecto

**Levalerie ERP**: plataforma de gestión integral para una panadería
(catálogo de productos e insumos, categorías, punto de venta). Objetivo de
esta rama: demostrar el ciclo completo de auditoría de seguridad —
comprender → modelar → analizar → identificar → corregir → probar →
documentar → explicar — sobre este proyecto real.

Basado en `docs/Levalerie_Requerimientos_ERP.pdf`.

## Tecnologías y versiones relevantes

| Capa          | Tecnología                                          |
| ------------- | ---------------------------------------------------- |
| Frontend      | Angular 21 (standalone components, signals), SCSS    |
| Backend       | Fastify 5 + TypeScript, Prisma ORM 6.12               |
| Base de datos | PostgreSQL 16 (Docker)                                |
| Auth          | JWT (access + refresh), bcrypt, RBAC                  |
| SAST          | Semgrep, SonarQube (ver `evidencias/sast/`)           |
| DAST          | OWASP ZAP baseline (ver `evidencias/dast/`)           |
| SCA           | npm audit (ver `evidencias/sca/`)                     |

## Alcance funcional actual (MVP)

- **Login** — email/password, JWT, bloqueo por intentos fallidos, recuperación de contraseña.
- **Categorías** — CRUD (solo ADMIN).
- **Insumos** — CRUD con stock, costo y proveedor asociado (ADMIN/INVENTARIO).
- **Productos** — CRUD con imagen, categoría y stock (solo ADMIN).
- **Punto de Venta** — carrito, cobro, ticket (ADMIN/CAJERO). El precio y el
  stock siempre se recalculan en el servidor, nunca se confía en lo enviado
  por el cliente.

Pendiente para fases siguientes: Proveedores (CRUD completo — hoy solo hay
listado), Recetas, Compras, Historial de Ventas.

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
npm run prisma:migrate   # crea las tablas
npm run prisma:seed      # usuarios y datos de prueba
npm run dev               # http://localhost:3000
```

> En Windows, `tsx watch` puede no cerrar limpiamente el proceso anterior al
> recargar por cambios de archivo, dejando dos procesos compitiendo por el
> puerto. Si el servidor deja de reflejar tus cambios, verifica con
> `netstat -ano | findstr :3000` y mata el proceso viejo, o corre
> `npx tsx src/server.ts` (sin watch) y reinicia manualmente.

Usuarios de prueba (creados por el seed):

| Rol        | Email                      | Password         |
| ---------- | --------------------------- | ---------------- |
| ADMIN      | admin@levalerie.test        | Admin123!         |
| INVENTARIO | inventario@levalerie.test   | Inventario123!    |
| CAJERO     | cajero@levalerie.test       | Cajero123!        |

### 3. Frontend

```bash
cd proyecto/frontend
npm install
npm start   # http://localhost:4200
```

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

- `DATABASE_URL` — cadena de conexión a Postgres.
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
| Reporte E2 integrado | `reporte/E2_Remedial_Seguridad.pdf` |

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
Commit: `f66eeed79f4b99c9609502ec065bdf85c46d22ce`.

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
    └── frontend/              # Angular 21
        └── src/app/
            ├── core/             # guards, interceptor, services, models
            ├── features/         # auth, categorias, insumos, productos, punto-venta
            └── shared/           # shell (layout), toast
```

## Limitaciones y pendientes

- Proveedores, Recetas, Compras e Historial de Ventas: pendientes (backend
  de Ventas ya persiste los datos necesarios para Historial).
- El envío real de correos de recuperación de contraseña no está
  implementado; en desarrollo, el token se devuelve en la respuesta del
  endpoint para poder probar el flujo sin proveedor de email configurado
  (nunca ocurre así en producción — ver `auth.routes.ts`).
- No hay pruebas automatizadas (unitarias/e2e) más allá de las pruebas
  manuales de remediación en `evidencias/pruebas/`.
- HTTPS/TLS no está configurado (asumido detrás de un proxy en producción).
