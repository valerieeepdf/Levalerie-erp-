package com.levalerie.levalerie_reloj.produccion

import android.content.Context
import android.os.Build
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import android.util.Log
import com.google.android.gms.wearable.MessageEvent
import com.google.android.gms.wearable.Wearable
import com.google.android.gms.wearable.WearableListenerService

/**
 * Pr5, Actividad 3 — Recibe las órdenes del teléfono de producción y responde.
 * Android lo arranca aunque la app del reloj esté cerrada.
 */
class ProduccionListenerService : WearableListenerService() {

    override fun onMessageReceived(evento: MessageEvent) {
        // Pr6: el teléfono ya procesó un registro → deja de estar pendiente.
        if (evento.path == Protocolo.RUTA_PROCESADO) {
            val resultado = Registros.confirmarProcesado(applicationContext, String(evento.data, Charsets.UTF_8))
            vibrar(if (resultado == "GUARDADO") longArrayOf(0, 250) else longArrayOf(0, 120, 100, 120))
            return
        }

        // Pr7, DEF-02: el teléfono pregunta si el reloj sigue respondiendo.
        if (evento.path == Protocolo.RUTA_PING) {
            Wearable.getMessageClient(this).sendMessage(evento.sourceNodeId, Protocolo.RUTA_PONG, evento.data)
            return
        }
        // 1. Identificar la ruta del mensaje.
        if (evento.path != Protocolo.RUTA_COMANDO) {
            Log.w(TAG, "Ruta desconocida: ${evento.path}")
            return
        }
        // V-06: el registro de depuración no guarda el contenido del comando.
        Log.i(TAG, "Comando recibido (${evento.data.size} bytes)")

        // 2 a 4. Leer y validar el comando, y actualizar el estado.
        val respuesta = Produccion.procesar(applicationContext, evento.data)

        // El panadero tiene las manos ocupadas: el reloj vibra con cada orden.
        vibrar(if (respuesta.aceptado) longArrayOf(0, 250) else longArrayOf(0, 120, 100, 120))

        // 5. Enviar la respuesta al teléfono que mandó el comando.
        Wearable.getMessageClient(this)
            .sendMessage(evento.sourceNodeId, Protocolo.RUTA_RESPUESTA, respuesta.aBytes())
            .addOnSuccessListener { Log.i(TAG, "Respuesta enviada (aceptado: ${respuesta.aceptado})") }
            .addOnFailureListener { Log.e(TAG, "No se pudo enviar la respuesta", it) }
    }

    private fun vibrar(patron: LongArray) {
        val vibrator = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            (getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as VibratorManager).defaultVibrator
        } else {
            @Suppress("DEPRECATION")
            getSystemService(Context.VIBRATOR_SERVICE) as Vibrator
        }
        vibrator.vibrate(VibrationEffect.createWaveform(patron, -1))
    }

    companion object {
        private const val TAG = "LevalerieProduccion"
    }
}
