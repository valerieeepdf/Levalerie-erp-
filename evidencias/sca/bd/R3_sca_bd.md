# R3 (ampliación) — SCA de la base de datos

Fecha: 4 de diciembre de 2026.

## Componentes analizados

| Base | Componente | Quién lo actualiza |
| --- | --- | --- |
| Nube (producción) | Neon, PostgreSQL **18.7** | Neon, que aplica los parches del servidor. El proyecto no instala nada. |
| Local (pruebas, puerto 5435) | Imagen Docker `postgres:16-alpine` | El equipo: hay que descargar la imagen nueva y recrear el contenedor |
| Driver | `pg` / motor de Prisma | Se revisan con `npm audit` del backend (R3.3, H-07) |

## Herramienta

OSV-Scanner (Docker `ghcr.io/google/osv-scanner`), escaneo de la imagen del
contenedor: `osv-scanner scan image --archive postgres16.tar`. Revisa los
paquetes de Alpine y los binarios incluidos (`gosu`, compilado en Go).

## H-15 — Imagen local de PostgreSQL desactualizada

| | Antes | Después |
| --- | --- | --- |
| Imagen | `postgres:16-alpine` del 13 ago 2026 (PostgreSQL 16.15) | `postgres:16-alpine` del 18 nov 2026 (PostgreSQL 16.16) |
| Vulnerabilidades conocidas | 127 (**3 críticas**, 45 altas, 14 medias, 3 bajas, 62 sin clasificar) | 87 (**0 críticas**, 17 altas, 5 medias, 3 bajas, 62 sin clasificar) |
| Paquetes afectados | 11 (openssl 3.5.7, krb5, libxml2, libxslt, util-linux, zlib, musl…) | 5 |
| Evidencia | `osv-postgres16-alpine-antes.txt` | `osv-postgres16-alpine-despues.txt` |

- **Causa:** el contenedor se creó en agosto y la imagen nunca se actualizó.
  Docker no actualiza imágenes solo.
- **Corrección:** se descargó la imagen nueva (`docker pull`) y se recreó el
  contenedor `levalerie-dwi-pruebas` con **el mismo volumen de datos**. Se
  verificó que los datos siguieran iguales (144 ventas, 635 registros de
  bitácora y 22 reglas CHECK antes y después) y que las 11 pruebas de
  integración pasaran. El contenedor anterior se conservó detenido
  (`levalerie-dwi-pruebas-pg16.15`) por si hubiera que regresar.

## Riesgo residual (aceptado)

Las 87 que quedan están en la imagen oficial más reciente; el proyecto no
puede corregirlas hasta que la imagen se reconstruya:

- **60 en `gosu`**, compilado con Go 1.24.6. `gosu` solo se ejecuta al
  arrancar el contenedor para cambiar al usuario `postgres`. Después no
  recibe datos de red.
- **openssl (12) y libxml2 (13)**, paquetes de Alpine sin versión corregida
  en la imagen oficial.
- Mitigación:
  - Es la base de **pruebas**: solo tiene datos de demostración y se usa en
    la PC de desarrollo.
  - Producción está en Neon, que mantiene el servidor.
  - Se recomienda repetir `docker pull` y este escaneo cada mes, o usar
    `postgres:18-alpine`, la misma versión mayor que en Neon.
