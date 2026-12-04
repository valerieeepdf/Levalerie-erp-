# R3 (ampliación) — SAST del acceso a la base de datos

Fecha: 4 de diciembre de 2026.

## Qué se analizó

La base de datos no tiene código propio: no hay procedimientos almacenados
ni triggers. El riesgo está en **cómo el backend arma las consultas**. Se
analizó todo el código que llega a PostgreSQL:

- `proyecto/backend/src`: rutas y servicios que usan Prisma.
- `proyecto/backend/prisma`: el seed y las 5 migraciones SQL.

## Herramienta y reglas

Semgrep 1.187.0 (Docker, `--metrics=off`) con:

| Regla | Qué busca | Severidad |
| --- | --- | --- |
| `prisma-raw-unsafe` (propia) | `$queryRawUnsafe` / `$executeRawUnsafe`, que mandan SQL sin parámetros (CWE-89) | ERROR |
| `prisma-raw-template` (propia) | `$queryRaw` / `$executeRaw`, para revisar a mano que solo usen valores parametrizados | INFO |
| `sql-concatenado` (propia) | Texto `SELECT/INSERT/UPDATE/DELETE` armado con `+` o `${}` | WARNING |
| `p/sql-injection` (registro de Semgrep) | Patrones comunes de inyección SQL en TypeScript y JavaScript | — |

Las reglas propias están en `reglas-sql.yml`.

## Resultado

| Análisis | Archivos | Hallazgos | Evidencia |
| --- | --- | --- | --- |
| Backend y Prisma | 24 | **0** | `semgrep-bd.json`, `semgrep-bd.txt` |
| Control negativo (código inseguro escrito a propósito) | 1 | 3 (las reglas sí detectan el problema) | `control-inseguro.ts.txt`, `semgrep-control.txt` |

**Interpretación del resultado limpio.** Un 0 por sí solo no prueba que no haya
riesgo (podría ser un falso negativo). Por eso se corrió el control negativo:
las mismas reglas sí encuentran `$queryRawUnsafe` y SQL concatenado cuando
existen. El backend no los usa porque todas las consultas pasan por la API de
Prisma (`findMany`, `create`, `update`…), que manda los valores como
parámetros. El DAST de la base lo confirma: las cargas de inyección de BD-05
y BD-06 se tratan como texto.

**Migraciones.** Las 5 migraciones SQL son DDL fijo, generado por Prisma o
escrito a mano (la de integridad). No reciben datos del usuario, así que no
pueden tener inyección. Se revisaron a mano.
