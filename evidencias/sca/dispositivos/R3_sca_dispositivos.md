# R3 (ampliación) — SCA del reloj y el teléfono

Fecha: 4 de diciembre de 2026.

## Herramientas

- **OSV-Scanner** (Docker `ghcr.io/google/osv-scanner`, base OSV.dev).
  - Reloj: `pubspec.lock` de la app y del plugin `task_alert`, más las
    dependencias Android nativas.
  - Teléfono: dependencias resueltas por Gradle
    (`releaseRuntimeClasspath`), exportadas a formato lockfile porque OSV no
    lee `libs.versions.toml`.
- **`flutter pub outdated`** (reloj), para revisar qué tan actualizadas
  están las versiones.

## Resultados

| ID | Paquete | Versión | Vulnerabilidad | CVSS | Origen | Acción |
| --- | --- | --- | --- | --- | --- | --- |
| H-08 | `com.google.guava:guava` | 32.1.3-android | GHSA-xxph-c9ww-hj94 | 8.2 (Alta) | Transitiva (Firebase, gRPC) | **Corregida:** `constraints` → 33.7.2-android |
| H-09 | `com.google.protobuf:protobuf-javalite` | 3.25.1 | GHSA-735f-pc8j-v9w8 | 8.7 (Alta) | Transitiva (Firestore, gRPC) | **Corregida:** `constraints` → 3.25.5 |

- Reloj, paquetes de Dart (80 + 27): sin vulnerabilidades conocidas.
- Reloj, dependencias Android nativas (109): sin vulnerabilidades conocidas.
- Teléfono después de la corrección (141): sin vulnerabilidades conocidas.
- `flutter pub outdated`: las dependencias directas están al día, salvo
  `cupertino_icons` (íconos, sin impacto de seguridad). Las transitivas
  quedan en las versiones que fija el SDK de Flutter.

## Verificación de la corrección

1. `telefono/app/build.gradle.kts`, bloque `constraints` con el `because` de
   cada aviso.
2. Gradle resuelve `guava 32.1.3-android -> 33.7.2-android` y
   `protobuf-javalite 3.25.1 -> 3.25.5`
   (`telefono-dependencias-antes.lockfile` / `-despues.lockfile`).
3. `gradlew testDebugUnitTest assembleDebug`: compila y las pruebas
   unitarias pasan.
4. Se volvió a escanear: `osv-scanner-antes.txt` (2 altas) →
   `osv-scanner-despues.txt` («No issues found»).
