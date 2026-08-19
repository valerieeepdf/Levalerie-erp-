# R1 — Explicar y contextualizar las técnicas de auditoría

Proyecto auditado: **Levalerie ERP** (backend Fastify + Prisma, frontend
Angular, PostgreSQL). Código en `proyecto/`.

## 4.1 SAST vs DAST vs IAST vs SCA

| Técnica | Qué analiza | Cuándo actúa | En este proyecto |
| --- | --- | --- | --- |
| **SAST** (Static Application Security Testing) | El **código fuente** sin ejecutarlo: patrones inseguros, malas prácticas, flujos de datos peligrosos (ej. entrada de usuario que llega sin sanitizar a una query). | Antes de ejecutar la app (build time / commit time). | Semgrep y SonarQube sobre `proyecto/backend/src` y `proyecto/frontend/src` — ver `evidencias/sast/`. |
| **DAST** (Dynamic Application Security Testing) | La **aplicación corriendo**, desde afuera, como lo haría un atacante: manda requests HTTP reales y observa las respuestas (cabeceras, errores, comportamiento). No ve el código. | Con la app desplegada y accesible (dev, staging). | OWASP ZAP baseline contra `http://localhost:3000` — ver `evidencias/dast/`. |
| **IAST** (Interactive Application Security Testing) | Híbrido: un agente instrumenta la aplicación **mientras corre** y correlaciona el tráfico HTTP con el código que efectivamente se ejecutó, combinando la visibilidad de SAST (código) con el contexto real de DAST (datos de entrada reales). | En runtime, normalmente durante pruebas funcionales/QA. | No se usó una herramienta IAST dedicada en este proyecto (fuera de alcance de la remedial); se menciona porque el flujo de DAST manual (probar el endpoint y luego ir a leer el código fuente que lo maneja) es, en esencia, lo que un IAST automatiza. |
| **SCA** (Software Composition Analysis) | Las **dependencias de terceros** (`node_modules`): versiones con CVEs conocidos publicados en bases de datos públicas (GitHub Advisories, npm audit). No mira el código propio. | Cualquier momento; idealmente en cada instalación/CI. | `npm audit` en `proyecto/backend` y `proyecto/frontend` — ver `evidencias/sca/`. |

**Diferencia clave:** SAST y SCA analizan código (propio vs. de terceros)
sin ejecutar nada; DAST e IAST requieren la aplicación corriendo. SAST/SCA
encuentran el problema *potencial* en el código; DAST confirma si ese
problema es *explotable* de verdad contra el sistema real.

## 4.2 STRIDE y su uso en este proyecto

**STRIDE** es un modelo de amenazas de Microsoft que clasifica los riesgos
de un sistema en seis categorías, una por cada letra:

- **S**poofing (suplantación de identidad)
- **T**ampering (manipulación de datos)
- **R**epudiation (repudio / negar una acción)
- **I**nformation Disclosure (fuga de información)
- **D**enial of Service (denegación de servicio)
- **E**levation of Privilege (escalamiento de privilegios)

Se aplica dibujando un **DFD** (Diagrama de Flujo de Datos) del sistema —
componentes, flujos de datos, almacenes — y marcando los **Trust
Boundaries** (fronteras donde el nivel de confianza cambia, p.ej. entre el
navegador del usuario y el servidor). Por cada elemento que cruza una
frontera se pregunta: "¿cómo podría un atacante aplicar cada una de las 6
categorías aquí?".

En Levalerie se usó para modelar el flujo Angular → Fastify → PostgreSQL y
el flujo de subida de imágenes de producto, identificando 6 amenazas (una
por categoría) y priorizando las 2 más críticas para remediar en R5. Ver
`evidencias/stride/` para el DFD completo y la tabla de amenazas.

## 4.3 Shift Left / DevSecOps

**Shift Left** significa mover las actividades de seguridad **lo más
temprano posible** en el ciclo de desarrollo, en vez de dejarlas solo para
el final (auditoría previa a producción). **DevSecOps** es la práctica
organizacional que integra seguridad como responsabilidad continua de todo
el equipo, automatizada dentro del pipeline de CI/CD, no como una fase
separada a cargo de un equipo distinto.

Dónde se incorporaría en el flujo de Levalerie:

1. **Al escribir código (IDE):** linters con reglas de seguridad, y en este
   proyecto ya se aplicaron decisiones "shift-left" desde el diseño: JSON
   Schema en cada endpoint (SEC13), RBAC en el backend en vez de solo en el
   frontend (SEC10/SEC12), secretos por variable de entorno desde el primer
   commit (SEC20).
2. **Al hacer `npm install` / pre-commit:** `npm audit` como parte del flujo
   (de hecho, así se detectaron y corrigieron 2 vulnerabilidades reales de
   dependencias — `@fastify/jwt` crítica y `@fastify/static` alta — *antes*
   de escribir una sola ruta de la aplicación).
3. **En CI (pull request):** correr Semgrep y `npm audit` automáticamente en
   cada PR, bloqueando el merge si aparece un hallazgo crítico.
4. **Antes de desplegar (staging):** DAST con ZAP baseline contra el
   ambiente de staging.
5. **En producción:** logging estructurado sin datos sensibles (SEC22) y
   auditoría de eventos críticos (SEC21) para poder detectar/responder a
   incidentes después del despliegue — seguridad no termina en el deploy.

## 4.4 Falso positivo y falso negativo

- **Falso positivo:** la herramienta reporta un hallazgo que **no es
  realmente lo que dice ser**. Ejemplo real observado en este proyecto:
  SonarQube marcó `src/env.ts:4` con la regla `S1135` ("Complete the task
  associated to this TODO comment"), pero esa línea no tiene ningún TODO
  pendiente — es un comentario en español que contiene la palabra "**todo**"
  (de "...todo viene de configuración explícita"), y la regla hace un match
  de texto sobre esa subcadena sin entender que no es un marcador de tarea
  pendiente en inglés. Es un falso positivo genuino, no hipotético: la
  regla es válida en general, pero el contexto (comentarios en español) la
  vuelve inaplicable aquí.
- **Falso negativo:** la herramienta **no reporta** algo que sí es una
  vulnerabilidad real. Ejemplo real de este proyecto: el endpoint de subida
  de imágenes (`POST /uploads/product-image`) valida el `mimetype` que
  **el propio cliente declara** en el request, no el contenido real del
  archivo (magic bytes). Ni Semgrep ni `npm audit` marcan esto como
  hallazgo porque no es un patrón de código conocido ni una dependencia
  vulnerable — es un defecto de diseño que solo aparece razonando sobre la
  lógica de negocio (o con DAST dirigido a subir un archivo con mimetype
  falsificado). Este hallazgo se usa como una de las 2 vulnerabilidades
  remediadas en R5 precisamente para demostrar ese punto.

## 4.5 Por qué un resultado limpio no significa ausencia de riesgo

Un scan "limpio" solo dice que **esa herramienta, con esas reglas, sobre
ese código, en ese momento**, no encontró nada. No significa que el sistema
sea seguro, por varias razones:

- **Cobertura de reglas:** cada herramienta detecta patrones conocidos.
  Semgrep con `p/owasp-top-ten` no conoce defectos de *lógica de negocio*
  (como el mimetype no verificado del punto anterior) — esos requieren
  razonamiento humano.
- **Cobertura de ejecución:** DAST (ZAP) solo prueba las rutas que
  efectivamente visitó; si el baseline scan no navega un endpoint (porque
  no está enlazado desde el HTML, como suele pasar con APIs REST puras),
  ese endpoint queda sin probar aunque exista.
- **SCA depende de bases de datos públicas:** una dependencia con una
  vulnerabilidad recién descubierta y aún no publicada (0-day) no aparecerá
  en `npm audit` hasta que se registre el advisory.
- **Falsos negativos** (ver 4.4): existen por definición, y no hay forma de
  medir cuántos hay sin auditoría adicional (revisión manual, pentesting).

Por eso el modelado STRIDE (R2) y la revisión manual son complementarios a
las herramientas automatizadas, no sustituibles por ellas.

## 4.6 Medidas técnicas de seguridad y protección de datos personales (LFPDPPP)

La LFPDPPP (Ley Federal de Protección de Datos Personales en Posesión de
los Particulares) exige a quien trata datos personales implementar medidas
de seguridad **administrativas, físicas y técnicas** proporcionales al
riesgo, para prevenir pérdida, alteración, acceso o uso no autorizado.

Levalerie trata datos personales de clientes/empleados de forma limitada en
este MVP (nombre y email de usuarios del sistema, nombre de proveedores) y
las medidas técnicas ya implementadas se alinean directamente con esa
obligación:

- **Confidencialidad:** contraseñas con hash bcrypt (nunca en texto plano,
  SEC2), JWT con expiración corta y refresh en cookie `httpOnly` (SEC1),
  logs con redacción de campos sensibles (SEC22) — evita que un dato
  personal (contraseña, token) quede expuesto en un archivo de log que
  alguien no autorizado pueda leer.
- **Integridad:** validación de esquema en cada endpoint (SEC13) y uso de
  Prisma con queries parametrizadas (SEC15) para que los datos almacenados
  no puedan ser alterados vía inyección.
- **Disponibilidad y trazabilidad:** rate limiting (SEC6/SEC7) contra abuso,
  y auditoría de eventos críticos (SEC21) — quién accedió/modificó qué y
  cuándo, requisito típico para poder responder ante una solicitud ARCO o
  investigar un incidente.
- **Principio de minimización:** el endpoint de recuperación de contraseña
  responde siempre el mismo mensaje genérico exista o no la cuenta, evitando
  filtrar (aunque sea indirectamente) qué correos están registrados en el
  sistema.

Estas medidas no sustituyen las obligaciones administrativas de la LFPDPPP
(aviso de privacidad, documentar finalidades, etc.), pero son la base
técnica que las hace cumplibles en la práctica.
