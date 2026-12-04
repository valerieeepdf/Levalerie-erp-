# Pr8 — Pirámide de pruebas del reloj y el teléfono de producción.
#
#   .\pruebas_dispositivos.ps1 cambio    # en cada cambio de código (~1 min, sin emuladores)
#   .\pruebas_dispositivos.ps1 entrega   # antes de una entrega (emuladores + backend, ~4 min)
#
# «entrega» necesita: el reloj (emulator-5554) y el teléfono (emulator-5556)
# emparejados, el backend en el puerto 3000 y la sesión iniciada en el reloj.
# No usa «gradlew connectedAndroidTest»: el reloj y el teléfono comparten el
# applicationId, así que Gradle instalaría la app del teléfono en el reloj y
# al terminar desinstalaría las dos.
param([ValidateSet("cambio", "entrega")][string]$Modo = "cambio",
      [string]$Reloj = "emulator-5554", [string]$Telefono = "emulator-5556")

$ErrorActionPreference = "Stop"
$raiz = $PSScriptRoot
$adb = Join-Path $env:LOCALAPPDATA "Android\Sdk\platform-tools\adb.exe"
$fallos = @()

function Invoke-Nivel([string]$Nombre, [scriptblock]$Bloque) {
    Write-Host "`n=== $Nombre ===" -ForegroundColor Cyan
    & $Bloque
    if ($LASTEXITCODE -ne 0) { $script:fallos += $Nombre; Write-Host "FALLÓ: $Nombre" -ForegroundColor Red }
}

# ---- Base: unitarias (en cada cambio)
Push-Location "$raiz\telefono"
Invoke-Nivel "Unitarias del teléfono (JUnit)" { .\gradlew.bat testDebugUnitTest --console=plain }
Pop-Location
Push-Location "$raiz\reloj"
Invoke-Nivel "Análisis del reloj (flutter analyze)" { flutter analyze }
Invoke-Nivel "Unitarias del reloj (flutter test)" { flutter test }
Pop-Location

if ($Modo -eq "entrega") {
    # ---- Integración: Recepcion + Room reales, solo en el teléfono
    Push-Location "$raiz\telefono"
    Invoke-Nivel "Compilar APK de la app y de las pruebas" { .\gradlew.bat assembleDebug assembleDebugAndroidTest --console=plain }
    Pop-Location
    & $adb -s $Telefono install -r "$raiz\telefono\app\build\outputs\apk\debug\app-debug.apk" | Out-Null
    & $adb -s $Telefono install -r "$raiz\telefono\app\build\outputs\apk\androidTest\debug\app-debug-androidTest.apk" | Out-Null
    Invoke-Nivel "Integración en el teléfono (Room)" {
        $salida = & $adb -s $Telefono shell am instrument -w -e package com.levalerie.produccion `
            com.levalerie.levalerie_reloj.test/androidx.test.runner.AndroidJUnitRunner
        $salida | Write-Host
        $global:LASTEXITCODE = if ($salida -match "^OK \(") { 0 } else { 1 }
    }

    # ---- E2E: flujo completo reloj ↔ teléfono
    Invoke-Nivel "E2E registro de producción" {
        python "$raiz\telefono\e2e\e2e_registro_produccion.py" --reloj $Reloj --telefono $Telefono
    }
}

Write-Host ""
if ($fallos.Count -eq 0) { Write-Host "Todas las pruebas ($Modo) pasaron." -ForegroundColor Green; exit 0 }
Write-Host ("Fallaron: " + ($fallos -join ", ")) -ForegroundColor Red
exit 1
