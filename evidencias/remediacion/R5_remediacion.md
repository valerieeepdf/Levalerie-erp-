# R5 — Corrección y verificación de 2 vulnerabilidades reales

Ambos hallazgos provienen de la matriz integrada (`evidencias/R3_matriz_integrada.md`,
H-01 y H-02), identificados respectivamente en R2 (modelado STRIDE, amenaza
T-04) y R3 (DAST con OWASP ZAP).

---

## Hallazgo 1 (el más importante): H-01 — Validación de archivo basada en MIME declarado por el cliente

- **Herramienta que lo originó:** modelado manual STRIDE (T-04, Information
  Disclosure), confirmado y demostrado con una prueba manual de explotación
  (no detectado por Semgrep ni SonarQube — ver R3.1, análisis del falso
  negativo).
- **Ubicación exacta:** `proyecto/backend/src/modules/uploads/uploads.routes.ts`,
  línea 34 en la versión original (`if (!ALLOWED_MIME_TYPES.has(file.mimetype))`).
- **CWE:** CWE-434 (Unrestricted Upload of File with Dangerous Type).

### Causa raíz

El endpoint `POST /uploads/product-image` decidía si un archivo era una
imagen válida consultando `file.mimetype`, un campo que **el propio
cliente** establece en la cabecera `Content-Type` de la parte multipart del
request. Ese valor no tiene ninguna relación forzada con el contenido real
de los bytes subidos — es simplemente un string que el servidor confiaba
sin verificar.

### Severidad — CVSS v3.1

**Vector:** `AV:N/AC:L/PR:H/UI:N/S:U/C:L/I:L/A:N` → **Base Score: 3.8 (Low)**

Justificación de cada métrica:

- `AV:N` — explotable de forma remota (HTTP).
- `AC:L` — trivial: basta con declarar un `Content-Type` distinto al real.
- `PR:H` — el endpoint requiere rol ADMIN autenticado (mitigante fuerte:
  reduce mucho la explotabilidad real).
- `UI:N` — no requiere interacción de otro usuario para ejecutarse.
- `S:U` — el componente vulnerable y el impactado son el mismo.
- `C:L` — fuga de información limitada (no expone datos de otros usuarios).
- `I:L` — compromete la integridad del contenido servido desde el dominio
  de la aplicación (hosting de contenido no controlado).
- `A:N` — no afecta disponibilidad.

La puntuación es baja precisamente porque requiere una cuenta ADMIN ya
comprometida o maliciosa — pero **no debería depender de la confianza en el
administrador para estar mitigada**: es una capa de validación que debe
existir independientemente de quién la invoque (defensa en profundidad).

### Mecanismo de explotación / cadena de ataque

1. Un usuario con rol ADMIN (legítimo pero descuidado, o una cuenta ADMIN
   comprometida por otro vector) accede a `POST /uploads/product-image`.
2. Construye un request multipart cuyo contenido real es un archivo HTML
   con un `<script>` embebido, pero declara `Content-Type: image/png` en la
   parte del archivo.
3. El backend solo revisa ese header declarado, lo acepta, y lo guarda en
   disco con extensión `.png` y un nombre aleatorio.
4. El archivo queda servido públicamente (sin autenticación) en
   `/uploads/products/<uuid>.png`, con `Content-Type: image/png` en la
   respuesta — es decir, el servidor **también** miente sobre el tipo real
   al servirlo, ahora basándose en la extensión que él mismo asignó a
   partir del mimetype falso.
5. `X-Content-Type-Options: nosniff` (ya presente por hardening, R4) evita
   que la mayoría de navegadores intenten reinterpretar el contenido como
   HTML al visitarlo directamente — es una mitigación existente, pero no
   corrige el problema de origen: el servidor sigue alojando y sirviendo
   contenido arbitrario no controlado bajo su propio dominio de confianza
   (abuso de hosting, phishing, degradación de la reputación del sitio, y
   vector residual si algún día se accede al archivo por una vía distinta
   al `<img>` directo, p.ej. un iframe o una descarga forzada).

Evidencia de explotación real capturada en `H-01-antes.txt`.

### Corrección implementada

`proyecto/backend/src/utils/file-signature.ts` (nuevo) — detecta el tipo
real de archivo leyendo su firma binaria ("magic bytes": cabecera PNG,
cabecera JPEG, contenedor RIFF/WEBP), **ignorando por completo** el
`mimetype` declarado por el cliente. `uploads.routes.ts` se modificó para
usar `detectImageType(buffer)` tanto para validar como para decidir la
extensión del archivo guardado.

- **Antes:** `evidencias/remediacion/H-01-antes.txt`
- **Después:** `evidencias/remediacion/H-01-despues.txt`
- **Commit:** ver `evidencias/remediacion/commits.txt` (hash registrado tras el commit de esta corrección).

### Reescaneo

- Semgrep re-ejecutado tras el fix: `evidencias/remediacion/semgrep-rescan.txt` — 0 hallazgos (sin regresión).
- `npm audit` re-ejecutado: `evidencias/remediacion/npm-audit-rescan.txt` — 0 vulnerabilidades (la corrección no agregó dependencias nuevas).

---

## Hallazgo 2: H-02 — Ausencia de `Cache-Control: no-store` en respuestas de la API

- **Herramienta que lo originó:** DAST, OWASP ZAP baseline, alerta
  `Storable and Cacheable Content` [10049].
- **Ubicación exacta:** global — ninguna respuesta de `proyecto/backend/src/app.ts`
  establecía cabeceras de control de caché antes de la corrección.
- **CWE:** CWE-524 (Information Exposure Through Caching).

### Causa raíz

El backend nunca configuró explícitamente cabeceras `Cache-Control` /
`Pragma`. `@fastify/helmet` no las establece por defecto (su rol es otro:
CSP, X-Frame-Options, etc. — ver R4). Sin esa cabecera, el comportamiento
por defecto de HTTP permite que intermediarios (proxies, CDNs, cachés
corporativas compartidas) almacenen y reutilicen la respuesta para
requests "similares" de otros usuarios.

### Severidad — CVSS v3.1

**Vector:** `AV:N/AC:H/PR:N/UI:N/S:U/C:L/I:N/A:N` → **Base Score: 3.7 (Low)**

- `AC:H` — no es explotable de forma directa por el atacante; requiere que
  exista una infraestructura de caché compartida en la red del cliente
  (condición del entorno, no controlada por el atacante).
- `PR:N` — el atacante (el usuario que eventualmente recibe la respuesta
  cacheada de otro) no necesita ningún privilegio especial.
- `C:L` — fuga de información limitada al contenido de una respuesta que
  no era la suya.

### Mecanismo de explotación

En una red con un proxy/caché compartido (común en oficinas, universidades,
redes corporativas), dos usuarios distintos autenticados con la app podrían,
en un escenario de mala configuración del proxy, recibir una respuesta
cacheada generada originalmente para otro usuario — especialmente
relevante a medida que se agreguen endpoints con datos específicos por
usuario (historial de compras, datos de perfil).

### Corrección implementada

Hook global `onSend` en `proyecto/backend/src/app.ts`: agrega
`Cache-Control: no-store, max-age=0` y `Pragma: no-cache` a toda respuesta,
**excepto** las imágenes servidas desde `/uploads/products/*` (contenido
público no sensible que sí debe cachearse por rendimiento — decisión de
diseño documentada en el propio código).

- **Antes:** `evidencias/dast/zap-workdir2/zap-baseline-report.json` (alerta 10049, "Storable and Cacheable Content").
- **Después:** `evidencias/remediacion/H-02-despues.txt` y `evidencias/pruebas/H-02-P1-P2-P3.txt`.
- **Commit:** ver `evidencias/remediacion/commits.txt`.

### Reescaneo

ZAP baseline re-ejecutado contra `/health`: `evidencias/remediacion/zap-rescan/zap-rescan-report.md`
y `evidencias/remediacion/zap-rescan/zap-rescan-report.json`. La alerta
`Storable and Cacheable Content` desaparece; en su lugar ZAP reporta
`Non-Storable Content` [10049] — la variante **informativa** del mismo
chequeo que confirma que el contenido efectivamente ya no es cacheable
(comportamiento esperado, no es un hallazgo).

---

## Resumen de pruebas (detalle completo en `evidencias/pruebas/`)

| Hallazgo | P1 (normal) | P2 (entrada inválida) | P3 (regresión) | Reversión |
| --- | --- | --- | --- | --- |
| H-01 | PNG real → 201, aceptado | HTML disfrazado de PNG → 400, rechazado | JPEG y WEBP reales → 201, siguen funcionando | ✅ Con código revertido el ataque vuelve a tener éxito (201); restaurado el fix, vuelve a fallar (400). |
| H-02 | `/categories` → `Cache-Control: no-store` | `/uploads/products/*` → `Cache-Control: public` (excepción correcta, no roto) | `/health`, `/insumos`, `/products`, `/suppliers` → todos con `no-store` | (única prueba de reversión formal se hizo sobre H-01, el hallazgo más importante, según lo requerido) |
