# 6.4 — Matriz integrada de hallazgos (SAST + DAST + SCA)

| ID | Herramienta | Ubicación | Hallazgo | Severidad | Evidencia | Acción |
| --- | --- | --- | --- | --- | --- | --- |
| H-01 | Manual / STRIDE (T-04) | `proyecto/backend/src/modules/uploads/uploads.routes.ts` | Validación de tipo de archivo basada únicamente en el `mimetype` declarado por el cliente, sin verificar contenido real (magic bytes). CWE-434. | **Alta** (ver CVSS en R5) | `evidencias/stride/R2_stride.md` | **Corregido en R5.** |
| H-02 | DAST (OWASP ZAP) | Global — todas las respuestas del backend | Ausencia de `Cache-Control: no-store` permite que respuestas potencialmente sensibles queden almacenables por cachés compartidas. CWE-524. | Media | `evidencias/dast/` (`zap-workdir2/zap-baseline-report.json`, alerta `10049`) | **Corregido en R5.** |
| H-03 | SAST (SonarQube) | `proyecto/backend/src/env.ts:33` | Comparación de valores por defecto inseguros usando `Array.includes()` en vez de `Set.has()` — código de estilo dentro de un control de seguridad (SEC20). | Informativa | `evidencias/sast/sonar-backend-issues.json` | Corregido (mejora de código, no vulnerabilidad). |
| H-04 | SAST (SonarQube) | `proyecto/backend/src/modules/auth/auth.service.ts` (x4), `plugins/auth.ts:51` | Comprobaciones manuales de null-safety en vez de optional chaining, dentro del módulo de autenticación. | Informativa | `evidencias/sast/sonar-backend-issues.json` | Corregido (mejora de código, no vulnerabilidad). |
| H-05 | SAST (Semgrep) | `proyecto/backend/src`, `proyecto/frontend/src` | 0 hallazgos con 103 reglas de seguridad (OWASP Top Ten, security-audit). | — | `evidencias/sast/semgrep-report.json` | Sin acción — resultado limpio, analizado en R3.1. |
| H-06 | SCA (`npm audit`) | `proyecto/backend/package.json` (previo al desarrollo) | `@fastify/jwt` con vulnerabilidad crítica y `@fastify/static` con path traversal alto, detectadas antes de escribir la primera ruta. | Crítica / Alta | `evidencias/sca/R3_sca.md` | **Ya corregido** (actualización de versión) durante el scaffolding inicial — documentado como parte del proceso SCA. |
| H-07 | SCA (`npm audit`) | `proyecto/backend`, `proyecto/frontend` (estado final) | 0 vulnerabilidades en ambos proyectos. | — | `evidencias/sca/backend-npm-audit.txt`, `frontend-npm-audit.txt` | Sin acción — riesgo aceptado documentado para `deepmerge-ts` (transitivo, dev-only, fuera de rango vulnerable en la versión fijada). |

## Selección para R5

De los 7 hallazgos, **H-01** y **H-02** son los únicos con impacto de
seguridad real, explotable y sin mitigar al momento de esta matriz — se
seleccionan como las **2 vulnerabilidades reales** a corregir y verificar
formalmente en R5, con causa raíz, CVSS, evidencia antes/después, commit y
pruebas.
