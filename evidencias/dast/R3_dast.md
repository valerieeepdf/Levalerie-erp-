# R3.2 — DAST (OWASP ZAP)

Herramienta: OWASP ZAP (imagen `ghcr.io/zaproxy/zaproxy:stable`), modo
`zap-baseline.py` (Automation Framework, passive scan).

Objetivo escaneado: `http://localhost:3000` (backend Fastify, corriendo en
local, entorno de desarrollo propio — cumple la regla de "solo tu propio
proyecto o un entorno local/autorizado").

Fecha: 2026-08-19.

Dos corridas (evidencia conservada en ambas):

1. `zap-baseline-console.log` — objetivo `/` (raíz). El spider reportó un
   warning porque `/` no existe (la API no tiene una ruta raíz, es normal en
   una API REST pura sin páginas HTML). 66 checks PASS, 1 WARN-NEW.
2. `zap-workdir2/` — objetivo `/health` (endpoint real, 200 OK). Mismo
   resultado: 66 checks PASS, 1 WARN-NEW, 0 FAIL. Reporte completo en
   `zap-workdir2/zap-baseline-report.html` y `.json`.

## Cabecera de seguridad revisada

ZAP confirmó **PASS** en `X-Content-Type-Options Header Missing [10021]`,
`Anti-clickjacking Header [10020]` (`X-Frame-Options`) y
`Content Security Policy (CSP) Header Not Set [10038]` — es decir, verificó
de forma independiente (desde afuera, sin leer el código) que las cabeceras
de `@fastify/helmet` configuradas en R4 realmente llegan en la respuesta
HTTP real, no solo que están declaradas en el código.

## Alerta seleccionada: Storable and Cacheable Content [10049]

- **Riesgo:** Informational/Medium — CWE-524 (Information Exposure Through
  Caching).
- **Instancias:** 4 URLs, incluyendo `/health` (200 OK).

**Ataque:** ninguna respuesta del backend incluye cabeceras
`Cache-Control: no-store` / `Pragma: no-cache`. Cualquier proxy o caché
compartida en la red (común en entornos corporativos/educativos) puede
almacenar la respuesta y servirla a **otro usuario** que haga una solicitud
similar. Hoy `/health` no es sensible, pero el mismo comportamiento por
defecto aplica a **todos** los endpoints del backend, incluyendo respuestas
que si contienen datos específicos del usuario autenticado (p.ej.
`GET /users/me`, listados filtrados por rol).

**Impacto:** un usuario podría recibir, desde una caché compartida,
una respuesta destinada a otro usuario — fuga de información entre
sesiones distintas si algún endpoint sensible queda detrás de un proxy con
caching habilitado.

**Tratamiento:** agregar `Cache-Control: no-store` de forma global a todas
las respuestas de la API (el backend no debe cachearse nunca, es una API
autenticada con datos dinámicos por usuario). Se implementa como una de las
2 correcciones de R5 — ver `evidencias/remediacion/`.

## Limitación reconocida (relevante para R1, 4.5)

El *baseline scan* de ZAP es un análisis **pasivo**: solo evalúa las
respuestas de las URLs que efectivamente visita. Al ser una API REST sin
HTML navegable, el spider no pudo descubrir automáticamente el resto de
endpoints (`/categories`, `/insumos`, `/products`, `/sales`, etc.) — un
resultado "limpio" en estas rutas no visitadas no significa que estén
libres de hallazgos, significa que **nunca fueron probadas**. Un DAST más
completo requeriría alimentar a ZAP con la lista de rutas (vía un spec
OpenAPI o un script de autenticación + navegación activa), fuera del
alcance de esta remedial.
