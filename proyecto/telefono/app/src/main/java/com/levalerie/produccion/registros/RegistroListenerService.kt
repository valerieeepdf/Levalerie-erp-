package com.levalerie.produccion.registros

import android.util.Log
import com.google.android.gms.tasks.Tasks
import com.google.android.gms.wearable.DataEvent
import com.google.android.gms.wearable.DataEventBuffer
import com.google.android.gms.wearable.DataMapItem
import com.google.android.gms.wearable.Wearable
import com.google.android.gms.wearable.WearableListenerService
import com.levalerie.produccion.Protocolo
import org.json.JSONObject

/**
 * Pr6 — Recibe los registros que el reloj publica con DataClient.
 *
 * Si el enlace con el reloj se interrumpe, el DataItem se queda guardado en el
 * reloj y Wear OS lo sincroniza al reconectar; entonces Android llama a este
 * servicio (aunque la app esté cerrada) y el registro se procesa normalmente.
 * Una vez procesado se avisa al reloj (RUTA_PROCESADO) para que borre el
 * DataItem: así el reloj sabe que ya no está pendiente.
 */
class RegistroListenerService : WearableListenerService() {

    override fun onDataChanged(eventos: DataEventBuffer) {
        val messageClient = Wearable.getMessageClient(this)
        for (evento in eventos) {
            val item = evento.dataItem
            if (evento.type != DataEvent.TYPE_CHANGED) continue
            if (item.uri.path?.startsWith(Protocolo.RUTA_REGISTRO) != true) continue

            // 1. Recuperar el registro recibido.
            val json = DataMapItem.fromDataItem(item).dataMap.getString("registro")
            if (json == null) {
                Log.w(TAG, "DataItem sin registro: ${item.uri}")
                continue
            }
            val resultado = Recepcion.procesar(applicationContext, json)

            // Ya procesado (guardado, duplicado o rechazado): se avisa al reloj
            // con el resultado, para que lo muestre y borre su DataItem.
            val id = item.uri.lastPathSegment ?: continue
            val reloj = item.uri.host ?: continue
            val aviso = JSONObject()
                .put("id", id)
                .put("resultado", resultado.tipo.name)
                .put("titulo", resultado.titulo)
                .put("detalle", resultado.detalle)
            try {
                Tasks.await(messageClient.sendMessage(reloj, Protocolo.RUTA_PROCESADO, aviso.toString().toByteArray()))
            } catch (e: Exception) {
                // Si no llega, el registro sigue como pendiente en el reloj;
                // si se reenvía, el teléfono lo detecta como duplicado.
                Log.w(TAG, "No se pudo confirmar $id al reloj", e)
            }
        }
    }

    companion object {
        private const val TAG = "LevalerieRegistros"
    }
}
