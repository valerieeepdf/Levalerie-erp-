# R2 (ampliación) — STRIDE del reloj, el teléfono y la base de datos

El modelo de amenazas original (`R2_stride.md`) cubre el flujo Angular →
Fastify → PostgreSQL. Esta ampliación incorpora los otros componentes del
proyecto: la app del reloj (Flutter, Wear OS), la app del teléfono de
producción (Kotlin), la comunicación reloj ↔ teléfono (Wearable Data Layer),
Cloud Firestore y la base de datos en la nube (PostgreSQL en Neon).

Fecha: 4 de diciembre de 2026.

## Diagrama de Flujo de Datos (DFD)

```mermaid
flowchart LR
    subgraph TB6a["TB6: almacenamiento del reloj"]
        KS[("Keystore\nrefresh token cifrado")]
        SP[("SharedPreferences\ncaché de alertas")]
    end
    subgraph TB6b["TB6: almacenamiento del teléfono"]
        ROOM[("Room\nregistros de producción")]
    end

    P(("Panadero")) --> W["Proceso: app del reloj\n(Flutter, Wear OS)"]
    E(("Encargado")) --> T["Proceso: app del teléfono\n(Kotlin, Compose)"]
    W --- KS
    W --- SP
    T --- ROOM

    W <-- "TB5: Wearable Data Layer\n(comandos y registros)" --> T

    subgraph TB4["TB4: dispositivo ↔ Internet"]
        API["Proceso: API Fastify\n(Render, HTTPS)"]
        FS[("Cloud Firestore\nreportes de fallas")]
    end
    W -- "HTTPS + JWT" --> API
    T -- "HTTPS + JWT" --> API
    T -- "HTTPS + Firebase Auth" --> FS

    subgraph TB7["TB7: API ↔ base de datos gestionada"]
        DB[("PostgreSQL en Neon\nusuario levalerie_app")]
    end
    API -- "TLS (sslmode=require,\nchannel_binding)" --> DB
```

**Fronteras de confianza nuevas:**

- **TB4 — Dispositivo ↔ Internet:** el reloj y el teléfono son clientes no
  confiables; la API vuelve a validar todo lo que reciben de ellos.
- **TB5 — Reloj ↔ Teléfono:** mensajes y datos por Wearable Data Layer. Solo
  se comunican apps con el mismo `applicationId` y la misma firma.
- **TB6 — Almacenamiento local:** alguien con el dispositivo en la mano u
  otra app instalada podría intentar leer lo que la app guarda.
- **TB7 — API ↔ base de datos gestionada:** la base está en Internet (Neon);
  la conexión va cifrada y con un usuario de mínimo privilegio.

## Amenazas

| ID | Categoría | Componente | Ataque | Consecuencia | Mitigación |
| --- | --- | --- | --- | --- | --- |
| T-07 | Spoofing | Login del reloj (TB4) | Se escribe en «Servidor» la dirección de un servidor falso por HTTP para capturar el correo y la contraseña. | Robo de credenciales del personal. | **Implementada (V-08):** `servidorPermitido()` en `api_client.dart` solo acepta HTTPS, más `network_security_config.xml`. Prueba: `reloj/test/servidor_permitido_test.dart`; Pr 11-12, C-01. |
| T-08 | Spoofing | Comandos teléfono → reloj (TB5) | Otra app instalada envía un comando falso («Finalizar») al reloj. | Registros de producción falsos. | **Implementada:** Data Layer solo comunica apps con el mismo `applicationId` y la misma firma; `WearableListenerService` solo recibe llamadas de Google Play Services; `Produccion.procesar` valida el comando y rechaza los inválidos (Pr 11-12, SW-05). |
| T-09 | Tampering | Base de datos (TB7) | Por un error de la app, dos peticiones simultáneas o un acceso directo, se guardan stock negativo, precios en 0 o proveedores duplicados (DEF-01). | Inventario y ventas inconsistentes. | **Implementada:** migración `20261204120000_integridad` con 20 reglas `CHECK` e índice único en `Supplier.name`. Pruebas: `bd-integracion-y-permisos.txt` (DEF-01: 0 de 10 duplicados; stock negativo rechazado). |
| T-10 | Tampering | Registros reloj → teléfono (TB5) | Un registro de producción llega dos veces o con datos fuera de rango. | Producción contada doble o con valores falsos. | **Implementada (Pr6):** el teléfono valida rangos, deduplica por id y responde GUARDADO, DUPLICADO o INVALIDO. |
| T-11 | Tampering | Cloud Firestore (TB4) | Se escribe directo en Firestore con la API REST, sin pasar por la app. | Reportes falsos o borrados. | **Implementada:** `firestore.rules` exige sesión de personal, valida los campos y cierra todo lo demás (Pr 11-12, C-06: 5 operaciones indebidas rechazadas). |
| T-12 | Repudiation | Bitácora `AuditLog` (TB7) | Quien obtiene las credenciales de la app borra o edita registros de la bitácora para ocultar una acción. **Cierra el gap de T-03.** | No se puede investigar un incidente. | **Implementada:** el usuario `levalerie_app` solo tiene `INSERT` y `SELECT` en `AuditLog`, y las ventas tampoco se pueden modificar ni borrar (`prisma/permisos_app.sql`). Prueba: `permisos.integracion.test.ts`. La limpieza de datos del 4 dic no tocó la bitácora y quedó registrada como `DATA_RESET`. |
| T-13 | Information Disclosure | Notificaciones del reloj (TB6) | Alguien mira el reloj bloqueado de otra persona. | Se ven datos del negocio. | **Implementada:** con PIN, las notificaciones no se muestran con el reloj bloqueado (Pr 11-12, SW-01 y SW-04). |
| T-14 | Information Disclosure | Almacenamiento y registros del reloj y el teléfono (TB6) | Se extraen datos con un respaldo de Android (`adb backup`) o leyendo el logcat. | Fuga de la sesión o de datos de producción. | **Implementada:** refresh token cifrado con el Keystore (`flutter_secure_storage`); la caché de alertas se borra al cerrar sesión; `allowBackup="false"` en las dos apps (en el reloj se agregó el 4 dic); los `Log.i` ya no escriben el contenido de comandos ni registros (V-06). **Riesgo aceptado:** Room del teléfono no se cifra ni se borra al salir, porque son datos de producción, no personales, y borrarlos perdería registros pendientes de sincronizar. |
| T-15 | Information Disclosure | Conexión API → BD (TB7) | Se intercepta el tráfico hacia la base en Internet. | Fuga de datos y credenciales. | **Implementada:** Neon exige TLS (`sslmode=require`) y `channel_binding=require`. |
| T-16 | Information Disclosure / Tampering | Dependencias del teléfono | Se explota una vulnerabilidad conocida de una librería incluida (Guava, protobuf-javalite, traídas por Firebase). | Depende del CVE (DoS o ejecución con datos manipulados). | **Corregida:** `constraints` en `telefono/app/build.gradle.kts` fuerzan las versiones con el arreglo. OSV-Scanner: de 2 altas a 0 (`sca/dispositivos/`). |
| T-17 | Denial of Service | Reloj sin red o servidor dormido (TB4) | Se cae la red o el servidor gratuito tarda en despertar. | El panadero no ve las alertas. | **Implementada:** caché de alertas sin conexión, tiempo de espera de 60 s y aviso «Sin conexión». El backend mantiene su rate limiting (T-05). |
| T-18 | Denial of Service | Datos de la BD (TB7) | Se borran o se dañan datos por error o por un ataque. | Pérdida del inventario y del historial. | **Implementada:** respaldo con `pg_dump` y restauración probada en un contenedor limpio (`hardening/bd-prueba-restauracion.txt`), además de la restauración a un punto anterior que ofrece Neon. |
| T-19 | Elevation of Privilege | Conexión de la app a la BD (TB7) | Un error o una inyección en la API se aprovecha para ejecutar SQL con los permisos del dueño (`DROP TABLE`, `CREATE ROLE`). | Destrucción o control total de la base. | **Implementada:** la app se conecta con `levalerie_app`, que no puede crear ni borrar tablas, ni leer `_prisma_migrations`. Solo las migraciones usan al dueño (`DIRECT_URL`). Probado en local y en Neon. |
| T-20 | Elevation of Privilege | Teléfono de producción (TB4) | Un CAJERO inicia sesión en el teléfono para ver recetas. | Acceso a información fuera de su rol. | **Implementada:** el backend responde 403 en `/recipes` al rol CAJERO (Pr 11-12, A-03) y la app también lo rechaza. |

## Riesgos residuales (aceptados y documentados)

| Riesgo | Por qué se acepta | Mitigación disponible |
| --- | --- | --- |
| El access token (JWT) sigue siendo válido hasta 15 min después de cerrar sesión (V-02). | Decisión de diseño de JWT sin estado: el refresh token sí se revoca al instante. | Bajar la vida del token o mantener una lista de tokens revocados. |
| Room del teléfono sin cifrar (V-04). | Solo guarda registros de producción, sin datos personales; borrarlos al salir perdería los pendientes. | SQLCipher si llegara a guardar datos personales. |
| La versión release del teléfono no se ofusca (`isMinifyEnabled = false`). | Solo se distribuye en emuladores para la demostración; R8 puede romper Room y Firebase. | Activar R8 con reglas de ProGuard antes de una distribución real. |
| Render guarda la conexión del dueño (`DIRECT_URL`) para correr las migraciones al desplegar. | Es necesaria para `prisma migrate deploy`; la app en ejecución no la usa. | Correr las migraciones desde un pipeline separado. |
