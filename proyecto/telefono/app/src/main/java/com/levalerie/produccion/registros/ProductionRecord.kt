package com.levalerie.produccion.registros

import org.json.JSONException
import org.json.JSONObject
import java.time.Instant
import java.time.format.DateTimeParseException

/**
 * Pr6, Actividad 1 — Modelo de datos (equivale a ActivityRecord de la práctica).
 *
 * | Práctica (FitSync)     | Levalerie                         |
 * |------------------------|-----------------------------------|
 * | Identificador único    | id (UUID generado en el reloj)    |
 * | Fecha y hora           | fechaHora (ISO-8601, UTC)         |
 * | Frecuencia cardiaca    | piezas producidas                 |
 * | Número de pasos        | merma (piezas dañadas o quemadas) |
 * | Duración               | duracionSeg (de Iniciar a Finalizar) |
 */
data class ProductionRecord(
    val id: String,
    val fechaHora: String,
    val recetaId: String,
    val receta: String,
    /** Rendimiento de la receta: base del rango plausible de piezas. */
    val rendimiento: Double,
    val piezas: Int,
    val merma: Int,
    val duracionSeg: Long,
) {
    /**
     * Reglas de validación. Devuelve la causa del rechazo o null si es válido.
     * [rendimientoConocido] es el rendimiento según las recetas que el teléfono
     * consultó al backend; si no se conoce, se usa el que trae el registro.
     */
    fun validar(ahora: Instant = Instant.now(), rendimientoConocido: Double? = null): String? {
        if (id.isBlank()) return "El identificador está vacío"
        val fecha = try {
            Instant.parse(fechaHora)
        } catch (e: DateTimeParseException) {
            return "La fecha «$fechaHora» no es válida"
        }
        // Se toleran 5 min de diferencia entre los relojes de ambos dispositivos.
        if (fecha.isAfter(ahora.plusSeconds(300))) return "La fecha está en el futuro"
        if (receta.isBlank()) return "No indica la receta producida"
        val base = rendimientoConocido ?: rendimiento
        // Pr8, DEF-05: NaN e Infinito también son rendimientos inválidos
        // (con NaN el mensaje decía «de 1 a 0»; con Infinito no había máximo).
        if (!(base > 0) || base.isInfinite()) return "El rendimiento de la receta no es válido"
        val maximo = (base * MAX_VECES_RENDIMIENTO).toInt()
        if (piezas < 1 || piezas > maximo) {
            return "Piezas fuera de rango: $piezas (permitido de 1 a $maximo, hasta ${MAX_VECES_RENDIMIENTO.toInt()} veces el rendimiento)"
        }
        if (merma < 0) return "La merma no puede ser negativa"
        if (merma > piezas) return "La merma ($merma) es mayor que las piezas producidas ($piezas)"
        if (duracionSeg < 0) return "La duración no puede ser negativa"
        return null
    }

    fun aEntidad(recibidoEn: Long = System.currentTimeMillis()) = RegistroEntity(
        id = id,
        fechaHora = Instant.parse(fechaHora).toEpochMilli(),
        recetaId = recetaId,
        receta = receta,
        piezas = piezas,
        merma = merma,
        duracionSeg = duracionSeg,
        recibidoEn = recibidoEn,
    )

    companion object {
        const val MAX_VECES_RENDIMIENTO = 3.0

        /** Pr6, Actividad 3 paso 2 — deserializar el JSON que publica el reloj. */
        fun deJson(texto: String): ProductionRecord {
            val json = JSONObject(texto)
            return ProductionRecord(
                id = json.optString("id"),
                fechaHora = json.optString("fechaHora"),
                recetaId = json.optString("recetaId"),
                receta = json.optString("receta"),
                rendimiento = json.optDouble("rendimiento", 0.0),
                piezas = json.entero("piezas").toInt(),
                merma = json.entero("merma").toInt(),
                duracionSeg = json.entero("duracionSeg"),
            )
        }

        /**
         * Pr8, DEF-04: getInt() trunca 10.5 a 10 sin avisar. Piezas, merma y
         * duración deben ser enteros; si traen decimales el registro se rechaza.
         */
        private fun JSONObject.entero(campo: String): Long {
            val valor = getDouble(campo)
            if (valor % 1.0 != 0.0 || valor < Int.MIN_VALUE || valor > Long.MAX_VALUE.toDouble()) {
                throw JSONException("«$campo» debe ser un número entero y llegó ${get(campo)}")
            }
            return valor.toLong()
        }
    }
}
