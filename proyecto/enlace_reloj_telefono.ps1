# Mantiene enlazado el reloj del emulador (Wear OS) con el teléfono físico.
#
# El emulador llega al teléfono por un puente «adb forward tcp:5601» a través
# del cable USB. Ese puente se pierde sin avisar si se reinicia adb (p. ej. por
# falta de memoria), si el cable parpadea o si se reconecta el teléfono. Este
# script revisa cada pocos segundos y:
#   1. vuelve a crear el puente si no está;
#   2. si el reloj sigue sin enlace un rato, reinicia los servicios de Google
#      del reloj para que vuelva a conectarse (lo que antes se hacía a mano).
# Detecta solo el teléfono conectado por USB (ya no depende del número de serie).
# Uso: dejarlo abierto durante la demo; se detiene con Ctrl+C.

param(
    [int]$Intervalo = 10,     # segundos entre revisiones
    [int]$FallosParaReiniciar = 3
)

$adb = Join-Path $env:LOCALAPPDATA "Android\Sdk\platform-tools\adb.exe"
if (-not (Test-Path $adb)) { Write-Host "No se encontró adb en $adb" -ForegroundColor Red; exit 1 }

function Escribir([string]$texto, [string]$color = "Gray") {
    Write-Host ("[{0:HH:mm:ss}] {1}" -f (Get-Date), $texto) -ForegroundColor $color
}

function Dispositivos {
    & $adb devices 2>$null | Select-Object -Skip 1 |
        Where-Object { $_ -match '^(\S+)\s+device$' } | ForEach-Object { ($_ -split '\s+')[0] }
}

$estado = ""
$fallos = 0
Escribir "Vigilando el enlace reloj <-> teléfono (Ctrl+C para salir)..." Cyan

while ($true) {
    & $adb start-server 2>$null | Out-Null
    $lista = @(Dispositivos)
    $reloj = $lista | Where-Object { $_ -like "emulator-*" } | Select-Object -First 1
    $telefono = $lista | Where-Object { $_ -notlike "emulator-*" } | Select-Object -First 1

    if (-not $telefono) {
        if ($estado -ne "sin-telefono") { Escribir "Teléfono no detectado: conéctalo por USB con la depuración activa." Yellow }
        $estado = "sin-telefono"; Start-Sleep $Intervalo; continue
    }
    if (-not $reloj) {
        if ($estado -ne "sin-reloj") { Escribir "El reloj del emulador no está encendido (archivo 3)." Yellow }
        $estado = "sin-reloj"; Start-Sleep $Intervalo; continue
    }

    # 1) Puente USB
    $recreado = $false
    $puentes = & $adb -s $telefono forward --list 2>$null
    if (-not ($puentes -match 'tcp:5601 tcp:5601')) {
        & $adb -s $telefono forward tcp:5601 tcp:5601 2>$null | Out-Null
        Escribir "Puente USB recreado con el teléfono $telefono." Cyan
        $recreado = $true
    }

    # 2) ¿El reloj ve al teléfono?
    $linea = & $adb -s $reloj shell dumpsys activity service WearableService 2>$null |
        Select-String 'connected out of' | Select-Object -First 1
    if ("$linea" -match '\b[1-9]\d* connected out of') {
        if ($estado -ne "enlazado") { Escribir "Reloj y teléfono ENLAZADOS." Green }
        $estado = "enlazado"; $fallos = 0
    } else {
        if ($estado -ne "sin-enlace") { Escribir "Sin enlace; esperando a que se reconecte..." Yellow }
        $estado = "sin-enlace"; $fallos++
        # Si el puente se acaba de rehacer, el reloj no se reconecta solo:
        # se reactiva de inmediato en lugar de esperar varias revisiones.
        if ($recreado -or $fallos -ge $FallosParaReiniciar) {
            Escribir "Reiniciando los servicios de Google del reloj para reconectar..." Magenta
            & $adb -s $reloj shell am force-stop com.google.android.gms 2>$null | Out-Null
            $fallos = -3   # da ~1 minuto para reconectar antes de volver a intentarlo
        }
    }
    Start-Sleep $Intervalo
}
