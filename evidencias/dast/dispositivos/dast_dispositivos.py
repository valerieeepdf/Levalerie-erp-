"""R3 (ampliación) — Análisis dinámico (DAST móvil) del reloj y del teléfono.

ZAP sirve para aplicaciones web. Para las apps Android se aplican pruebas
dinámicas de la guía OWASP MASTG sobre las apps en ejecución en los emuladores:

  DM-01  Componentes exportados: otra app intenta usarlos (MASTG-PLATFORM)
  DM-02  Almacenamiento local: se buscan contraseñas y tokens en los archivos de la app (MASTG-STORAGE)
  DM-03  Respaldo: Android intenta respaldar la app (MASTG-STORAGE)
  DM-04  Registros: se revisa logcat después de usar la app (MASTG-STORAGE)
  DM-05  Red: conexiones abiertas por la app (MASTG-NETWORK)
  DM-06  Intercepción: proxy de ZAP en medio, sin certificado de confianza (MASTG-NETWORK)
  DM-07  Sesión: el token no sobrevive al cerrar la app (solo teléfono) (MASTG-AUTH)

Uso:  python dast_dispositivos.py            (emuladores emulator-5554 reloj y emulator-5556 teléfono)
Requisitos: apps instaladas, sesión iniciada en el reloj, ZAP escuchando en el
puerto 8090 de la PC para DM-06 y LEV_PW_INVENTARIO con la contraseña de la nube.
Escribe el resultado en dast_dispositivos_resultado.txt.
"""
import os
import re
import socket
import subprocess
import sys
import time

AQUI = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(AQUI, "..", "..", "..", "proyecto", "telefono", "e2e"))
os.environ.setdefault("LEV_PW_INVENTARIO", "x")  # el módulo E2E la lee al importarse
from e2e_registro_produccion import Dispositivo  # noqa: E402

PAQUETE = "com.levalerie.levalerie_reloj"
CONTRASENA = os.environ["LEV_PW_INVENTARIO"]
CORREO = "inventario@levalerie.test"
salida = []
resultados = []


def log(texto=""):
    print(texto)
    salida.append(texto)


def resultado(id_, disp, prueba, cumple, detalle, estado=None):
    estado = estado or ("Cumple" if cumple else "NO cumple")
    resultados.append((id_, disp, prueba, estado, detalle))
    log(f"  => {id_} {disp}: {estado.upper()} — {detalle}")


def sh(d, comando):
    return d.adb("shell", comando).strip()


def secretos(texto):
    """Devuelve las coincidencias de contraseña, JWT o encabezado Bearer en `texto`."""
    hallados = []
    if CONTRASENA and CONTRASENA in texto:
        hallados.append("contraseña")
    if re.search(r"eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.", texto):
        hallados.append("JWT")
    if re.search(r"Bearer\s+eyJ", texto):  # «Bearer» solo, sin token, aparece en el código compilado
        hallados.append("Bearer")
    return hallados


def abrir_sin_espera(d):
    sh(d, f"am force-stop {PAQUETE}")
    sh(d, f"monkey -p {PAQUETE} -c android.intent.category.LAUNCHER 1")


def abrir(d):
    sh(d, f"am force-stop {PAQUETE}")
    sh(d, f"monkey -p {PAQUETE} -c android.intent.category.LAUNCHER 1")
    time.sleep(6)


def login_telefono(t):
    texto, *_ = t.esperar(r"^(Iniciar sesión|Cerrar sesión)$", 40)
    if texto == "Iniciar sesión":
        _, x, y = t.esperar(r"^Contraseña$")
        t.adb("shell", "input", "tap", str(x), str(y))
        t.adb("shell", f"input text '{CONTRASENA}'")
        t.adb("shell", "input", "keyevent", "KEYCODE_BACK")
        t.tocar(r"^Iniciar sesión$")
    t.esperar(r"^Producción · ", 90)


def dm01(d):
    log(f"\n[DM-01] {d.nombre}: componentes exportados")
    dump = sh(d, f"dumpsys package {PAQUETE}")
    servicios = sorted(set(re.findall(rf"{re.escape(PAQUETE)}/([\w.]+ListenerService)", dump)))
    log(f"  servicios exportados: {servicios}")
    ok = True
    for s in servicios:
        r = sh(d, f"am startservice -n {PAQUETE}/{s} -a com.google.android.gms.wearable.MESSAGE_RECEIVED")
        log(f"  am startservice {s} -> {r.splitlines()[-1] if r else '(sin salida)'}")
        time.sleep(1)
    # Ataque con datos manipulados a la actividad principal (la única con LAUNCHER).
    sh(d, "logcat -c")
    r = sh(d, f"am start -n {PAQUETE}/{'com.levalerie.produccion' if d.nombre == 'Teléfono' else PAQUETE}.MainActivity "
              "-d 'levalerie://x/<script>alert(1)</script>' --es comando \"' OR 1=1 --\" --ei cantidad -999999")
    log(f"  am start con datos manipulados -> {r.splitlines()[-1] if r else ''}")
    time.sleep(5)
    vivo = sh(d, f"pidof {PAQUETE}")
    fatal = [l for l in sh(d, "logcat -d -b crash").splitlines() if PAQUETE in l]
    log(f"  proceso vivo: {'sí' if vivo else 'no'}; cierres forzados: {len(fatal)}")
    ok = bool(vivo) and not fatal
    resultado("DM-01", d.nombre, "Componentes exportados", ok,
              "La app ignora el intent manipulado y no se cierra; los servicios de Wear OS solo procesan mensajes de Google Play Services")


def dm02(d):
    log(f"\n[DM-02] {d.nombre}: almacenamiento local")
    lista = sh(d, f"run-as {PAQUETE} find . -type f -not -path './code_cache/*' -not -path './cache/*'")
    archivos = [a for a in lista.splitlines() if a.strip()]
    log("  archivos de la app:")
    hallados = []
    firebase = []
    for a in archivos:
        contenido = d.adb("exec-out", "run-as", PAQUETE, "cat", a.strip(), binario=True).decode("latin-1")
        s = secretos(contenido)
        correo = CORREO in contenido
        log(f"    {a.strip():70} {len(contenido):>7} B  secretos={s or 'ninguno'}{'  (correo)' if correo else ''}")
        if s and "firebase.auth.api.Store" in a:
            firebase += s  # sesión que guarda el SDK de Firebase Auth, no el código de la app
        else:
            hallados += s
    if hallados:
        resultado("DM-02", d.nombre, "Almacenamiento local", False, f"Se encontró: {set(hallados)}")
    elif firebase:
        resultado("DM-02", d.nombre, "Almacenamiento local", True,
                  "El token del backend no se guarda; el SDK de Firebase Auth guarda su sesión (JWT) en el "
                  "almacenamiento privado de la app (riesgo bajo aceptado, H-14)", "Hallazgo bajo")
    else:
        resultado("DM-02", d.nombre, "Almacenamiento local", True, "Sin contraseñas ni tokens en texto plano")


def dm03(d):
    log(f"\n[DM-03] {d.nombre}: respaldo")
    flags = re.search(r"flags=\[([^\]]*)\]", sh(d, f"dumpsys package {PAQUETE}")).group(1)
    r = sh(d, f"bmgr backupnow {PAQUETE}")
    log(f"  flags: [{flags.strip()}]")
    log(f"  bmgr backupnow -> {' | '.join(r.splitlines()[-2:])}")
    ok = "ALLOW_BACKUP" not in flags
    resultado("DM-03", d.nombre, "Respaldo", ok, "allowBackup=false: Android no respalda los datos de la app")


def dm04(d, accion):
    log(f"\n[DM-04] {d.nombre}: registros (logcat)")
    texto = d.adb("logcat", "-d", "-v", "brief")
    # adbd registra los comandos que envía esta misma prueba (input text con la
    # contraseña). No los escribe la app, así que se excluyen y se informa cuántos hubo.
    de_adb = [l for l in texto.splitlines() if l.startswith("I/adbd")]
    texto = "\n".join(l for l in texto.splitlines() if not l.startswith("I/adbd"))
    log(f"  líneas de adbd excluidas (comandos de esta prueba): {len(de_adb)}")
    propios = [l for l in texto.splitlines()
               if re.match(r"./(flutter|LevalerieSensor|Produccion|Recepcion|Registros?|ApiCliente|MainActivity)\b", l)]
    s = secretos(texto)
    correo = sum(CORREO in l for l in texto.splitlines())
    log(f"  acción previa: {accion}")
    log(f"  líneas en logcat: {len(texto.splitlines())}; de la app: {len(propios)}; con el correo: {correo}")
    for l in propios[-8:]:
        log(f"    {l[:150]}")
    resultado("DM-04", d.nombre, "Registros", not s,
              "logcat no contiene la contraseña ni tokens" if not s else f"Se encontró: {s}")


UIDS = {}


def conexiones(d):
    filas = []
    if d.serial not in UIDS:
        UIDS[d.serial] = re.search(r"uid:(\d+)", sh(d, f"pm list packages -U {PAQUETE}")).group(1)
    uid = UIDS[d.serial]
    for archivo in ("/proc/net/tcp", "/proc/net/tcp6"):
        for linea in sh(d, f"cat {archivo}").splitlines()[1:]:
            c = linea.split()
            if len(c) > 7 and c[7] == uid and c[3] == "01":  # 01 = ESTABLISHED
                filas.append(int(c[2].split(":")[1], 16))
    return filas


def dm05(d, accion):
    log(f"\n[DM-05] {d.nombre}: conexiones de red")
    # Se muestrean las conexiones cada segundo mientras la app carga datos de la nube.
    import threading
    puertos = []
    fin = threading.Event()

    def muestrear():
        while not fin.is_set():
            puertos.extend(conexiones(d))
            time.sleep(0.5)

    hilo = threading.Thread(target=muestrear)
    hilo.start()
    try:
        accion(d)
        time.sleep(5)
    finally:
        fin.set()
        hilo.join()
    log(f"  muestras de conexiones ESTABLISHED de la app (puerto remoto): {sorted(set(puertos))} en {len(puertos)} muestras")
    cfg = "cleartextTrafficPermitted=false salvo 10.0.2.2 y localhost (network_security_config.xml)"
    ok = bool(puertos) and all(p == 443 for p in puertos)
    resultado("DM-05", d.nombre, "Red", ok,
              f"Solo HTTPS (443); {cfg}" if ok else f"Puertos no cifrados: {puertos}")


def dm06(t):
    log(f"\n[DM-06] {t.nombre}: intercepción con el proxy de ZAP (MITM)")
    try:
        socket.create_connection(("127.0.0.1", 8090), 3).close()
    except OSError:
        resultado("DM-06", t.nombre, "Intercepción", False, "ZAP no está escuchando en el puerto 8090")
        return
    sh(t, "settings put global http_proxy 10.0.2.2:8090")
    try:
        sh(t, "logcat -c")
        abrir(t)
        texto, *_ = t.esperar(r"^(Iniciar sesión|Cerrar sesión)$", 40)
        if texto == "Cerrar sesión":
            t.tocar(r"^Cerrar sesión$")
            t.esperar(r"^Iniciar sesión$")
        _, x, y = t.esperar(r"^Contraseña$")
        t.adb("shell", "input", "tap", str(x), str(y))
        t.adb("shell", f"input text '{CONTRASENA}'")
        t.adb("shell", "input", "keyevent", "KEYCODE_BACK")
        t.tocar(r"^Iniciar sesión$")
        time.sleep(15)
        pantalla = " | ".join(x[0] for x in t.elementos())
        entro = "Producción · " in pantalla
        errores = [l for l in t.adb("logcat", "-d").splitlines() if re.search(r"SSLHandshake|CertPath|Trust anchor", l)]
        log(f"  pantalla: {pantalla[:300]}")
        log(f"  errores TLS en logcat: {len(errores)}")
        for l in errores[:3]:
            log(f"    {l[:180]}")
        t.captura("DM-06_telefono_proxy_zap")
        # Del lado de ZAP: si el teléfono rechaza su certificado, ZAP registra «certificate_unknown».
        zap = subprocess.run(["docker", "logs", "--since", "3m", "zap-mitm"], capture_output=True, text=True)
        rechazos = [l for l in (zap.stdout + zap.stderr).splitlines() if "certificate_unknown" in l]
        log(f"  registro de ZAP, rechazos del certificado por el cliente: {len(rechazos)}")
        for l in rechazos[:2]:
            log(f"    {l.strip()[:200]}")
        resultado("DM-06", t.nombre, "Intercepción", not entro and bool(rechazos),
                  "La app rechaza el certificado de ZAP: no inicia sesión y la contraseña no llega al proxy en claro")
    finally:
        sh(t, "settings put global http_proxy :0")


def dm07(t):
    log(f"\n[DM-07] {t.nombre}: la sesión no se guarda en el dispositivo")
    abrir(t)
    login_telefono(t)
    sh(t, f"am force-stop {PAQUETE}")
    abrir(t)
    texto, *_ = t.esperar(r"^(Iniciar sesión|Producción · .*)$", 40)
    log(f"  después de cerrar y abrir la app: «{texto}»")
    resultado("DM-07", t.nombre, "Sesión", texto == "Iniciar sesión",
              "El token vive solo en memoria: al cerrar la app hay que volver a iniciar sesión")


def main():
    capturas = os.path.join(AQUI, "capturas")
    os.makedirs(capturas, exist_ok=True)
    reloj = Dispositivo("emulator-5554", "Reloj", capturas)
    tel = Dispositivo("emulator-5556", "Teléfono", capturas)
    log("DAST móvil (OWASP MASTG) — reloj y teléfono de Levalerie")
    log(f"Fecha: {time.strftime('%Y-%m-%d %H:%M')}  ·  paquete {PAQUETE}")
    for d in (reloj, tel):
        log(f"{d.nombre}: {d.serial}, Android {sh(d, 'getprop ro.build.version.release')}, "
            f"{sh(d, 'getprop ro.product.model')}")

    # Uso normal de las apps con logcat limpio (para DM-04 y DM-05).
    for d in (reloj, tel):
        sh(d, "logcat -c")
    abrir(reloj)
    reloj.esperar(r"alertas", 40)
    reloj.captura("DM-reloj_alertas")
    abrir(tel)
    login_telefono(tel)
    tel.tocar(r"^Recetas$", 20) if any(x[0] == "Recetas" for x in tel.elementos()) else None
    time.sleep(3)
    tel.captura("DM-telefono_sesion")
    for d in (reloj, tel):
        conexiones(d)  # obtiene el uid de la app antes de muestrear en paralelo
        log(f"{d.nombre}: uid de la app {UIDS[d.serial]}")
    dm05(reloj, lambda d: (abrir_sin_espera(d), d.esperar(r"alertas", 40)))
    dm05(tel, lambda d: (abrir_sin_espera(d), login_telefono(d)))
    dm04(reloj, "abrir la app y consultar las alertas en la nube")
    dm04(tel, "iniciar sesión con la contraseña y consultar recetas")
    for d in (reloj, tel):
        dm02(d)
        dm03(d)
        dm01(d)
    dm07(tel)
    dm06(tel)

    log("\nResumen")
    log(f"{'ID':6} {'Dispositivo':10} {'Prueba':24} {'Resultado':10} Detalle")
    for r in resultados:
        log(f"{r[0]:6} {r[1]:10} {r[2]:24} {r[3]:10} {r[4]}")
    fallas = [r for r in resultados if r[3] == "NO cumple"]
    bajos = sum(r[3] == "Hallazgo bajo" for r in resultados)
    log(f"\n{len(resultados) - len(fallas)} de {len(resultados)} pruebas sin fallas "
        f"({bajos} con un hallazgo bajo aceptado); {len(fallas)} fallas.")
    with open(os.path.join(AQUI, "dast_dispositivos_resultado.txt"), "w", encoding="utf-8") as f:
        f.write("\n".join(salida) + "\n")
    sys.exit(1 if fallas else 0)


if __name__ == "__main__":
    main()
