package com.levalerie.produccion

import org.json.JSONArray
import org.json.JSONObject

data class Insumo(val nombre: String, val cantidad: Double, val unidad: String)

/** Receta tal como la devuelve GET /recipes del backend (solo lo que usa el reloj). */
data class Receta(
    val id: String,
    val nombre: String,
    val producto: String,
    val rendimiento: Double,
    val unidad: String,
    val insumos: List<Insumo>,
) {
    /** Lo que viaja al reloj junto con el comando INICIAR. */
    fun aJson(): JSONObject = JSONObject()
        .put("id", id)
        .put("nombre", nombre)
        .put("producto", producto)
        .put("rendimiento", rendimiento)
        .put("unidad", unidad)
        .put("insumos", JSONArray().apply {
            insumos.forEach {
                put(JSONObject().put("nombre", it.nombre).put("cantidad", it.cantidad).put("unidad", it.unidad))
            }
        })

    companion object {
        /** Prisma serializa los Decimal como texto, por eso se leen con toDouble(). */
        fun deBackend(json: JSONObject): Receta {
            val items = json.getJSONArray("items")
            return Receta(
                id = json.getString("id"),
                nombre = json.getString("name"),
                producto = json.getJSONObject("product").getString("name"),
                rendimiento = json.get("yieldQty").toString().toDouble(),
                unidad = json.getString("yieldUnit"),
                insumos = (0 until items.length()).map { i ->
                    val item = items.getJSONObject(i)
                    val insumo = item.getJSONObject("insumo")
                    Insumo(insumo.getString("name"), item.get("quantity").toString().toDouble(), insumo.getString("unit"))
                },
            )
        }
    }
}

/** Confirmación que manda el reloj después de procesar un comando (Pr5, Actividad 4). */
data class Respuesta(
    val comando: String,
    val aceptado: Boolean,
    val estado: String,
    val mensaje: String,
    val receta: String,
) {
    companion object {
        fun deBytes(datos: ByteArray): Respuesta {
            val json = JSONObject(String(datos, Charsets.UTF_8))
            return Respuesta(
                comando = json.optString("comando"),
                aceptado = json.optBoolean("aceptado"),
                estado = json.optString("estado"),
                mensaje = json.optString("mensaje"),
                receta = json.optString("receta"),
            )
        }
    }
}
