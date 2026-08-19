# R3.1 — SAST (Semgrep + SonarQube)

## Semgrep

Comando ejecutado:

```
semgrep --config p/owasp-top-ten --config p/javascript --config p/typescript --config p/security-audit \
  --exclude node_modules --exclude dist --exclude .angular --exclude uploads \
  proyecto/backend/src proyecto/frontend/src
```

Versión: 1.173.0. Fecha: 2026-08-19. Reglas ejecutadas: 103 (693 reglas de
seguridad cargadas, aplicables a los 44 archivos TS/HTML analizados).

**Resultado: 0 hallazgos.** Evidencia completa en `semgrep-output.txt` y
`semgrep-report.json`.

**Análisis del resultado limpio:** un resultado en 0 no equivale a "sin
riesgo" (ver R1, 4.5). Las 693 reglas cargadas cubren patrones conocidos de
OWASP Top Ten (inyección, XSS, deserialización insegura, etc.) que este
proyecto evita por diseño: Prisma con queries parametrizadas (nunca
concatenación de strings SQL), sin uso de `eval`/`innerHTML`/`dangerouslySet*`,
JSON Schema en cada endpoint. Sin embargo, Semgrep **no detectó** el gap real
identificado manualmente vía STRIDE (T-04, `evidencias/stride/`): la
validación del tipo de archivo en `POST /uploads/product-image` confía en el
`mimetype` declarado por el cliente sin verificar el contenido real — no es
un patrón de código que una regla genérica pueda reconocer, porque requiere
entender la intención de negocio (validar un archivo subido). Esto confirma
en la práctica que SAST automatizado y modelado de amenazas son
complementarios, no sustitutos.

## SonarQube

Servidor: SonarQube Community 26.8 (Docker, `sonarqube:community`).
Scanner: `sonarsource/sonar-scanner-cli` (Docker). Fecha: 2026-08-19.

Dos proyectos analizados por separado:

- `levalerie-backend` — evidencia: `sonar-backend-scan.log`, `sonar-backend-issues.json`, `sonar-backend-hotspots.json`.
- `levalerie-frontend` — evidencia: `sonar-frontend-scan.log`, `sonar-frontend-issues.json`, `sonar-frontend-hotspots.json`.

**Security Hotspots: 0 en ambos proyectos.** Issues totales: 12 (backend) +
4 (frontend) = 16, todos clasificados como `CODE_SMELL` (mantenibilidad),
ninguno como `VULNERABILITY` o `BUG`.

### Dos hallazgos relevantes analizados (de código de seguridad crítica)

Aunque ningún hallazgo es una vulnerabilidad explotable per se, se
seleccionaron los dos más relevantes por tocar **código directamente
responsable de un control de seguridad**, para ilustrar cómo se analiza un
hallazgo de SAST en contexto (no todo lo que toca código sensible es en sí
mismo un riesgo):

**H-SAST-1 — `env.ts:33`, regla `typescript:S7776`.**
> `insecureDefaults` debería ser un `Set`, usando `.has()` en vez de
> `Array.includes()`.

Esta línea es parte del control que impide arrancar el backend en
producción si los secretos JWT siguen con el valor de ejemplo del
`.env.example` (enforcement de SEC20). Se revisó la lógica completa: el
comportamiento de seguridad es correcto (si detecta un valor por defecto,
lanza una excepción y el proceso no arranca); la observación de SonarQube es
puramente de rendimiento/estilo (una comparación en un array de 2 elementos
no tiene impacto medible), no una falla de seguridad. **Clasificado como
falso positivo de severidad** (el hallazgo es real como mejora de código,
pero SonarQube no distingue que está en una ruta de ejecución de una sola
vez al arrancar, no en un hot path) — se corrige de todas formas por buena
práctica (ver commit de limpieza de code smells).

**H-SAST-2 — `auth.service.ts` (líneas 26, 29, 100, 126) y `plugins/auth.ts:51`, regla `typescript:S6582`.**
> Preferir optional chaining (`?.`) en vez de comprobaciones manuales.

Estas líneas están en el módulo de autenticación (verificación de
credenciales, emisión/rotación de refresh tokens, decorator de
autorización). Se revisó cada ocurrencia: no hay una falla de null-safety
actual, pero al estar en código de seguridad crítica, el patrón menos
conciso aumenta la probabilidad de que un cambio futuro introduzca un bug
de null-safety sin que se note en revisión de código. Se corrige por ser
código de alto riesgo si se degrada con el tiempo.

Ambos hallazgos se corrigieron (ver `evidencias/remediacion/` — no cuentan
como las "2 vulnerabilidades reales" de R5, que requieren impacto de
seguridad demostrable con CVSS; se documentan aquí como parte del proceso
de SAST solicitado).
