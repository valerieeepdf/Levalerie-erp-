"""Pr8 — Prueba E2E automatizada del flujo crítico reloj ↔ teléfono.

Flujo: el encargado inicia sesión en el teléfono, inicia y finaliza la
producción de «Conchas 03881»; el panadero registra 8 piezas y 1 de merma en el
reloj; el teléfono valida el registro, lo guarda en Room y aparece en el
Historial; al cerrar y reabrir la app el registro sigue ahí.

Requisitos: emuladores emparejados (reloj y teléfono) con las apps instaladas,
backend en el puerto 3000 con los datos de prueba, sesión iniciada en el reloj.

Uso:  python e2e_registro_produccion.py [--reloj emulator-5554] [--telefono emulator-5556] [--capturas DIR]
Sale con código 0 si todos los pasos pasan y 1 si alguno falla.
"""
import argparse
import os
import re
import subprocess
import sys
import time
import xml.etree.ElementTree as ET

ADB = os.path.join(os.environ.get("LOCALAPPDATA", ""), "Android", "Sdk", "platform-tools", "adb.exe")
PAQUETE = "com.levalerie.levalerie_reloj"
ACTIVIDAD_TELEFONO = f"{PAQUETE}/com.levalerie.produccion.MainActivity"
RECETA = "Conchas 03881"
def _contrasena_inventario():
    """Pr 11-12: la contraseña ya no está en el código. Se toma de LEV_PW_INVENTARIO o de
    backend/.env (SEED_PW_INVENTARIO), el mismo archivo que usa prisma/seed.ts."""
    if os.environ.get("LEV_PW_INVENTARIO"):
        return os.environ["LEV_PW_INVENTARIO"]
    env = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "backend", ".env")
    with open(env, encoding="utf-8") as f:
        for linea in f:
            if linea.startswith("SEED_PW_INVENTARIO="):
                return linea.split("=", 1)[1].strip()
    sys.exit("Falta SEED_PW_INVENTARIO en backend/.env o LEV_PW_INVENTARIO en el entorno")


CONTRASENA = _contrasena_inventario()


class Dispositivo:
    def __init__(self, serial, nombre, capturas):
        self.serial, self.nombre, self.capturas = serial, nombre, capturas

    def adb(self, *args, binario=False):
        r = subprocess.run([ADB, "-s", self.serial, *args], capture_output=True, timeout=60)
        return r.stdout if binario else r.stdout.decode("utf-8", "replace")

    def elementos(self):
        self.adb("shell", "rm", "-f", "/sdcard/e2e.xml")
        self.adb("shell", "uiautomator", "dump", "/sdcard/e2e.xml")
        xml = self.adb("exec-out", "cat", "/sdcard/e2e.xml")
        xml = xml[xml.find("<?xml"):]
        try:
            raiz = ET.fromstring(xml)
        except ET.ParseError:
            # Mientras una pantalla se está dibujando, uiautomator puede devolver
            # un XML incompleto: se trata como «todavía no hay elementos» y
            # esperar() vuelve a intentar.
            return []
        salida = []
        for n in raiz.iter("node"):
            texto = n.get("text") or n.get("content-desc") or ""
            m = re.findall(r"\d+", n.get("bounds", ""))
            if texto and m:
                x1, y1, x2, y2 = map(int, m)
                salida.append((texto, (x1 + x2) // 2, (y1 + y2) // 2))
        return salida

    def esperar(self, patron, segundos=20):
        """Espera a que aparezca un texto que cumpla `patron` (regex) y lo devuelve."""
        limite = time.time() + segundos
        while time.time() < limite:
            for texto, x, y in self.elementos():
                if re.search(patron, texto):
                    return texto, x, y
            time.sleep(1)
        raise AssertionError(f"{self.nombre}: no apareció /{patron}/ en {segundos} s")

    def tocar(self, patron, segundos=20):
        texto, x, y = self.esperar(patron, segundos)
        self.adb("shell", "input", "tap", str(x), str(y))
        time.sleep(0.8)
        return texto

    def deslizar_arriba(self):
        self.adb("shell", "input", "swipe", "227", "400", "227", "100")
        time.sleep(0.8)

    def captura(self, nombre):
        if self.capturas:
            time.sleep(0.5)
            with open(os.path.join(self.capturas, nombre + ".png"), "wb") as f:
                f.write(self.adb("exec-out", "screencap", "-p", binario=True))


def contar_historial(tel):
    tel.tocar(r"^Historial$")
    texto, *_ = tel.esperar(r"^\d+ registros · \d+ piezas · \d+ de merma$")
    registros, piezas, merma = map(int, re.findall(r"\d+", texto))
    return registros, piezas, merma


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--reloj", default="emulator-5554")
    ap.add_argument("--telefono", default="emulator-5556")
    ap.add_argument("--capturas", default="")
    a = ap.parse_args()
    if a.capturas:
        os.makedirs(a.capturas, exist_ok=True)
    reloj = Dispositivo(a.reloj, "Reloj", a.capturas)
    tel = Dispositivo(a.telefono, "Teléfono", a.capturas)

    pasos = []

    def paso(n, descripcion, funcion):
        inicio = time.time()
        try:
            detalle = funcion() or ""
            pasos.append((n, descripcion, "PASÓ", detalle))
            print(f"[PASÓ] {n}. {descripcion} ({time.time() - inicio:.1f} s) {detalle}")
        except Exception as e:  # noqa: BLE001 - se reporta cualquier fallo del paso
            pasos.append((n, descripcion, "FALLÓ", str(e)))
            print(f"[FALLÓ] {n}. {descripcion}: {e}")
            tel.captura(f"fallo_paso{n}_telefono")
            reloj.captura(f"fallo_paso{n}_reloj")
            raise

    estado = {}

    def abrir_telefono():
        """Abre la app del teléfono desde cero. El token JWT vive solo en memoria
        (ApiCliente.kt), así que después de cerrarla siempre pide la contraseña."""
        tel.adb("shell", "am", "force-stop", PAQUETE)
        tel.adb("shell", "am", "start", "-n", ACTIVIDAD_TELEFONO)
        texto, *_ = tel.esperar(r"^(Iniciar sesión|Cerrar sesión)$")
        if texto == "Iniciar sesión":
            _, x, y = tel.esperar(r"^Contraseña$")
            tel.adb("shell", "input", "tap", str(x), str(y))
            tel.adb("shell", f"input text '{CONTRASENA}'")
            tel.adb("shell", "input", "keyevent", "KEYCODE_BACK")
            tel.tocar(r"^Iniciar sesión$")
        # Rediseño (3 dic 2026): el encabezado dice «Producción · <usuario>».
        tel.esperar(r"^Producción · Encargado de Inventario$")

    def p1():
        # Punto de partida fijo: las dos apps se abren desde cero.
        reloj.adb("shell", "am", "force-stop", PAQUETE)
        reloj.adb("shell", "monkey", "-p", PAQUETE, "-c", "android.intent.category.LAUNCHER", "1")
        reloj.esperar(r"alertas")
        abrir_telefono()
        tel.esperar(r"^Reloj conectado$")
        tel.captura("01_telefono_sesion")
        return "sesión de INVENTARIO y reloj conectado"

    def p2():
        estado["antes"] = contar_historial(tel)
        tel.captura("02_historial_antes")
        return "historial inicial: %d registros · %d piezas · %d de merma" % estado["antes"]

    def p3():
        tel.tocar(r"^Producción$")
        tel.tocar(re.escape(RECETA))
        tel.tocar(r"^Iniciar producción$")
        reloj.esperar(r"^Iniciar · Producción iniciada$")  # rediseño: «Comando · mensaje»
        tel.adb("shell", "input", "swipe", "540", "1800", "540", "900")  # la respuesta queda abajo
        tel.esperar(r"^Comando procesado: En curso$")
        reloj.captura("03_reloj_en_curso")
        return "el reloj inicia la producción y el teléfono recibe «Comando procesado: En curso»"

    def p4():
        time.sleep(3)  # que la producción dure unos segundos
        tel.tocar(r"^Finalizar producción$")
        reloj.esperar(r"^Finalizar · Producción finalizada$")
        reloj.deslizar_arriba()
        reloj.tocar(r"^Registrar producción$")
        reloj.esperar(r"^Piezas buenas")
        return "el reloj abre la captura del registro"

    def p5():
        # 10 piezas por omisión: −2 → 8. Merma 0: +1 → 1.
        _, x, y = reloj.esperar(r"^Piezas buenas")
        restar = [e for e in reloj.elementos() if e[0].startswith("Restar")]
        sumar = [e for e in reloj.elementos() if e[0].startswith("Sumar")]
        for _ in range(2):
            reloj.adb("shell", "input", "tap", str(restar[0][1]), str(restar[0][2]))
            time.sleep(0.4)
        reloj.adb("shell", "input", "tap", str(sumar[1][1]), str(sumar[1][2]))
        reloj.esperar(r"^Piezas buenas\n8$")
        reloj.esperar(r"^Merma\n1$")
        reloj.captura("04_reloj_captura_8_1")
        reloj.tocar(r"^Enviar$")
        texto, *_ = reloj.esperar(r"Registro guardado", 30)
        reloj.captura("05_reloj_registro_guardado")
        return "el reloj recibe «Registro guardado» del teléfono"

    def p6():
        antes = estado["antes"]
        despues = contar_historial(tel)
        esperado = (antes[0] + 1, antes[1] + 8, antes[2] + 1)
        assert despues == esperado, f"historial {despues}, se esperaba {esperado}"
        tel.esperar(re.escape(RECETA))
        tel.esperar(r"^8 piezas · 1 de merma")
        tel.captura("06_historial_despues")
        return "historial: %d registros · %d piezas · %d de merma" % despues

    def p7():
        abrir_telefono()
        despues = contar_historial(tel)
        assert despues[0] == estado["antes"][0] + 1, f"tras reabrir hay {despues[0]} registros"
        tel.captura("07_historial_tras_reabrir")
        return "el registro sigue en Room al reabrir la app"

    try:
        paso(1, "Abrir las apps e iniciar sesión en el teléfono", p1)
        paso(2, "Leer el historial inicial", p2)
        paso(3, f"Iniciar la producción de {RECETA} desde el teléfono", p3)
        paso(4, "Finalizar la producción y abrir el registro en el reloj", p4)
        paso(5, "Capturar 8 piezas y 1 de merma en el reloj y enviar", p5)
        paso(6, "Comprobar el registro en el historial del teléfono", p6)
        paso(7, "Cerrar y reabrir la app: el registro persiste", p7)
    except Exception:  # noqa: BLE001
        pass
    ok = len(pasos) == 7 and all(p[2] == "PASÓ" for p in pasos)
    print(f"\nResultado E2E: {'PASÓ' if ok else 'FALLÓ'} ({sum(p[2] == 'PASÓ' for p in pasos)}/7 pasos)")
    sys.exit(0 if ok else 1)


if __name__ == "__main__":
    main()
