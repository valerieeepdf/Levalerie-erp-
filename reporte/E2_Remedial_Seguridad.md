# Evaluación 2 Remedial — Seguridad en el Desarrollo de Aplicaciones

**Proyecto auditado:** Levalerie ERP (backend Fastify + Prisma, frontend Angular, PostgreSQL)
**Rama:** `evaluacion-2-remedial`
**Fecha:** 19 de agosto de 2026 (versión 1.0) · 4 de diciembre de 2026 (versión 2.0)
**Versión:** 2.0 — se agrega la ampliación a reloj, teléfono y base de datos y se corrige el hash del commit de R5.

---

## Resumen y alcance de la auditoría

Esta auditoría cubre el ciclo completo exigido por la remedial —
comprender → modelar → analizar → identificar → corregir → probar →
documentar → explicar — aplicado sobre **Levalerie**, un ERP real para
panadería (login, categorías, insumos, productos y punto de venta,
construido con Angular 21 + Fastify 5 + Prisma + PostgreSQL). En la versión 2.0
la auditoría se amplió al reloj (Wear OS), al teléfono de producción (Android)
y a la base de datos (sección «Ampliación»).

Se modeló el sistema con STRIDE (6 amenazas, 2 priorizadas), se ejecutaron
herramientas reales de SAST (Semgrep, SonarQube), DAST (OWASP ZAP) y SCA
(`npm audit`) contra el código y la aplicación corriendo, se verificó el
hardening ya implementado, y se corrigieron y verificaron formalmente 2
vulnerabilidades reales identificadas en ese proceso — una del modelado de
amenazas (STRIDE) y otra de la herramienta DAST — demostrando que ambas
fuentes (razonamiento manual y herramientas automatizadas) son necesarias
y complementarias.

---

# R1 — Explicar y contextualizar las técnicas de auditoría

## 4.1 SAST vs DAST vs IAST vs SCA

| Técnica | Qué analiza | Cuándo actúa | En este proyecto |
| --- | --- | --- | --- |
| **SAST** | Código fuente, sin ejecutarlo. | Build/commit time. | Semgrep + SonarQube sobre `proyecto/backend/src` y `proyecto/frontend/src`. |
| **DAST** | La app corriendo, desde afuera, como un atacante. | Con la app desplegada. | OWASP ZAP baseline contra `http://localhost:3000`. |
| **IAST** | Híbrido: agente instrumenta la app en runtime y correlaciona tráfico con código ejecutado. | En runtime, durante QA. | No usado (fuera de alcance); el flujo manual de DAST→revisar código lo aproxima. |
| **SCA** | Dependencias de terceros (CVEs conocidos). | Cualquier momento, idealmente en CI. | `npm audit` en backend y frontend. |

**Diferencia clave:** SAST/SCA analizan código sin ejecutar nada; DAST/IAST
requieren la app corriendo. SAST/SCA encuentran el problema *potencial*;
DAST confirma si es *explotable* de verdad.

## 4.2 STRIDE y su uso en este proyecto

STRIDE clasifica amenazas en 6 categorías (Spoofing, Tampering,
Repudiation, Information Disclosure, Denial of Service, Elevation of
Privilege), aplicadas sobre un DFD con Trust Boundaries marcados. Se usó
para modelar el flujo Angular → Fastify → PostgreSQL/Filesystem y priorizar
2 amenazas críticas — ver sección R2.

## 4.3 Shift Left / DevSecOps

Mover la seguridad lo más temprano posible en el ciclo de desarrollo, como
responsabilidad continua automatizada en el pipeline, no una fase final
aislada. En este proyecto: JSON Schema y RBAC en backend desde el diseño
inicial, `npm audit` corrido *antes* de escribir la primera ruta (detectó y
corrigió 2 vulnerabilidades reales de dependencias desde el arranque),
Semgrep/SonarQube pensados para correr en cada PR, DAST antes de
desplegar, logging/auditoría ya en producción.

## 4.4 Falso positivo y falso negativo

- **Falso positivo real observado:** SonarQube marcó `env.ts:4` con la
  regla `S1135` ("TODO pendiente") porque el comentario en español contiene
  la subcadena "**todo**" (de "...todo viene de configuración explícita") —
  la regla no distingue idioma.
- **Falso negativo real observado:** ni Semgrep ni SonarQube detectaron
  que `POST /uploads/product-image` confiaba en el `mimetype` declarado
  por el cliente sin validar el contenido real — requiere razonar sobre la
  lógica de negocio, no un patrón de código reconocible. Se encontró vía
  modelado STRIDE y se confirmó con una prueba manual de explotación (ver
  H-01 en R5).

## 4.5 Por qué un resultado limpio no significa ausencia de riesgo

Semgrep corrió 693 reglas de seguridad, SonarQube analizó 2 proyectos — 0
vulnerabilidades reportadas por ambos. Sin embargo, el hallazgo H-01 (real,
explotado y corregido en R5) existía en el mismo código analizado, y
**ninguna** herramienta lo detectó. Un scan limpio dice únicamente que
"con estas reglas, sobre este código, en este momento, no se encontró
nada" — no que el sistema esté libre de riesgo. Cobertura de reglas,
cobertura de rutas efectivamente probadas (ver limitación del DAST en R3)
y la existencia inevitable de falsos negativos son las tres razones
concretas por las que este proyecto necesitó, además de las herramientas,
modelado de amenazas y revisión manual.

## 4.6 Medidas técnicas y LFPDPPP

La LFPDPPP exige medidas administrativas, físicas y técnicas
proporcionales al riesgo. Medidas técnicas ya implementadas en Levalerie
que sostienen esa obligación: bcrypt (confidencialidad de contraseñas),
JWT de expiración corta + refresh en cookie `httpOnly` (SEC1), redacción
de campos sensibles en logs (SEC22, verificado en vivo en R4), validación
de esquema + queries parametrizadas (integridad, SEC13/SEC15), rate
limiting + auditoría de eventos críticos (disponibilidad y trazabilidad,
SEC6/SEC21), y mensajes genéricos en login/recuperación de contraseña que
evitan filtrar qué correos existen en el sistema (minimización).

---

# R2 — Modelado y priorización de amenazas (STRIDE)

## Diagrama de Flujo de Datos (DFD)

```
                    TB1: Internet <-> Servidor
        ┌───────────────────────────────────────────────┐
        │                                                 │
  ┌─────┴─────┐   (1) HTTP(S): credenciales,        ┌────▼─────────────┐
  │  Usuario   │       CRUD, checkout                │  Frontend Angular │
  │ (navegador)│──────────────────────────────────▶ │  (SPA)            │
  └─────┬─────┘   (2) JSON + Set-Cookie (refresh)     └────┬─────────────┘
        │◀──────────────────────────────────────────────────┘
        │                                              (3) fetch/XHR + Bearer JWT
        │                         ┌──────────────────────────▼─────────────┐
        │        TB2: Cliente<->API│  Backend Fastify                       │
        │                         │  (auth, RBAC, validación JSON Schema)   │
        │                         └───┬───────────────────────┬────────────┘
        │                             │ (4) queries             │ (6) guarda/lee
        │             TB3: App<->Almacenamiento  parametrizadas │     imagen
        │                             │ (Prisma)                 │
        │                       ┌─────▼──────┐            ┌─────▼──────┐
        │                       │ PostgreSQL │            │ Filesystem │
        │                       │ users,     │            │ uploads/   │
        │                       │ categories,│            │ products/* │
        │                       │ insumos,   │            └─────┬──────┘
        │                       │ products,  │                  │
        │                       │ sales,     │  (7) sirve /uploads/products/*
        │                       │ audit_log  │      sin autenticación
        │                       └────────────┘                  │
        └──────────────────────────────────────────────────────┘
```

**Componentes:** Usuario (entidad externa) · Frontend Angular (proceso) ·
Backend Fastify (proceso) · PostgreSQL (almacén) · Filesystem de uploads
(almacén).

**Trust Boundaries:** TB1 (Internet↔Servidor, todo lo que llega del
navegador se trata como entrada hostil) · TB2 (Cliente↔API, decisión de
autenticación/autorización) · TB3 (App↔Almacenamiento, cruzar con datos no
validados habilita inyección o path traversal).

## Amenazas (una por categoría STRIDE)

| ID | Categoría | Componente | Ataque | Consecuencia | Mitigación |
| --- | --- | --- | --- | --- | --- |
| T-01 | Spoofing | `POST /users/login` (TB1) | Fuerza bruta / credential stuffing. | Acceso no autorizado con el rol de la víctima. | **Implementada:** bcrypt + rate limiting (5/min) + bloqueo tras 5 fallos (SEC2, SEC5, SEC7). |
| T-02 | Tampering | `POST /sales` (TB2) | Cliente envía `unitPrice` manipulado en el carrito. | Pérdida económica; integridad del monto comprometida. | **Implementada:** servidor recalcula el total desde BD, ignora el precio del cliente. Verificado en pruebas. |
| T-03 | Repudiation | Tabla `AuditLog` (TB3) | Usuario niega una acción sensible; si el log fuera alterable, no hay forma de comprobarlo. | Imposibilidad de investigar incidentes/disputas. | **Parcial:** se registra userId+acción+timestamp (SEC21). Gap: sin protección de integridad del log mismo. |
| T-04 | Information Disclosure | `POST /uploads/product-image` (TB3) | Validación de tipo basada en `mimetype` declarado por el cliente. | Contenido inesperado servido desde el dominio de la app. | **Corregida en R5 (H-01).** |
| T-05 | Denial of Service | API completa (TB1↔TB2) | Saturar endpoints de búsqueda sin throttling diferenciado. | Servicio no disponible para usuarios legítimos. | **Parcial:** rate limiting global 100 req/min (SEC6). Gap: sin límite diferenciado en búsquedas. |
| T-06 | Elevation of Privilege | Endpoints por rol, p.ej. `POST /categories` (TB2) | CAJERO invoca directamente un endpoint de ADMIN vía API, sin pasar por la UI. | Acciones administrativas fuera del privilegio autorizado. | **Implementada y verificada:** `app.authorize([...roles])` en backend (SEC10/SEC12) — probado: CAJERO → 403. |

## Priorización

1. **T-06, crítica por impacto potencial:** si el RBAC del backend
   fallara, el "blast radius" sería el máximo posible (cualquier rol,
   control administrativo total). Se prioriza pese a estar mitigada por
   ser la de mayor consecuencia si la mitigación fallara.
2. **T-04, crítica por ser un gap real y activo:** a diferencia de T-03/T-05
   (mejoras de defensa en profundidad sobre una mitigación ya existente),
   T-04 no tenía ninguna mitigación — explotable de inmediato por
   cualquier cuenta ADMIN. Se seleccionó como H-01 para remediación en R5.

---

# R3 — Ejecución de SAST, DAST y SCA

## R3.1 SAST — Semgrep + SonarQube

**Semgrep** (v1.173.0, 693 reglas de seguridad, 103 aplicables a 44
archivos TS/HTML): **0 hallazgos**. Analizado en R1 §4.5: cubre patrones
OWASP conocidos que el proyecto evita por diseño (Prisma parametrizado,
sin `eval`/`innerHTML`), pero no detectó H-01 (defecto de lógica de
negocio, no un patrón de código).

**SonarQube** (Community 26.8, Docker, 2 proyectos analizados por
separado): **0 Security Hotspots** en ambos. 16 issues totales, todos
`CODE_SMELL` (12 backend + 4 frontend). Dos hallazgos relevantes
analizados en detalle (código de seguridad crítica, no vulnerabilidades en
sí):

- `env.ts:33` (regla S7776) — dentro del control que impide arrancar en
  producción con secretos JWT por defecto (SEC20); la lógica de seguridad
  es correcta, la observación es de rendimiento/estilo.
- `auth.service.ts` / `plugins/auth.ts` (regla S6582, 5 ocurrencias) —
  dentro del módulo de autenticación; sin falla actual de null-safety, pero
  el patrón menos conciso aumenta riesgo de regresión futura en código
  crítico.

Ambos corregidos por buena práctica (commit de R5).

## R3.2 DAST — OWASP ZAP

Baseline scan (`zap-baseline.py`) contra `http://localhost:3000` (entorno
local propio). 66 checks PASS (incluye confirmación independiente, desde
fuera, de que las cabeceras de Helmet realmente llegan: CSP, X-Frame-
Options, X-Content-Type-Options), 0 FAIL, **1 WARN real**: *Storable and
Cacheable Content* [10049] (CWE-524) — ninguna respuesta llevaba
`Cache-Control`, permitiendo que cachés compartidas almacenaran respuestas
potencialmente sensibles a otros usuarios. Seleccionado como H-02.

**Limitación reconocida:** el baseline scan es pasivo y solo evalúa URLs
visitadas; al ser una API REST sin HTML navegable, el spider no descubrió
automáticamente el resto de endpoints — un resultado limpio ahí
significa "nunca se probó", no "está libre de hallazgos" (refuerza R1 §4.5).

## R3.3 SCA — `npm audit`

**Estado final: 0 vulnerabilidades** en backend y frontend. Historial: se
detectaron y corrigieron proactivamente, *antes* de escribir la primera
ruta, 2 vulnerabilidades reales (`@fastify/jwt` crítica, `@fastify/static`
alta — path traversal, relevante porque sirve `/uploads/products/*`). Un
hallazgo alto restante (`deepmerge-ts`, transitivo del CLI de Prisma,
dev-only) se documenta como riesgo aceptado: la versión de Prisma fijada
en este proyecto (6.12.0, por razones de compatibilidad de esquema) ya
está fuera del rango vulnerable.

## Matriz integrada de hallazgos

| ID | Herramienta | Ubicación | Hallazgo | Severidad | Acción |
| --- | --- | --- | --- | --- | --- |
| H-01 | Manual/STRIDE (T-04) | `uploads.routes.ts` | Validación de archivo por mimetype declarado, no contenido real (CWE-434). | Alta (explotabilidad) | **Corregido en R5.** |
| H-02 | DAST (ZAP) | Global (todas las respuestas) | Sin `Cache-Control`, respuestas cacheables por proxies compartidos (CWE-524). | Media | **Corregido en R5.** |
| H-03 | SAST (SonarQube) | `env.ts:33` | Array.includes en vez de Set.has, dentro de control de seguridad SEC20. | Informativa | Corregido (mejora de código). |
| H-04 | SAST (SonarQube) | `auth.service.ts`, `plugins/auth.ts` | Comprobaciones manuales de null-safety en módulo de auth. | Informativa | Corregido (mejora de código). |
| H-05 | SAST (Semgrep) | backend + frontend | 0 hallazgos con 103 reglas de seguridad. | — | Resultado limpio, analizado. |
| H-06 | SCA (`npm audit`) | `package.json` (previo al desarrollo) | `@fastify/jwt` crítica + `@fastify/static` alta. | Crítica/Alta | Ya corregido durante scaffolding. |
| H-07 | SCA (`npm audit`) | backend + frontend (final) | 0 vulnerabilidades. | — | Riesgo aceptado documentado (`deepmerge-ts`, dev-only). |

---

# R4 — Configuración segura y hardening

- **Cabeceras:** CSP restrictiva (`default-src 'self'`, sin
  `unsafe-inline`), `X-Content-Type-Options: nosniff`, `X-Frame-Options`,
  `Referrer-Policy: no-referrer` — vía `@fastify/helmet`, confirmadas de
  forma independiente por ZAP (R3.2).
- **Secretos:** ningún `.env` trackeado por git; 0 coincidencias al buscar
  patrones `password=`/`secret=` con valor literal en `src/`; todos los
  secretos vienen de variables de entorno con validación de presencia al
  arrancar.
- **Logging:** redacción configurada (`password`, `token`, `authorization`,
  `cookie`, etc.) y **verificada en vivo**: se envió una contraseña de
  prueba identificable en un login fallido y se confirmó (0 coincidencias
  vía `grep`) que no aparece en ningún log del servidor.
- **Defaults seguros:** rol por defecto de un usuario nuevo es el menos
  privilegiado (`CAJERO`); entidades inactivas excluidas por defecto de
  los listados; CORS con origen explícito, nunca wildcard; errores 500
  genéricos en producción, sin stack trace.
- **Defensa en profundidad:** `POST /categories` protegido por 4 capas
  independientes (autenticación JWT, autorización por rol validada en
  backend — probado con CAJERO→403 —, validación JSON Schema, restricción
  `@unique` a nivel de base de datos), ninguna dependiente de que el
  frontend "se porte bien".

---

# R5 — Corrección y verificación de 2 vulnerabilidades reales

## H-01 (la más importante) — Validación de archivo por MIME declarado por el cliente

- **Ubicación:** `proyecto/backend/src/modules/uploads/uploads.routes.ts:34` (versión original).
- **CWE-434.** **CVSS 3.1:** `AV:N/AC:L/PR:H/UI:N/S:U/C:L/I:L/A:N` = **3.8 (Low)** — bajo principalmente porque requiere una cuenta ADMIN ya autenticada, pero no debería depender de esa confianza para estar mitigada.

**Causa raíz:** el endpoint confiaba en `file.mimetype`, un header HTTP que
el propio cliente controla, sin relación forzada con el contenido real de
los bytes subidos.

**Cadena de ataque:** (1) cuenta ADMIN construye un request multipart con
contenido HTML/`<script>` pero declara `Content-Type: image/png` → (2) el
backend acepta, guarda con extensión `.png` y nombre aleatorio → (3) el
archivo queda servido públicamente sin autenticación en
`/uploads/products/<uuid>.png`, con `Content-Type: image/png` en la
respuesta (el servidor también "miente" al servirlo) → (4)
`X-Content-Type-Options: nosniff` mitiga ejecución en la mayoría de
navegadores al acceso directo, pero no corrige el problema de origen:
contenido arbitrario alojado bajo el dominio de confianza de la app.

**Evidencia de explotación real** en `evidencias/remediacion/H-01-antes.txt`
(subida exitosa, 201 Created, archivo servido con el HTML/script intacto).

**Corrección:** `proyecto/backend/src/utils/file-signature.ts` (nuevo) —
detecta el tipo real por firma binaria (magic bytes PNG/JPEG/WEBP),
ignorando por completo el mimetype declarado. `uploads.routes.ts`
modificado para usar exclusivamente esa detección.

**Reescaneo:** Semgrep 0 hallazgos (sin regresión), `npm audit` 0
vulnerabilidades (sin dependencias nuevas).

## H-02 — Ausencia de `Cache-Control` en respuestas de la API

- **Ubicación:** global, `proyecto/backend/src/app.ts` (antes de la corrección, ninguna cabecera de caché).
- **CWE-524.** **CVSS 3.1:** `AV:N/AC:H/PR:N/UI:N/S:U/C:L/I:N/A:N` = **3.7 (Low)** — depende de que exista infraestructura de caché compartida en la red (condición del entorno).

**Causa raíz:** ni Fastify ni `@fastify/helmet` establecen
`Cache-Control` por defecto; sin esa cabecera, HTTP permite a
intermediarios (proxies, CDNs) almacenar y reutilizar la respuesta para
otros usuarios.

**Evidencia antes:** `evidencias/dast/zap-workdir2/` (alerta ZAP 10049,
"Storable and Cacheable Content", 4 instancias).

**Corrección:** hook global `onSend` en `app.ts` agrega
`Cache-Control: no-store, max-age=0` + `Pragma: no-cache` a toda
respuesta, excepto `/uploads/products/*` (imágenes públicas no sensibles,
se benefician de caching normal).

**Reescaneo:** ZAP re-ejecutado contra `/health` — la alerta desaparece;
en su lugar reporta `Non-Storable Content` (variante informativa que
confirma el comportamiento correcto, `evidencias/remediacion/zap-rescan/zap-rescan-report.md`).

## Pruebas (detalle en `evidencias/pruebas/`)

| Hallazgo | P1 (normal) | P2 (entrada inválida) | P3 (regresión) | Reversión |
| --- | --- | --- | --- | --- |
| H-01 | PNG real → 201 | HTML disfrazado de PNG → 400 | JPEG y WEBP reales → 201 | ✅ Con código revertido, el ataque vuelve a tener éxito (201); restaurado el fix, vuelve a fallar (400). |
| H-02 | `/categories` → `no-store` | `/uploads/products/*` → `public` (excepción correcta) | `/health`, `/insumos`, `/products`, `/suppliers` → todos `no-store` | (prueba de reversión formal se realizó sobre H-01, el hallazgo más importante) |

## Commits

`99a34f545d1e79c142d23cb6ea50727d102e0b48` — ver
`evidencias/remediacion/commits.txt` para el mensaje completo.

---

# Trazabilidad: hallazgo → corrección → prueba → evidencia

| Hallazgo | Corrección (archivo) | Commit | Prueba | Evidencia |
| --- | --- | --- | --- | --- |
| H-01 | `utils/file-signature.ts` (nuevo), `uploads.routes.ts` | `99a34f5` | P1/P2/P3 + reversión | `evidencias/remediacion/H-01-antes.txt`, `H-01-despues.txt`, `evidencias/pruebas/H-01-P1-P2-P3.txt`, `H-01-reversion.txt` |
| H-02 | `app.ts` (hook `onSend`) | `99a34f5` | P1/P2/P3 | `evidencias/dast/zap-workdir2/`, `evidencias/remediacion/H-02-despues.txt`, `evidencias/pruebas/H-02-P1-P2-P3.txt`, `evidencias/remediacion/zap-rescan/zap-rescan-report.md` |

---

# Ampliación (4 de diciembre de 2026): reloj, teléfono y base de datos

## Motivo y alcance

La versión 1.0 de este reporte auditó la ruta web: Angular → Fastify →
PostgreSQL. El proyecto también tiene dos clientes móviles, que consumen la
misma API y la misma base de datos:

- la app del **reloj** (Flutter, Wear OS), que avisa al panadero del stock
  crítico;
- la app del **teléfono de producción** (Kotlin y Jetpack Compose), que
  controla la producción y registra fallas en Cloud Firestore.

Se aplicó la misma metodología (STRIDE, SAST, DAST, SCA, hardening y
corrección) a los dos clientes y a la base de datos como componente propio.
Así ningún cliente queda sin revisar.

## Cobertura por cliente

| Técnica | Web (Angular + API) | Reloj | Teléfono | Base de datos |
| --- | --- | --- | --- | --- |
| STRIDE | T-01 a T-06 | T-07, T-08, T-13, T-14, T-17 | T-10, T-11, T-14, T-16, T-20 | T-09, T-12, T-15, T-18, T-19 |
| SAST | SonarQube + Semgrep | Semgrep + `flutter analyze` | Semgrep (1 falso positivo justificado, H-10) | Semgrep con reglas de inyección SQL y control negativo (H-16) |
| DAST | OWASP ZAP | OWASP MASTG, 5 pruebas | OWASP MASTG, 7 pruebas, incluida la intercepción con ZAP (H-14) | 6 ataques al servidor y por la API (H-16) |
| SCA | `npm audit` | OSV-Scanner: limpio | OSV-Scanner: 2 altas (H-08, H-09) | OSV-Scanner a la imagen de PostgreSQL (H-15) |
| Hardening | Cabeceras, secretos, logging, CORS, rate limit | Sin respaldo, registros sin datos, solo HTTPS, token cifrado | Sin respaldo, registros sin datos, solo HTTPS, token en memoria | Mínimo privilegio, 20 reglas CHECK, TLS obligatorio, respaldos probados |
| Corrección | H-01, H-02 | H-13 | H-08, H-09 | H-11, H-12, H-15 |

El DFD ampliado, con los límites de confianza TB4 a TB7, y las amenazas
T-07 a T-20 están en `evidencias/stride/R2_stride_dispositivos_bd.md`. La
matriz completa (H-01 a H-16) está en `evidencias/R3_matriz_integrada.md`.

## Justificación de las herramientas DAST

- **Reloj y teléfono.** OWASP ZAP no aplica como escáner: analiza páginas y
  formularios web, y las apps no los tienen. Lo que exponen por red es la
  misma API ya analizada con ZAP. Por eso se aplicaron las pruebas dinámicas
  de la guía **OWASP MASTG** sobre las apps en ejecución:
  - componentes exportados;
  - almacenamiento local;
  - respaldo;
  - registros (logcat);
  - conexiones de red;
  - intercepción (MITM);
  - sesión.

  En la prueba de intercepción, ZAP se usó como proxy entre el teléfono y el
  servidor.
- **Base de datos.** ZAP no habla el protocolo de PostgreSQL. Se atacó el
  servidor de Neon con la conexión de la aplicación (`levalerie_app`), para
  simular el robo de esa credencial, y a través de la API, que es la única
  puerta pública.

## Resultados principales

| ID | Cliente | Herramienta | Hallazgo | Severidad | Estado |
| --- | --- | --- | --- | --- | --- |
| H-08 | Teléfono | OSV-Scanner | `guava` 32.1.3 (GHSA-xxph-c9ww-hj94), dependencia transitiva de Firebase | Alta (8.2) | Corregido: `constraints` de Gradle → 33.7.2. El reescaneo sale limpio |
| H-09 | Teléfono | OSV-Scanner | `protobuf-javalite` 3.25.1 (GHSA-735f-pc8j-v9w8) | Alta (8.7) | Corregido: → 3.25.5. El reescaneo sale limpio |
| H-11 | Base de datos | STRIDE (T-09) | Sin reglas de integridad: proveedor duplicable (DEF-01), stock negativo con ventas simultáneas | Media | Corregido: migración `20261204120000_integridad` |
| H-12 | Base de datos | STRIDE (T-12, T-19) | La API usaba al dueño de la base y podía borrar la bitácora o crear tablas | Media | Corregido: usuario `levalerie_app` con mínimo privilegio |
| H-13 | Reloj | Revisión manual | Respaldo automático activo y registros con el contenido de los comandos | Baja | Corregido |
| H-14 | Teléfono | DAST móvil (DM-02) | El SDK de Firebase Auth guarda su sesión en el almacenamiento privado de la app | Baja | Aceptado y justificado |
| H-15 | Base de datos (local) | OSV-Scanner | Imagen `postgres:16-alpine` desactualizada: 127 vulnerabilidades (3 críticas) | Alta | Corregido: imagen actualizada. Quedan 87, ninguna crítica, todas en la imagen oficial |
| H-16 | Base de datos | Semgrep + DAST | Sin inyección SQL: 0 hallazgos (el control negativo sí detecta 3); 6 de 6 ataques rechazados | — | Resultado limpio verificado |

**DAST móvil:** 12 de 12 pruebas sin fallas, con 1 hallazgo bajo aceptado.

- En la prueba de intercepción, el teléfono rechazó el certificado de ZAP:
  ZAP registró `certificate_unknown` y la contraseña nunca le llegó.
- La primera ejecución dio 4 falsos positivos. El análisis mostró que dos
  venían de la propia prueba: `adbd` registraba el comando que escribe la
  contraseña, y la palabra «Bearer» aparecía dentro del código compilado. Las
  otras dos eran fallas del script. Están documentados en
  `evidencias/dast/dispositivos/R3_dast_dispositivos.md`.

**DAST de la base de datos:** 6 de 6.

- Se rechaza la conexión sin TLS.
- Las credenciales inválidas dan el mismo error exista o no el usuario.
- 14 intentos de escalamiento quedan bloqueados o sin efecto: borrar la
  bitácora, modificar ventas, `DROP`/`CREATE`, crear usuarios, tomar el rol
  del dueño, `COPY … TO PROGRAM` y otros.
- 5 escrituras inválidas son rechazadas por las reglas CHECK.
- Las inyecciones SQL por la API se tratan como texto. Se probaron dos
  veces: detrás de Cloudflare y sin firewall.

## Evidencias de la ampliación

| Área | Evidencia |
| --- | --- |
| STRIDE | `evidencias/stride/R2_stride_dispositivos_bd.md` |
| SAST | `evidencias/sast/dispositivos/`, `evidencias/sast/bd/` |
| DAST | `evidencias/dast/dispositivos/` (script `dast_dispositivos.py`, resultado y capturas), `evidencias/dast/bd/` (script `dast_bd.cjs` y resultado) |
| SCA | `evidencias/sca/dispositivos/`, `evidencias/sca/bd/` |
| Hardening | `evidencias/hardening/R4_hardening_bd.md`, `bd-prueba-restauracion.txt` |
| Pruebas | `evidencias/pruebas/bd-integracion-y-permisos.txt` (11 de 11 pruebas de integración, incluidas 5 de permisos) |

Con esta ampliación queda atendida la limitación T-03 de la versión 1.0
(integridad de la bitácora). El usuario de la aplicación solo puede insertar
en `AuditLog`: no puede modificarla ni borrarla (BD-03).

---

# Conclusiones, limitaciones y lección aprendida

**Conclusiones.** El proyecto llegó a esta auditoría con una base de
seguridad ya sólida (JWT correcto, RBAC en backend, validación de
esquemas, hardening de cabeceras) — reflejado en que SAST y SCA no
encontraron vulnerabilidades de código. Aun así, el proceso completo
(STRIDE + DAST) encontró 2 problemas reales y explotables que ninguna
herramienta automatizada detectó por sí sola, ambos corregidos y
verificados con evidencia reproducible.

**Limitaciones.** El DAST fue un baseline pasivo sin cobertura completa de
rutas (API REST sin spidering efectivo); T-03 (integridad del AuditLog) se atendió en la versión 2.0
(usuario de base de datos sin permiso de modificar la bitácora) y
T-05 (rate limiting diferenciado en búsquedas) queda documentada como
mejora de defensa en profundidad pendiente, no como vulnerabilidades
explotadas; no se ejecutó IAST ni pruebas de penetración manuales más
allá de las necesarias para demostrar H-01/H-02.

**Lección aprendida.** La lección más concreta de esta auditoría no vino
de una herramienta, sino de compararlas entre sí: Semgrep con 693 reglas y
SonarQube con análisis completo de dos proyectos coincidieron en 0
vulnerabilidades, mientras que la vulnerabilidad más seria del proyecto
(H-01) vivía exactamente en el código que ambas habían "aprobado". Confiar
en que "las herramientas no encontraron nada" como sinónimo de "está
seguro" habría dejado esa vulnerabilidad sin corregir indefinidamente — el
modelado de amenazas (pensar activamente "¿cómo rompería esto?") fue lo
que la sacó a la luz, no un scan.
