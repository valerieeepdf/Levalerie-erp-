# R2 — Modelado y priorización de amenazas (STRIDE)

## Diagrama de Flujo de Datos (DFD)

```mermaid
flowchart LR
    subgraph TB1["Trust Boundary 1: Internet ↔ Servidor"]
        direction LR
        U[("Usuario\n(navegador)")]
    end

    subgraph SRV["Servidor Levalerie"]
        direction TB
        FE["Proceso: Frontend Angular\n(SPA servida por ng serve / build estático)"]
        subgraph TB2["Trust Boundary 2: Cliente ↔ API"]
            API["Proceso: Backend Fastify\n(auth, RBAC, validación)"]
        end
        subgraph TB3["Trust Boundary 3: App ↔ Almacenamiento"]
            direction TB
            DB[("PostgreSQL\nusers, categories, insumos,\nproducts, sales, audit_log")]
            FS[("Filesystem\nuploads/products/*")]
        end
    end

    U -- "1. HTTP(S) — credenciales,\nCRUD, checkout" --> API
    API -- "2. JSON + Set-Cookie\n(refresh httpOnly)" --> U
    U -- "carga SPA" --> FE
    FE -- "3. fetch/XHR con\nBearer JWT" --> API
    API -- "4. queries parametrizadas\n(Prisma)" --> DB
    DB -- "5. resultados" --> API
    API -- "6. guarda/lee imagen" --> FS
    FS -- "7. sirve /uploads/products/*\n(sin autenticación)" --> U
```

**Componentes:** Usuario (entidad externa) · Frontend Angular (proceso) ·
Backend Fastify (proceso) · PostgreSQL (almacén) · Filesystem de uploads
(almacén).

**Trust Boundaries marcados:**

- **TB1 — Internet ↔ Servidor:** el navegador del usuario es una zona no
  confiable; todo lo que llega de ahí (body, headers, cookies, query params)
  se trata como entrada hostil.
- **TB2 — Cliente ↔ API:** dentro del servidor, entre la capa HTTP pública
  (Fastify) y la lógica de negocio; aquí se decide autenticación (JWT) y
  autorización (RBAC) antes de tocar datos.
- **TB3 — Aplicación ↔ Almacenamiento:** entre el proceso Fastify y sus dos
  almacenes (Postgres y filesystem de imágenes). Cruzar esta frontera con
  datos no validados es lo que habilita inyección o path traversal.

## Amenazas (una por categoría STRIDE)

| ID | Categoría | Componente | Ataque | Consecuencia | Mitigación |
| --- | --- | --- | --- | --- | --- |
| T-01 | Spoofing | `POST /users/login` (TB1) | Fuerza bruta / credential stuffing contra el login para suplantar a un usuario legítimo. | Acceso no autorizado a la cuenta y a todas las acciones permitidas por su rol. | **Implementada:** hash bcrypt (nunca contraseña en texto plano), rate limiting estricto (5 intentos/min) y bloqueo temporal de cuenta tras 5 fallos consecutivos (SEC2, SEC5, SEC7). |
| T-02 | Tampering | `POST /sales` (TB2) | El cliente modifica el JSON del carrito enviando un `unitPrice` distinto al real para pagar menos por un producto. | Pérdida económica directa; integridad del monto de la venta comprometida. | **Implementada:** el servidor ignora cualquier precio recibido del cliente y recalcula el total desde la base de datos dentro de una transacción (`sales.routes.ts`) — verificado con prueba manual (ver README, sección de pruebas del MVP). |
| T-03 | Repudiation | Tabla `AuditLog` (TB3) | Un usuario autenticado realiza una acción sensible (venta, cambio de stock, edición de producto) y luego niega haberla hecho; si el log fuera alterable, no hay forma de comprobarlo. | Imposibilidad de investigar incidentes o disputas ("no fui yo quien hizo esa venta/cambio"). | **Parcial:** se registra `userId` + acción + `entityId` + timestamp por evento crítico (SEC21). **Gap:** no hay protección de integridad sobre el propio log (alguien con acceso directo a la BD podría editarlo sin dejar rastro). |
| T-04 | Information Disclosure | `POST /uploads/product-image` y carpeta pública `/uploads/products/*` (TB3) | El endpoint valida el tipo de archivo usando el **`mimetype` que el propio cliente declara** en el request, no el contenido real (magic bytes). Un atacante autenticado como ADMIN podría subir un archivo cuyo contenido no coincide con la extensión resultante. | Contenido inesperado servido públicamente desde el dominio de la aplicación (abuso de hosting); vector adicional si en el futuro se sirve con un `Content-Type` mal inferido. | **Gap real, sin mitigar todavía** — candidato a remediación en R5. |
| T-05 | Denial of Service | API completa (TB1↔TB2) | Un actor sin autenticar satura endpoints de listado/búsqueda (insumos, productos) que no tienen throttling específico más allá del límite global. | El servicio deja de responder para usuarios legítimos (p.ej. la caja no puede cobrar durante el ataque). | **Parcial:** rate limiting global de 100 req/min por IP (SEC6). **Gap:** sin límite diferenciado más estricto en endpoints de búsqueda con autocompletado (SEC9 del documento de requerimientos, no implementado aún). |
| T-06 | Elevation of Privilege | Endpoints restringidos por rol, p.ej. `POST /categories` (solo ADMIN) (TB2) | Un usuario con rol CAJERO, autenticado pero de bajo privilegio, invoca directamente el endpoint (con `curl`/Postman) sin pasar por la UI, ya que el guard de Angular es solo una capa de UX. | Un cajero podría crear/editar/desactivar categorías o productos, fuera de su nivel de privilegio autorizado. | **Implementada y verificada:** decorator `app.authorize([...roles])` validado en el backend en cada ruta protegida (SEC10, SEC12) — probado en vivo: token de CAJERO contra `POST /categories` devuelve `403 FORBIDDEN`. |

## Priorización: las 2 amenazas más críticas

1. **T-06 (Elevation of Privilege) — crítica por impacto potencial.**
   Si el control de RBAC en backend fallara o se desactivara por error, el
   impacto sería el máximo posible: cualquier usuario autenticado con
   cualquier rol podría ejecutar operaciones administrativas completas
   (crear/editar/desactivar catálogo). Es la amenaza con el "blast radius"
   más grande de las seis, por eso se prioriza primero aunque ya esté
   mitigada — justifica que se le dedique una de las pruebas de regresión
   más estrictas del proyecto (ver `evidencias/pruebas/`).

2. **T-04 (Information Disclosure vía upload) — crítica por ser un gap
   real y activo hoy.** A diferencia de T-03 y T-05 (gaps de "defensa en
   profundidad" adicional sobre una mitigación ya existente), T-04 no tiene
   ninguna mitigación implementada todavía y es directamente explotable por
   cualquier cuenta ADMIN legítima o comprometida. Se prioriza como
   candidato principal de remediación en R5.

*(T-03 y T-05 quedan documentados como mejoras de defensa en profundidad
recomendadas para una siguiente iteración; ver `reporte/` sección de
conclusiones y limitaciones.)*
