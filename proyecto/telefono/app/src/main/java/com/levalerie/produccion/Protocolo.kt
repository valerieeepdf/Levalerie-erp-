package com.levalerie.produccion

/**
 * Rutas de Wearable Data Layer que comparten el teléfono de producción y el
 * reloj del panadero (proyecto/reloj, ProduccionListenerService.kt).
 */
object Protocolo {
    /** Pr5 — teléfono → reloj (MessageClient): JSON con el comando y la receta. */
    const val RUTA_COMANDO = "/levalerie/produccion/comando"

    /** Pr5 — reloj → teléfono (MessageClient): JSON con la confirmación. */
    const val RUTA_RESPUESTA = "/levalerie/produccion/respuesta"

    /** Pr6 — reloj → teléfono (DataClient): un DataItem por registro, /levalerie/registro/{id}. */
    const val RUTA_REGISTRO = "/levalerie/registro"

    /**
     * Pr6 — teléfono → reloj (MessageClient): JSON con el id del registro y el
     * resultado (GUARDADO, DUPLICADO o INVALIDO y su causa). Solo el reloj
     * puede borrar el DataItem que creó, así que con este aviso lo borra,
     * deja de contarlo como pendiente y muestra el resultado al panadero.
     */
    const val RUTA_PROCESADO = "/levalerie/produccion/registro-procesado"

    /**
     * Pr7, DEF-02: la lista de nodos de Wear OS puede seguir mostrando el reloj
     * aunque ya no responda. El teléfono manda un ping y el reloj contesta con
     * un pong; si no contesta, el teléfono lo muestra como «sin respuesta».
     */
    const val RUTA_PING = "/levalerie/produccion/ping"
    const val RUTA_PONG = "/levalerie/produccion/pong"

    const val INICIAR = "INICIAR"
    const val PAUSAR = "PAUSAR"
    const val FINALIZAR = "FINALIZAR"
}
