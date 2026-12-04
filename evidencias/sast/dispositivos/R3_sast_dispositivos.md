# R3 (ampliación) — SAST del reloj y el teléfono

Fecha: 4 de diciembre de 2026.

## Herramientas

| Herramienta | Alcance | Archivo de evidencia |
| --- | --- | --- |
| Semgrep (Docker `semgrep/semgrep`, `--metrics=off`), reglas `p/kotlin`, `p/java`, `p/secrets` y `p/owasp-top-ten` (136 reglas) | `reloj/lib`, `reloj/android/app/src`, `reloj/packages/task_alert`, `telefono/app/src/main`, `telefono/firebase` (76 archivos) | `semgrep-dispositivos.txt`, `semgrep-dispositivos.json` |
| `flutter analyze` (lints de `flutter_lints`) | App del reloj completa | `reloj-flutter-analyze.txt` |

## Resultados

| Hallazgo | Ubicación | Análisis | Acción |
| --- | --- | --- | --- |
| `java.android.security.exported_activity` | `telefono/app/src/main/AndroidManifest.xml`, `MainActivity` | **Falso positivo.** Es la actividad con `MAIN`/`LAUNCHER`; Android exige que esté exportada para abrirla desde el lanzador. No recibe extras ni datos de otras apps. | Sin cambio; justificado. |
| Secretos en el código | Reloj y teléfono | 0 hallazgos con `p/secrets`. Las URLs del servidor son públicas y no hay contraseñas ni tokens escritos en el código (V-07 se corrigió antes). | — |
| `flutter analyze` | Reloj | «No issues found». | — |

## Revisión manual complementaria

- Servicios exportados (`ProduccionListenerService` y `RegistroListenerService`):
  `exported="true"` es obligatorio para `WearableListenerService`. Solo
  aceptan llamadas de Google Play Services, y los datos se validan al
  recibirlos (STRIDE T-08 y T-10).
- Registros de depuración: se quitaron los datos de comandos y registros en
  los `Log.i` del reloj y del teléfono (V-06).
- `allowBackup="false"` en las dos apps (en el reloj se agregó el 4 de
  diciembre).
