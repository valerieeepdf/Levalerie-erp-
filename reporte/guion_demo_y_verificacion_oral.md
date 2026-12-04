# Guion — Demostración (5 min) y preparación para verificación oral

## Demostración por Google Meet (5 minutos)

| Tiempo | Qué mostrar | Cómo |
| --- | --- | --- |
| 0:00–0:45 | Proyecto, arquitectura y objetivo | Abrir `README.md`. Decir: "Levalerie, ERP de panadería, Angular + Fastify + Prisma + Postgres. El objetivo de esta rama es la auditoría de seguridad completa sobre este proyecto real." Mostrar la estructura de carpetas (`evidencias/`, `reporte/`, `proyecto/`). |
| 0:45–1:30 | DFD y amenaza priorizada | Abrir `evidencias/stride/R2_stride.md`. Mostrar el DFD y las 3 Trust Boundaries. Señalar la tabla de 6 amenazas y explicar por qué T-06 y T-04 son las priorizadas (impacto potencial vs. gap real activo). |
| 1:30–2:30 | SAST, DAST y SCA; hallazgos | Mostrar `evidencias/R3_matriz_integrada.md` (los 7 hallazgos). Abrir `evidencias/sast/semgrep-output.txt` (0 hallazgos, 693 reglas) y `evidencias/dast/zap-workdir2/zap-baseline-report.json` o el log (1 WARN real: Cache-Control). Mencionar brevemente el hallazgo de SCA histórico (`@fastify/jwt` crítico, corregido antes de escribir código). |
| 2:30–4:15 | Una remediación: código/configuración, commit y prueba | Elegir **H-01** (la más importante). Mostrar: (1) `evidencias/remediacion/H-01-antes.txt` (ataque exitoso), (2) el código nuevo `proyecto/backend/src/utils/file-signature.ts`, (3) `evidencias/remediacion/H-01-despues.txt` (ataque rechazado), (4) `git show 99a34f5` para el commit, (5) `evidencias/pruebas/H-01-reversion.txt` — la prueba de reversión (con el fix revertido el ataque vuelve a funcionar). |
| 4:15–5:00 | Reescaneo y resultado final | Mostrar `evidencias/remediacion/zap-rescan/zap-rescan-report.md` (la alerta 10049 pasó de «Storable and Cacheable Content» a «Non-Storable Content») y `evidencias/remediacion/semgrep-rescan.txt` / `npm-audit-rescan.txt` (sin regresión). Cerrar con la conclusión de `reporte/E2_Remedial_Seguridad.md` (última sección): las herramientas automatizadas no encontraron la vulnerabilidad más seria del proyecto — el modelado de amenazas sí.

**Antes de la llamada:** tener corriendo `docker compose up -d` (Postgres),
el backend (`npm run dev` en `proyecto/backend`) y, si se quiere mostrar la
UI, el frontend (`npm start` en `proyecto/frontend`). Tener ya abiertas en
pestañas: este documento, `R2_stride.md`, `R3_matriz_integrada.md`,
`R5_remediacion.md`, y una terminal en la raíz del repo para correr
`git show` y los `curl` de evidencia en vivo si el profesor pide repetirlos.

---

## Preparación para verificación oral individual (5–10 min)

El profesor elegirá 2-3 hallazgos o decisiones técnicas. Repaso rápido de
los puntos que con más probabilidad se preguntan, con la respuesta
resumida (ver los documentos fuente para el detalle completo):

### "¿Dónde está implementado el control [de H-01]?"
`proyecto/backend/src/utils/file-signature.ts` (detección) +
`proyecto/backend/src/modules/uploads/uploads.routes.ts` (uso). El control
lee los primeros bytes del archivo subido y los compara contra las firmas
binarias conocidas de PNG/JPEG/WEBP — nunca confía en el header
`Content-Type` que manda el cliente.

### "¿Qué ocurría antes de corregirlo?"
El endpoint solo miraba `file.mimetype` (controlado por el atacante). Se
podía subir cualquier archivo (p.ej. HTML con `<script>`) declarando
`Content-Type: image/png`, y el servidor lo guardaba y servía como si
fuera una imagen real, bajo su propio dominio. Evidencia:
`evidencias/remediacion/H-01-antes.txt`.

### "¿Por qué la herramienta detectó el problema?" (aplica igual a "por qué NO lo detectó")
Ninguna herramienta automatizada lo detectó — Semgrep (693 reglas) y
SonarQube (0 hotspots) dieron limpio. Se encontró **modelando la amenaza
manualmente** (STRIDE, categoría Information Disclosure, T-04): al
preguntar "¿cómo podría alguien engañar a este endpoint?", la respuesta
(mentir sobre el Content-Type) era evidente al leer la lógica, aunque
ningún patrón de código la delataba automáticamente.

### "¿Qué pasaría si eliminamos este control?"
Volvería exactamente el comportamiento demostrado en la prueba de
reversión (`evidencias/pruebas/H-01-reversion.txt`): cualquier ADMIN
podría subir contenido arbitrario disfrazado de imagen, servido
públicamente sin autenticación desde `/uploads/products/*`.

### "¿Cómo sabes que la prueba valida la corrección?"
Tres formas: (1) P2 repite el ataque original y ahora recibe 400 en vez de
201; (2) la prueba de reversión demuestra que, si se deshace el fix a
propósito, el ataque **vuelve a funcionar** — probando que la protección
observada depende genuinamente de ese código, no de una coincidencia; (3)
P1 y P3 confirman que subir imágenes reales (PNG/JPEG/WEBP) sigue
funcionando — la corrección no rompió el uso legítimo.

### "¿Qué diferencia existe entre este hallazgo SAST y uno DAST?"
H-01 no vino de SAST ni de DAST — vino de modelado de amenazas manual
(STRIDE) confirmado con una prueba de explotación manual. El hallazgo que
**sí** vino de DAST es H-02 (ZAP detectó, desde afuera, que las respuestas
no llevaban `Cache-Control`, sin necesidad de leer una sola línea de
código — solo observando las cabeceras HTTP reales). La diferencia
práctica: SAST/modelado razonan sobre el código y su diseño; DAST observa
el comportamiento externo del sistema corriendo, sin verlo por dentro.

### Otros puntos que vale la pena poder explicar de memoria
- Por qué el CVSS de ambos hallazgos es "Low" pese a ser reales: H-01
  requiere una cuenta ADMIN (PR:H), H-02 depende de que exista un proxy de
  caché compartido en la red (AC:H) — ambos son mitigantes reales, no una
  forma de minimizar el hallazgo.
- Por qué `/uploads/products/*` quedó **excluido** de la corrección de
  Cache-Control (H-02): esas imágenes son públicas y no sensibles, sí se
  benefician de caching normal — decisión de diseño explícita, no un
  descuido.
- Por qué se corrigieron también 16 "code smells" de SonarQube que no son
  vulnerabilidades: dos de ellos (`env.ts`, `auth.service.ts`) tocaban
  código de seguridad crítica; se corrigieron para reducir el riesgo de
  una regresión futura, no porque SonarQube lo exigiera como bloqueante.
