package com.levalerie.levalerie_reloj

import android.os.Build
import android.os.Handler
import android.os.Looper
import android.view.InputDevice
import android.view.MotionEvent
import android.view.ViewConfiguration
import com.levalerie.levalerie_reloj.produccion.Produccion
import com.levalerie.levalerie_reloj.produccion.Registros
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel

// El canal de notificaciones TaskAlert (Pr4) vive en el plugin local
// packages/task_alert (TaskAlertPlugin.kt) para que funcione tanto con la app
// abierta como desde la tarea de segundo plano de WorkManager.
class MainActivity : FlutterActivity() {

    private var rotary: MethodChannel? = null
    private var produccion: MethodChannel? = null
    private val principal = Handler(Looper.getMainLooper())

    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)
        val messenger = flutterEngine.dartExecutor.binaryMessenger
        rotary = MethodChannel(messenger, "com.levalerie/rotary")

        // Pr5 y Pr6: puente entre la pantalla de Producción (Dart) y el
        // estado/registros que maneja Kotlin con Wearable Data Layer.
        produccion = MethodChannel(messenger, "com.levalerie/produccion").also { canal ->
            canal.setMethodCallHandler { call, result ->
                when (call.method) {
                    "estado" -> result.success(Produccion.info(applicationContext))
                    "registrar" -> {
                        val piezas = call.argument<Int>("piezas") ?: 0
                        val merma = call.argument<Int>("merma") ?: 0
                        Registros.registrar(applicationContext, piezas, merma) { r -> responder(result, r) }
                    }
                    "reenviarUltimo" -> Registros.reenviarUltimo(applicationContext) { r -> responder(result, r) }
                    "pendientes" -> Registros.pendientes(applicationContext) { lista ->
                        principal.post { result.success(lista) }
                    }
                    else -> result.notImplemented()
                }
            }
        }
        // Avisa a Dart cuando llega un comando del teléfono con la app abierta.
        Produccion.alCambiar = {
            principal.post { produccion?.invokeMethod("cambio", Produccion.info(applicationContext)) }
        }
    }

    private fun responder(result: MethodChannel.Result, r: Result<String>) {
        principal.post {
            r.onSuccess { result.success(it) }
                .onFailure { result.error("registro", it.message ?: it.toString(), null) }
        }
    }

    override fun cleanUpFlutterEngine(flutterEngine: FlutterEngine) {
        Produccion.alCambiar = null
        super.cleanUpFlutterEngine(flutterEngine)
    }

    /**
     * Pr1 — Interacción propia del reloj: la corona/bisel giratorio de Wear OS
     * llega como un evento del "rotary encoder" que Flutter no convierte en
     * desplazamiento. Se reenvía a Dart (RotaryScroll) en píxeles lógicos para
     * desplazar la lista sin tapar la pantalla con el dedo.
     */
    override fun onGenericMotionEvent(event: MotionEvent): Boolean {
        if (event.action == MotionEvent.ACTION_SCROLL &&
            event.isFromSource(InputDevice.SOURCE_ROTARY_ENCODER)
        ) {
            val factor = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                ViewConfiguration.get(this).scaledVerticalScrollFactor
            } else {
                64f * resources.displayMetrics.density
            }
            val pixels = -event.getAxisValue(MotionEvent.AXIS_SCROLL) * factor
            rotary?.invokeMethod("scroll", (pixels / resources.displayMetrics.density).toDouble())
            return true
        }
        return super.onGenericMotionEvent(event)
    }
}
