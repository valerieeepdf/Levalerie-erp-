package com.levalerie.produccion.registros

import android.content.Context
import android.database.sqlite.SQLiteConstraintException
import android.util.Log
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import org.json.JSONException
import org.json.JSONObject

/** Resultado de procesar un registro recibido (Pr6, Actividad 3 paso 6). */
data class ResultadoRecepcion(
    val tipo: Tipo,
    val titulo: String,
    val detalle: String,
    val hora: Long = System.currentTimeMillis(),
) {
    enum class Tipo { GUARDADO, DUPLICADO, INVALIDO }
}

/**
 * Pr6, Actividad 3 — recepción y validación en el teléfono.
 * Lo usa RegistroListenerService; la pantalla observa [ultimos].
 */
object Recepcion {
    private const val TAG = "LevalerieRegistros"

    /** Rendimiento por receta, según lo último que el teléfono consultó al backend. */
    @Volatile
    var rendimientos: Map<String, Double> = emptyMap()

    private val _ultimos = MutableStateFlow<List<ResultadoRecepcion>>(emptyList())
    val ultimos: StateFlow<List<ResultadoRecepcion>> = _ultimos.asStateFlow()

    /** Pasos 2 a 5. Se llama en un hilo de fondo (Room no permite el hilo principal). */
    fun procesar(context: Context, json: String): ResultadoRecepcion =
        procesar(BaseDatos.de(context).registros(), json)

    /**
     * Pr8: recibe el DAO como parámetro para poder probar la recepción con un
     * doble de prueba (unitaria) o con una base Room en memoria (integración).
     */
    @Synchronized
    fun procesar(dao: RegistroDao, json: String): ResultadoRecepcion {
        // 2. Deserializar.
        val registro = try {
            ProductionRecord.deJson(json)
        } catch (e: JSONException) {
            return publicar(ResultadoRecepcion(
                ResultadoRecepcion.Tipo.INVALIDO, "Registro inválido", "No se pudo leer el registro: ${e.message}",
            ))
        }
        val nombre = "${registro.receta} · ${registro.piezas} pzas"

        // 3. Validar los campos.
        registro.validar(rendimientoConocido = rendimientos[registro.recetaId])?.let { causa ->
            return publicar(ResultadoRecepcion(ResultadoRecepcion.Tipo.INVALIDO, "Registro rechazado", "$nombre — $causa. No se guardó."))
        }

        // 4. Detectar duplicados por identificador.
        if (dao.existe(registro.id)) {
            // Pr7, DEF-03: el reloj reintenta un pendiente cuya confirmación se
            // perdió. Ya está guardado, así que se le confirma como guardado
            // (no es un duplicado del panadero) para que lo deje de mostrar.
            val esReintento = runCatching { JSONObject(json).optBoolean("reintento") }.getOrDefault(false)
            if (esReintento) {
                return publicar(ResultadoRecepcion(
                    ResultadoRecepcion.Tipo.GUARDADO, "Registro guardado",
                    "$nombre — ya estaba en el historial; se confirmó de nuevo al reloj.",
                ))
            }
            return publicar(duplicado(nombre, registro.id))
        }

        // 5. Guardar el registro válido.
        return try {
            dao.insertar(registro.aEntidad())
            publicar(ResultadoRecepcion(ResultadoRecepcion.Tipo.GUARDADO, "Registro guardado", "$nombre, ${registro.merma} de merma."))
        } catch (e: SQLiteConstraintException) {
            // Llegó el mismo id dos veces casi al mismo tiempo.
            publicar(duplicado(nombre, registro.id))
        }
    }

    private fun duplicado(nombre: String, id: String) = ResultadoRecepcion(
        ResultadoRecepcion.Tipo.DUPLICADO, "Registro duplicado",
        "$nombre — el identificador ${id.take(8)}… ya está en el historial. No se guardó de nuevo.",
    )

    private fun publicar(resultado: ResultadoRecepcion): ResultadoRecepcion {
        Log.i(TAG, "Registro recibido: ${resultado.tipo}") // V-06: sin los datos del registro
        _ultimos.value = (listOf(resultado) + _ultimos.value).take(10)
        return resultado
    }
}
