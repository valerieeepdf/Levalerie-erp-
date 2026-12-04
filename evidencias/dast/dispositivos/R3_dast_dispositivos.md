# R3 (ampliación) — DAST del reloj y el teléfono

Fecha: 4 de diciembre de 2026.

## Por qué no se usó ZAP como escáner

OWASP ZAP prueba aplicaciones web: rastrea páginas y formularios por HTTP y
ataca sus parámetros. El reloj y el teléfono son apps Android y no tienen
páginas ni formularios web. La parte de red que exponen es la misma API de
Fastify que ya se analizó con ZAP en R3.2 (H-02), porque las dos apps la usan.

Por eso, para las apps se aplicaron pruebas dinámicas de la guía **OWASP MASTG**
(Mobile Application Security Testing Guide) sobre las apps en ejecución. ZAP se
usó en una de ellas como proxy de intercepción (DM-06).

## Entorno

| Elemento | Valor |
| --- | --- |
| Reloj | Emulador Wear OS 5 (Android 14), `emulator-5554`, app Flutter `com.levalerie.levalerie_reloj` |
| Teléfono | Emulador Android 13, `emulator-5556`, app Kotlin con el mismo `applicationId` |
| Servidor | API en la nube (`https://levalerie-api.onrender.com`), datos de demostración |
| Proxy | OWASP ZAP 2.17.1 en Docker, puerto 8090 de la PC |
| Script | `dast_dispositivos.py` (usa `adb`; se puede repetir) |
| Resultado | `dast_dispositivos_resultado.txt` y `capturas/` |

## Pruebas y resultados

| ID | Prueba (MASTG) | Ataque | Reloj | Teléfono |
| --- | --- | --- | --- | --- |
| DM-01 | Componentes exportados (PLATFORM) | Otra app lanza la actividad principal con datos manipulados (`<script>`, `' OR 1=1 --`, cantidad −999999) e invoca el servicio de Wear OS | Cumple: la app ignora los datos y no se cierra | Cumple |
| DM-02 | Almacenamiento local (STORAGE) | Se leen todos los archivos de la app (`run-as`) buscando la contraseña, un JWT o un encabezado `Bearer` | Cumple: el token está cifrado con Android Keystore (`flutter_secure_storage`) | **Hallazgo bajo (H-14)**: el token del backend no se guarda, pero el SDK de Firebase Auth guarda su propia sesión |
| DM-03 | Respaldo (STORAGE) | `bmgr backupnow` intenta respaldar los datos de la app | Cumple: «Backup is not allowed» | Cumple |
| DM-04 | Registros (STORAGE) | Se usa la app (inicio de sesión y consulta) y se revisa todo el logcat | Cumple: sin contraseña ni tokens | Cumple |
| DM-05 | Red (NETWORK) | Se muestrean las conexiones de la app mientras carga datos | Cumple: solo el puerto 443 (HTTPS) | Cumple: solo el puerto 443 |
| DM-06 | Intercepción / MITM (NETWORK) | Todo el tráfico del teléfono pasa por el proxy de ZAP, que presenta su propio certificado | — (*) | Cumple: la app muestra «Sin conexión con el servidor» y no inicia sesión. ZAP registra `certificate_unknown` porque el cliente rechazó su certificado |
| DM-07 | Sesión (AUTH) | Se inicia sesión, se cierra la app a la fuerza y se vuelve a abrir | — (**) | Cumple: pide la contraseña otra vez porque el token vive solo en memoria |

(*) El cliente HTTP de Dart no usa el proxy del sistema, así que la prueba no
aplica igual al reloj. Su protección equivalente es V-08: el reloj solo acepta
servidores `https://` y valida el certificado.

(**) El reloj sí guarda la sesión, porque el panadero no escribe contraseñas
con las manos ocupadas. Se guarda cifrada (DM-02).

**Resumen:** 12 de 12 pruebas sin fallas. Una tiene un hallazgo bajo aceptado
(H-14).

## Falsos positivos encontrados durante las pruebas

La primera ejecución marcó 4 fallas. Al revisarlas:

1. **Contraseña en logcat del teléfono.** La línea era de `adbd` y registraba
   el comando `adb shell input text …` que manda la propia prueba para
   escribir la contraseña. La app no la escribe. El script ahora excluye las
   líneas de `adbd` e informa cuántas fueron.
2. **«Bearer» en los archivos del reloj.** Aparecía dentro del código
   compilado (`kernel_blob.bin`), sin ningún token. Ahora la regla exige
   `Bearer eyJ…`.
3. **Red del teléfono sin muestras** y 4. **error al leer el uid.** Eran fallas
   del script, que consultaba `dumpsys` en paralelo. Se corrigió leyendo el uid
   una sola vez con `pm list packages -U`.

## H-14 — Sesión de Firebase Auth en el almacenamiento de la app (riesgo bajo, aceptado)

- **Qué es:** el SDK de Firebase Auth guarda en
  `shared_prefs/com.google.firebase.auth.api.Store…xml` el token de la sesión
  de Firestore (reportes de falla). Es el funcionamiento normal del SDK, para
  no pedir la contraseña cada vez que se abre la pestaña Reportes.
- **Por qué es bajo:**
  - El archivo está en el almacenamiento privado de la app; otra app no lo
    puede leer sin root.
  - No se respalda (`allowBackup="false"`, DM-03).
  - `run-as`, que se usó en la prueba, solo funciona en compilaciones de
    depuración. En la versión firmada (release) no se puede.
  - Ese token solo da acceso a Firestore. Las reglas del servidor limitan qué
    puede hacer el usuario (Pr 11-12, prueba C-06).
- **Tratamiento:** se acepta y se documenta. En la versión release se puede
  cerrar la sesión de Firebase al salir de la app.

## Observación

Las apps probadas son compilaciones de depuración. Por eso logcat muestra
«The Dart VM service is listening on http://127.0.0.1:…» en el reloj y `run-as`
funciona. Ninguna de las dos cosas existe en una compilación release.
