# R3 (ampliación) — DAST de la base de datos

Fecha: 4 de diciembre de 2026.

## Enfoque

ZAP no se conecta a PostgreSQL. La base se probó en ejecución con ataques
reales contra el servidor de Neon (el proyecto propio) desde dos posiciones:

1. **Desde la red, con la conexión de la app.** Es el caso de alguien que
   obtuvo la cadena de conexión que usa el backend (`levalerie_app`).
2. **A través de la API,** que es la única puerta pública hacia la base.

Script: `dast_bd.cjs` (Node.js con el driver `pg`). Resultado:
`dast_bd_resultado.txt`. Todas las escrituras se hacen dentro de una
transacción con `rollback`, así que la prueba no cambia los datos.

| Elemento | Valor |
| --- | --- |
| Servidor | Neon, PostgreSQL 18.7, conexión TLS 1.3 |
| Usuario atacante | `levalerie_app` (el de la app) |
| API | `https://levalerie-api.onrender.com` (detrás de Cloudflare) y la misma API en la PC (`http://127.0.0.1:3001`), sin firewall |

## Resultados

| ID | Prueba | Ataque | Resultado |
| --- | --- | --- | --- |
| BD-01 | Conexión sin cifrar | Conectarse con TLS desactivado | Cumple: «connection is insecure (try using sslmode=require)» |
| BD-02 | Credenciales inválidas | Contraseña incorrecta y usuario inexistente | Cumple: los dos casos dan el mismo error 28P01, así que no se puede saber qué usuarios existen |
| BD-03 | Escalamiento de privilegios | 14 operaciones: borrar o vaciar la bitácora, modificar o borrar ventas, `DROP`/`ALTER`/`CREATE TABLE`, crear un usuario, tomar el rol del dueño, darse permisos, ejecutar comandos del servidor (`COPY … TO PROGRAM`), leer `pg_authid` y `_prisma_migrations`, y quitar una regla CHECK | Cumple: 14 de 14 bloqueadas (42501) o sin efecto |
| BD-04 | Integridad | Escribir directo en la base, saltando la API: stock negativo, precio en 0, proveedor duplicado, nombre vacío y compra recibida sin fecha | Cumple: 5 de 5 rechazadas por la regla CHECK o el índice único que corresponde |
| BD-05 | Inyección SQL por la API (nube) | 4 cargas (`' OR '1'='1`, `'; DROP TABLE…`, `UNION SELECT … passwordHash`, `\' OR 1=1 --`) en la búsqueda de productos, insumos y recetas, más el login | Cumple: 13 de 13 sin efecto. Cloudflare frenó 6 antes de que llegaran a la API |
| BD-06 | Inyección SQL por la API (sin firewall) | Las mismas cargas contra la API en la PC | Cumple: 13 de 13. Prisma las trata como texto: 0 resultados, sin error 500 y sin mensajes de la base |

**Resumen:** 6 de 6 pruebas cumplen.

## Detalle que vale la pena explicar

- **«Darse permisos» no da error.** `GRANT DELETE ON "AuditLog" TO levalerie_app`
  ejecutado por la propia app no falla: PostgreSQL solo avisa «no privileges
  were granted». Por eso la prueba comprueba después con
  `has_table_privilege`, que devuelve `false`: el permiso no se concedió.
- **BD-05 y BD-06.** En la nube, Cloudflare (el proxy de Render) bloquea
  algunas cargas con 403 antes de que lleguen a la API. Para no depender de
  ese filtro, BD-06 repite el ataque directo a la API. La protección real es
  que Prisma siempre manda los valores como parámetros. El SAST de la base
  (`evidencias/sast/bd/`) confirma que el código no tiene SQL armado a mano.
