package com.levalerie.levalerie_reloj.produccion

import android.content.Context
import android.net.Uri
import android.util.Log
import com.google.android.gms.wearable.DataMapItem
import com.google.android.gms.wearable.PutDataMapRequest
import com.google.android.gms.wearable.PutDataRequest
import com.google.android.gms.wearable.Wearable
import org.json.JSONObject
import java.time.Instant
import java.util.UUID

/**
 * Pr6, Actividad 2 — Generación y envío de registros de producción al
 * teléfono con DataClient.
 *
 * Por qué DataClient y no MessageClient: un DataItem se guarda en el reloj y
 * Wear OS lo sincroniza cuando el enlace con el teléfono vuelve. Si el
 * teléfono está apagado o lejos, el registro queda pendiente en lugar de
 * perderse. Cuando el teléfono lo procesa, avisa con RUTA_PROCESADO y el
 * reloj borra el DataItem, así que los que siguen en el reloj son los
 * pendientes.
 */
object Registros {
    private const val TAG = "LevalerieRegistros"
    private const val PREFS = "levalerie_registros"

    /** Publica un registro nuevo con un identificador único (UUID). */
    fun registrar(context: Context, piezas: Int, merma: Int, resultado: (Result<String>) -> Unit) {
        val base = Produccion.datosParaRegistro(context)
        if (base == null) {
            resultado(Result.failure(IllegalStateException("No hay una producción finalizada pendiente de registrar")))
            return
        }
        val registro = base
            .put("id", UUID.randomUUID().toString())
            .put("fechaHora", Instant.now().toString())
            .put("piezas", piezas)
            .put("merma", merma)
        publicar(context, registro) { r ->
            r.onSuccess { Produccion.marcarRegistrada(context, registro.getString("id")) }
            resultado(r)
        }
    }

    /**
     * Prueba de duplicados: vuelve a publicar el último registro con el MISMO
     * identificador. El teléfono debe detectarlo y no guardarlo dos veces.
     */
    fun reenviarUltimo(context: Context, resultado: (Result<String>) -> Unit) {
        val texto = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString("ultimo", null)
        if (texto == null) {
            resultado(Result.failure(IllegalStateException("Todavía no se ha enviado ningún registro")))
            return
        }
        publicar(context, JSONObject(texto), resultado = resultado)
    }

    private fun publicar(
        context: Context,
        registro: JSONObject,
        guardarComoUltimo: Boolean = true,
        resultado: (Result<String>) -> Unit,
    ) {
        val id = registro.getString("id")
        val peticion = PutDataMapRequest.create("${Protocolo.RUTA_REGISTRO}/$id").apply {
            dataMap.putString("registro", registro.toString())
            // Cambia en cada envío para que un reenvío cuente como dato nuevo.
            dataMap.putLong("enviadoEn", System.currentTimeMillis())
        }.asPutDataRequest().setUrgent()

        Wearable.getDataClient(context).putDataItem(peticion)
            .addOnSuccessListener {
                // El reintento automático no cambia el «último» registro, que
                // es el que usa la prueba de duplicados (Pr6).
                if (guardarComoUltimo) {
                    context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
                        .putString("ultimo", registro.toString()).apply()
                }
                Log.i(TAG, "Registro publicado: $id") // V-06: solo el id, no los datos
                resultado(Result.success(id))
            }
            .addOnFailureListener {
                Log.e(TAG, "No se pudo publicar el registro", it)
                resultado(Result.failure(it))
            }
    }

    /**
     * El teléfono contestó cómo procesó el registro: se guarda el resultado
     * para mostrarlo y se borra el DataItem (solo su dueño, el reloj, puede).
     * Devuelve el resultado (GUARDADO, DUPLICADO o INVALIDO).
     */
    fun confirmarProcesado(context: Context, contenido: String): String {
        val aviso = JSONObject(contenido)
        val id = aviso.getString("id")
        val resultado = aviso.optString("resultado")
        Produccion.aplicarResultado(context, id, resultado, aviso.optString("titulo"), aviso.optString("detalle"))
        borrar(context, id)
        return resultado
    }

    private fun borrar(context: Context, id: String) {
        Wearable.getNodeClient(context).localNode.addOnSuccessListener { local ->
            val uri = Uri.Builder().scheme(PutDataRequest.WEAR_URI_SCHEME)
                .authority(local.id).path("${Protocolo.RUTA_REGISTRO}/$id").build()
            Wearable.getDataClient(context).deleteDataItems(uri)
                .addOnSuccessListener { Log.i(TAG, "Registro $id confirmado por el teléfono ($it borrado)") }
        }
    }

    /**
     * Registros que siguen en el reloj porque el teléfono aún no los procesa.
     *
     * Pr7, DEF-03: si el teléfono guardó el registro pero su aviso
     * (RUTA_PROCESADO, un mensaje que no se reintenta) se perdió porque el
     * enlace se cortó, el registro se quedaba pendiente para siempre. Ahora,
     * si un pendiente lleva más de [REINTENTO_MS] sin respuesta, se vuelve a
     * publicar marcado como «reintento»; el teléfono, al ver que ya lo tiene,
     * confirma que está guardado y el reloj lo borra.
     */
    fun pendientes(context: Context, resultado: (List<Map<String, Any?>>) -> Unit) {
        val dataClient = Wearable.getDataClient(context)
        val ahora = System.currentTimeMillis()
        val reintentar = mutableListOf<JSONObject>()
        Wearable.getNodeClient(context).localNode.continueWithTask { local ->
            dataClient.dataItems.continueWith { items ->
                val buffer = items.result
                val lista = buffer.filter {
                    it.uri.host == local.result.id && it.uri.path?.startsWith(Protocolo.RUTA_REGISTRO) == true
                }.mapNotNull { item ->
                    val mapa = DataMapItem.fromDataItem(item).dataMap
                    val json = mapa.getString("registro") ?: return@mapNotNull null
                    val j = JSONObject(json)
                    if (ahora - mapa.getLong("enviadoEn") > REINTENTO_MS) reintentar.add(j)
                    mapOf("id" to j.optString("id"), "receta" to j.optString("receta"), "piezas" to j.optInt("piezas"))
                }
                buffer.release()
                lista
            }
        }.addOnSuccessListener { lista ->
            resultado(lista)
            for (registro in reintentar) {
                Log.i(TAG, "Reintento del registro pendiente ${registro.optString("id")}")
                publicar(context, registro.put("reintento", true), guardarComoUltimo = false) {}
            }
        }.addOnFailureListener { resultado(emptyList()) }
    }

    /** Tiempo sin respuesta del teléfono antes de volver a publicar un pendiente. */
    private const val REINTENTO_MS = 20_000L
}
