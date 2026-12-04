package com.levalerie.levalerie_reloj.produccion

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject

/** Rutas de Wearable Data Layer compartidas con el teléfono (proyecto/telefono, Protocolo.kt). */
object Protocolo {
    const val RUTA_COMANDO = "/levalerie/produccion/comando"
    const val RUTA_RESPUESTA = "/levalerie/produccion/respuesta"
    const val RUTA_REGISTRO = "/levalerie/registro"
    /** El teléfono avisa cómo procesó un registro (JSON: id, resultado, titulo, detalle). */
    const val RUTA_PROCESADO = "/levalerie/produccion/registro-procesado"
    /** Pr7, DEF-02: el teléfono comprueba que el reloj responde (ping → pong). */
    const val RUTA_PING = "/levalerie/produccion/ping"
    const val RUTA_PONG = "/levalerie/produccion/pong"

    const val INICIAR = "INICIAR"
    const val PAUSAR = "PAUSAR"
    const val FINALIZAR = "FINALIZAR"
    val COMANDOS_VALIDOS = setOf(INICIAR, PAUSAR, FINALIZAR)
}

enum class EstadoProduccion(val texto: String) {
    SIN_PRODUCCION("Sin producción"),
    EN_CURSO("En curso"),
    EN_PAUSA("En pausa"),
    FINALIZADA("Finalizada"),
}

/** Respuesta que el reloj manda al teléfono después de procesar un comando. */
data class Respuesta(
    val comando: String,
    val aceptado: Boolean,
    val estado: String,
    val mensaje: String,
    val receta: String,
) {
    fun aBytes(): ByteArray = JSONObject()
        .put("comando", comando)
        .put("aceptado", aceptado)
        .put("estado", estado)
        .put("mensaje", mensaje)
        .put("receta", receta)
        .toString()
        .toByteArray(Charsets.UTF_8)
}

/**
 * Estado de la producción en el reloj del panadero (Pr5, Actividad 3).
 * Lo comparten ProduccionListenerService (comandos del teléfono) y la
 * pantalla de Flutter. Se guarda en SharedPreferences para no perderlo si
 * Android cierra la app.
 */
object Produccion {
    private const val PREFS = "levalerie_produccion"
    private const val CLAVE = "estado"

    /** La pantalla de Flutter se suscribe aquí mientras la app está abierta. */
    @Volatile
    var alCambiar: (() -> Unit)? = null

    private var estado = EstadoProduccion.SIN_PRODUCCION
    /** Receta en JSON tal como la mandó el teléfono (id, nombre, rendimiento, insumos…). */
    private var receta: JSONObject? = null
    private var acumuladoMs = 0L
    private var inicioMs = 0L
    private var ultimoComando = ""
    private var ultimoMensaje = "Esperando órdenes del encargado"
    private var ultimoAceptado = true
    /** Pr6: si la producción finalizada ya se registró y el id del último registro enviado. */
    private var registrada = false
    private var ultimoRegistro: String? = null
    /** Pr6: lo que contestó el teléfono del último registro (GUARDADO, DUPLICADO, INVALIDO o ENVIADO). */
    private var resultadoRegistro = ""
    private var resultadoTitulo = ""
    private var resultadoDetalle = ""
    private var cargada = false

    @Synchronized
    fun cargar(context: Context) {
        if (cargada) return
        val texto = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(CLAVE, null)
        if (texto != null) {
            val j = JSONObject(texto)
            estado = EstadoProduccion.valueOf(j.optString("estado", EstadoProduccion.SIN_PRODUCCION.name))
            receta = j.optJSONObject("receta")
            acumuladoMs = j.optLong("acumuladoMs")
            inicioMs = j.optLong("inicioMs")
            ultimoComando = j.optString("ultimoComando")
            ultimoMensaje = j.optString("ultimoMensaje", ultimoMensaje)
            ultimoAceptado = j.optBoolean("ultimoAceptado", true)
            registrada = j.optBoolean("registrada")
            ultimoRegistro = j.optString("ultimoRegistro").ifBlank { null }
            resultadoRegistro = j.optString("resultadoRegistro")
            resultadoTitulo = j.optString("resultadoTitulo")
            resultadoDetalle = j.optString("resultadoDetalle")
        }
        cargada = true
    }

    private fun duracionMs(ahora: Long = System.currentTimeMillis()) =
        acumuladoMs + if (estado == EstadoProduccion.EN_CURSO) ahora - inicioMs else 0L

    private fun nombreReceta(r: JSONObject? = receta) = r?.optString("nombre").orEmpty()

    /**
     * Pasos 2 a 4 de la Actividad 3: lee el comando, valida que sea reconocido
     * y que tenga sentido en el estado actual, y actualiza el estado.
     */
    @Synchronized
    fun procesar(context: Context, mensaje: ByteArray): Respuesta {
        cargar(context)
        val (comando, recetaRecibida) = try {
            val j = JSONObject(String(mensaje, Charsets.UTF_8))
            j.optString("comando").trim().uppercase() to j.optJSONObject("receta")
        } catch (e: Exception) {
            return rechazar(context, "?", "El mensaje no tiene un formato válido")
        }
        val ahora = System.currentTimeMillis()

        if (comando !in Protocolo.COMANDOS_VALIDOS) {
            return rechazar(context, comando, "Comando no reconocido: «$comando»")
        }

        when (comando) {
            Protocolo.INICIAR -> when (estado) {
                EstadoProduccion.SIN_PRODUCCION, EstadoProduccion.FINALIZADA -> {
                    if (recetaRecibida == null || nombreReceta(recetaRecibida).isBlank()) {
                        return rechazar(context, comando, "No se indicó qué receta producir")
                    }
                    receta = recetaRecibida
                    estado = EstadoProduccion.EN_CURSO
                    acumuladoMs = 0L
                    inicioMs = ahora
                    registrada = false
                    ultimoRegistro = null
                    resultadoRegistro = ""
                    resultadoTitulo = ""
                    resultadoDetalle = ""
                    ultimoMensaje = "Producción iniciada"
                }
                EstadoProduccion.EN_PAUSA -> {
                    val otra = recetaRecibida?.optString("id")
                    if (otra != null && otra != receta?.optString("id")) {
                        return rechazar(context, comando, "Hay otra producción en pausa: ${nombreReceta()}")
                    }
                    estado = EstadoProduccion.EN_CURSO
                    inicioMs = ahora
                    ultimoMensaje = "Producción reanudada"
                }
                EstadoProduccion.EN_CURSO ->
                    return rechazar(context, comando, "Ya hay una producción en curso: ${nombreReceta()}")
            }
            Protocolo.PAUSAR -> when (estado) {
                EstadoProduccion.EN_CURSO -> {
                    acumuladoMs = duracionMs(ahora)
                    inicioMs = 0L
                    estado = EstadoProduccion.EN_PAUSA
                    ultimoMensaje = "Producción en pausa"
                }
                else -> return rechazar(context, comando, "No hay producción en curso para pausar")
            }
            else -> when (estado) { // FINALIZAR
                EstadoProduccion.EN_CURSO, EstadoProduccion.EN_PAUSA -> {
                    acumuladoMs = duracionMs(ahora)
                    inicioMs = 0L
                    estado = EstadoProduccion.FINALIZADA
                    ultimoMensaje = "Producción finalizada"
                }
                else -> return rechazar(context, comando, "No hay producción activa para finalizar")
            }
        }
        ultimoComando = comando
        ultimoAceptado = true
        guardar(context)
        return Respuesta(comando, true, estado.texto, ultimoMensaje, nombreReceta())
    }

    private fun rechazar(context: Context, comando: String, mensaje: String): Respuesta {
        ultimoComando = comando
        ultimoMensaje = mensaje
        ultimoAceptado = false
        guardar(context)
        return Respuesta(comando, false, estado.texto, mensaje, nombreReceta())
    }

    /** Pr6: arma el registro de la producción finalizada (aún sin id ni fecha). */
    @Synchronized
    fun datosParaRegistro(context: Context): JSONObject? {
        cargar(context)
        // Una producción se registra una sola vez (el reenvío de prueba usa el mismo id).
        if (estado != EstadoProduccion.FINALIZADA || registrada) return null
        val r = receta ?: return null
        return JSONObject()
            .put("recetaId", r.optString("id"))
            .put("receta", r.optString("nombre"))
            .put("rendimiento", r.optDouble("rendimiento", 0.0))
            .put("duracionSeg", acumuladoMs / 1000)
    }

    @Synchronized
    fun marcarRegistrada(context: Context, id: String) {
        registrada = true
        ultimoRegistro = id
        resultadoRegistro = "ENVIADO"
        resultadoTitulo = "Enviado al teléfono"
        resultadoDetalle = "Esperando la validación del teléfono…"
        guardar(context)
    }

    /**
     * Pr6: el teléfono contestó cómo procesó un registro. Si lo rechazó por
     * datos inválidos, la producción vuelve a quedar pendiente de registrar
     * para que el panadero corrija las piezas o la merma.
     */
    @Synchronized
    fun aplicarResultado(context: Context, id: String, resultado: String, titulo: String, detalle: String) {
        cargar(context)
        if (id != ultimoRegistro) return
        resultadoRegistro = resultado
        resultadoTitulo = titulo
        resultadoDetalle = detalle
        if (resultado == "INVALIDO") registrada = false
        guardar(context)
    }

    /** Lo que lee la pantalla de Flutter. */
    @Synchronized
    fun info(context: Context): Map<String, Any?> {
        cargar(context)
        val r = receta
        val insumos = r?.optJSONArray("insumos") ?: JSONArray()
        return mapOf(
            "estado" to estado.name,
            "estadoTexto" to estado.texto,
            "receta" to nombreReceta(),
            "rendimiento" to (r?.optDouble("rendimiento", 0.0) ?: 0.0),
            "unidad" to r?.optString("unidad").orEmpty(),
            "insumos" to (0 until insumos.length()).map { i ->
                val it = insumos.getJSONObject(i)
                mapOf(
                    "nombre" to it.optString("nombre"),
                    "cantidad" to it.optDouble("cantidad"),
                    "unidad" to it.optString("unidad"),
                )
            },
            "acumuladoMs" to acumuladoMs,
            "inicioMs" to inicioMs,
            "ultimoComando" to ultimoComando,
            "ultimoMensaje" to ultimoMensaje,
            "ultimoAceptado" to ultimoAceptado,
            "registrada" to registrada,
            "ultimoRegistro" to ultimoRegistro,
            "resultadoRegistro" to resultadoRegistro,
            "resultadoTitulo" to resultadoTitulo,
            "resultadoDetalle" to resultadoDetalle,
        )
    }

    private fun guardar(context: Context) {
        val j = JSONObject()
            .put("estado", estado.name)
            .put("receta", receta ?: JSONObject.NULL)
            .put("acumuladoMs", acumuladoMs)
            .put("inicioMs", inicioMs)
            .put("ultimoComando", ultimoComando)
            .put("ultimoMensaje", ultimoMensaje)
            .put("ultimoAceptado", ultimoAceptado)
            .put("registrada", registrada)
            .put("ultimoRegistro", ultimoRegistro ?: "")
            .put("resultadoRegistro", resultadoRegistro)
            .put("resultadoTitulo", resultadoTitulo)
            .put("resultadoDetalle", resultadoDetalle)
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString(CLAVE, j.toString()).apply()
        alCambiar?.invoke()
    }
}
