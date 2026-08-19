# R3.3 — SCA (Software Composition Analysis)

Herramienta: `npm audit` (integrado en npm 10.9.2). Fecha: 2026-08-19.

## Backend (`proyecto/backend`)

Evidencia: `backend-npm-audit.txt`, `backend-npm-audit.json`.

**Resultado actual: 0 vulnerabilidades.**

Esto no fue el estado inicial. Durante el scaffolding del proyecto (antes de
escribir la primera ruta) se detectaron y corrigieron proactivamente 2
vulnerabilidades reales de dependencias:

| Dependencia | Severidad | Problema | Corrección |
| --- | --- | --- | --- |
| `@fastify/jwt` (vía `fast-jwt`) | **Crítica** | Vulnerabilidad en la librería de verificación de JWT (`<=9.1.0`). | Actualizado a `^10.2.2`. |
| `@fastify/static` | **Alta** | Path traversal / bypass de autorización vía rutas no canónicas (4 CVEs distintos, `<=10.1.1`). | Actualizado a `^10.1.3` — relevante porque este paquete sirve `/uploads/products/*` directamente. |

Un tercer hallazgo (**alto**, `deepmerge-ts`, transitivo de `@prisma/config`
→ CLI de `prisma`) se evaluó y se documenta como **riesgo aceptado**: solo
afecta al CLI de desarrollo (`prisma migrate`, `prisma generate`), nunca se
empaqueta en la imagen de producción, y el fix disponible obligaba a
downgradear a `prisma@6.12.0` — que es justamente la versión ya fijada en
este proyecto por una razón distinta (compatibilidad con el esquema
`datasource.url`, ver `package.json`). Es decir: la versión actualmente
usada **ya está fuera del rango vulnerable** (`6.13.0-dev.1` en adelante),
confirmado en `backend-npm-audit.txt`.

## Frontend (`proyecto/frontend`)

Evidencia: `frontend-npm-audit.txt`, `frontend-npm-audit.json`.

**Resultado: 0 vulnerabilidades** (Angular CLI 21 recién publicado, stack
de dependencias actualizado).

## Versiones de herramienta

Ver `versions.txt` — Node.js y npm usados para generar esta evidencia.

## Conclusión

El proceso de SCA en este proyecto no fue un ejercicio de "correr el
comando al final para la entrega": se usó desde el primer `npm install`
como parte del flujo de trabajo (shift-left, ver R1 4.3), evitando enviar
código construido sobre dependencias con vulnerabilidades conocidas desde
el día uno.
