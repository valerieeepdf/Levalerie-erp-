# 6.4 — Matriz integrada de hallazgos (SAST + DAST + SCA)

H-01 a H-07: web y backend. H-08 a H-16 (4 dic 2026): reloj, teléfono y base de datos (ver `stride/R2_stride_dispositivos_bd.md`). Al final está la cobertura de cada técnica por cliente.

| ID | Herramienta | Ubicación | Hallazgo | Severidad | Evidencia | Acción |
| --- | --- | --- | --- | --- | --- | --- |
| H-01 | Manual / STRIDE (T-04) | `proyecto/backend/src/modules/uploads/uploads.routes.ts` | Validación de tipo de archivo basada únicamente en el `mimetype` declarado por el cliente, sin verificar contenido real (magic bytes). CWE-434. | **Alta** (ver CVSS en R5) | `evidencias/stride/R2_stride.md` | **Corregido en R5.** |
| H-02 | DAST (OWASP ZAP) | Global — todas las respuestas del backend | Ausencia de `Cache-Control: no-store` permite que respuestas potencialmente sensibles queden almacenables por cachés compartidas. CWE-524. | Media | `evidencias/dast/` (`zap-workdir2/zap-baseline-report.json`, alerta `10049`) | **Corregido en R5.** |
| H-03 | SAST (SonarQube) | `proyecto/backend/src/env.ts:33` | Comparación de valores por defecto inseguros usando `Array.includes()` en vez de `Set.has()` — código de estilo dentro de un control de seguridad (SEC20). | Informativa | `evidencias/sast/sonar-backend-issues.json` | Corregido (mejora de código, no vulnerabilidad). |
| H-04 | SAST (SonarQube) | `proyecto/backend/src/modules/auth/auth.service.ts` (x4), `plugins/auth.ts:51` | Comprobaciones manuales de null-safety en vez de optional chaining, dentro del módulo de autenticación. | Informativa | `evidencias/sast/sonar-backend-issues.json` | Corregido (mejora de código, no vulnerabilidad). |
| H-05 | SAST (Semgrep) | `proyecto/backend/src`, `proyecto/frontend/src` | 0 hallazgos con 103 reglas de seguridad (OWASP Top Ten, security-audit). | — | `evidencias/sast/semgrep-report.json` | Sin acción — resultado limpio, analizado en R3.1. |
| H-06 | SCA (`npm audit`) | `proyecto/backend/package.json` (previo al desarrollo) | `@fastify/jwt` con vulnerabilidad crítica y `@fastify/static` con path traversal alto, detectadas antes de escribir la primera ruta. | Crítica / Alta | `evidencias/sca/R3_sca.md` | **Ya corregido** (actualización de versión) durante el scaffolding inicial — documentado como parte del proceso SCA. |
| H-07 | SCA (`npm audit`) | `proyecto/backend`, `proyecto/frontend` (estado final) | 0 vulnerabilidades en ambos proyectos. | — | `evidencias/sca/backend-npm-audit.txt`, `frontend-npm-audit.txt` | Sin acción — riesgo aceptado documentado para `deepmerge-ts` (transitivo, dev-only, fuera de rango vulnerable en la versión fijada). |
| H-08 | SCA (OSV-Scanner) | `proyecto/telefono` (transitiva de Firebase) | `com.google.guava:guava` 32.1.3-android — GHSA-xxph-c9ww-hj94. | **Alta** (8.2) | `evidencias/sca/dispositivos/` | **Corregido (4 dic):** `constraints` → 33.7.2-android; re-escaneo sin hallazgos. |
| H-09 | SCA (OSV-Scanner) | `proyecto/telefono` (transitiva de Firestore/gRPC) | `com.google.protobuf:protobuf-javalite` 3.25.1 — GHSA-735f-pc8j-v9w8. | **Alta** (8.7) | `evidencias/sca/dispositivos/` | **Corregido (4 dic):** `constraints` → 3.25.5; re-escaneo sin hallazgos. |
| H-10 | SAST (Semgrep) | `proyecto/telefono/app/src/main/AndroidManifest.xml` | Actividad exportada (`exported_activity`). | Informativa | `evidencias/sast/dispositivos/` | Falso positivo: es la actividad LAUNCHER, que debe estar exportada. |
| H-11 | Manual / STRIDE (T-09) | Base de datos | Sin restricciones de integridad en la BD: nombre de proveedor duplicable (DEF-01), stock negativo posible con ventas simultáneas y precios en 0. | Media | `evidencias/hardening/R4_hardening_bd.md` | **Corregido (4 dic):** migración `20261204120000_integridad` (índice único + 20 CHECK), con pruebas. |
| H-12 | Manual / STRIDE (T-12, T-19) | Conexión backend → BD | La app usaba al dueño de la base: podía alterar la bitácora y ejecutar DDL. | Media | `evidencias/hardening/R4_hardening_bd.md` | **Corregido (4 dic):** usuario `levalerie_app` con mínimo privilegio, probado en local y en Neon (pendiente cambiar la variable en Render). |
| H-13 | Manual (Pr 11-12, V-06) | App del reloj | `allowBackup` por defecto y `Log.i` con el contenido de comandos y registros. | Baja | `evidencias/sast/dispositivos/R3_sast_dispositivos.md` | **Corregido (4 dic).** |
| H-14 | DAST móvil (OWASP MASTG, DM-02) | App del teléfono, `shared_prefs/com.google.firebase.auth.api.Store…xml` | El SDK de Firebase Auth guarda su sesión (JWT de Firestore) en el almacenamiento privado de la app. El token del backend no se guarda (solo en memoria). | Baja | `evidencias/dast/dispositivos/R3_dast_dispositivos.md` | Riesgo aceptado: almacenamiento privado, sin respaldo (DM-03), sin `run-as` en release y reglas de Firestore en el servidor. |
| H-15 | SCA (OSV-Scanner, imagen Docker) | Contenedor de la BD de pruebas (`postgres:16-alpine`, ago 2026) | Imagen desactualizada: 127 vulnerabilidades conocidas (3 críticas, 45 altas) en openssl, krb5, libxml2 y otras. | **Alta** | `evidencias/sca/bd/R3_sca_bd.md` | **Corregido (4 dic):** imagen del 18 nov y contenedor recreado con el mismo volumen. Reescaneo: 87 (0 críticas, 17 altas), todas en la imagen oficial. Residual aceptado. |
| H-16 | SAST (Semgrep, reglas SQL) + DAST de la BD | `proyecto/backend/src`, `prisma`; Neon | 0 hallazgos de inyección SQL (control negativo con 3 detecciones). 6 de 6 ataques dinámicos a la base rechazados (TLS, credenciales, 14 escalamientos, 5 escrituras inválidas, inyección por la API). | — | `evidencias/sast/bd/`, `evidencias/dast/bd/` | Sin acción: resultado limpio verificado. |

## Selección para R5

De los 7 hallazgos, **H-01** y **H-02** son los únicos con impacto de
seguridad real, explotable y sin mitigar al momento de esta matriz — se
seleccionan como las **2 vulnerabilidades reales** a corregir y verificar
formalmente en R5, con causa raíz, CVSS, evidencia antes/después, commit y
pruebas.

## Cobertura por cliente (4 dic 2026)

| Técnica | Web (Angular + API) | Reloj (Flutter, Wear OS) | Teléfono (Kotlin) | Base de datos |
| --- | --- | --- | --- | --- |
| STRIDE (R2) | T-01 a T-06 (`stride/R2_stride.md`) | T-07, T-08, T-13, T-14, T-17 | T-10, T-11, T-14, T-16, T-20 | T-09, T-12, T-15, T-18, T-19 (`stride/R2_stride_dispositivos_bd.md`) |
| SAST | SonarQube + Semgrep (H-03 a H-05) | Semgrep + `flutter analyze` | Semgrep (H-10, falso positivo) | Semgrep con reglas SQL y control negativo (H-16) |
| DAST | OWASP ZAP (H-02) | MASTG: 5 pruebas (DM-01 a DM-05) | MASTG: 7 pruebas, incluida la intercepción con ZAP (DM-01 a DM-07, H-14) | 6 ataques a Neon y por la API (BD-01 a BD-06) |
| SCA | `npm audit` (H-06, H-07) | OSV-Scanner: sin vulnerabilidades | OSV-Scanner: 2 altas (H-08, H-09) | OSV-Scanner a la imagen (H-15) |
| Hardening (R4) | Cabeceras, secretos, logging, CORS, rate limit | `allowBackup=false`, logs sin datos, solo HTTPS, token cifrado | `allowBackup=false`, logs sin datos, solo HTTPS, token en memoria | Mínimo privilegio, 20 CHECK, TLS obligatorio, respaldos probados (`hardening/R4_hardening_bd.md`) |
| Corrección | H-01, H-02 (R5, con commit) | H-13 | H-08, H-09 | H-11, H-12, H-15 |
