package com.levalerie.produccion.reportes

import com.google.firebase.firestore.FieldValue
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.firestore.FirebaseFirestoreException
import com.google.firebase.firestore.FirebaseFirestoreException.Code
import com.google.firebase.firestore.MetadataChanges
import com.google.firebase.firestore.Query
import kotlinx.coroutines.TimeoutCancellationException
import kotlinx.coroutines.channels.awaitClose
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.callbackFlow
import kotlinx.coroutines.tasks.await
import kotlinx.coroutines.withTimeout
import kotlinx.coroutines.withTimeoutOrNull

/** Resultado de una operación sobre Firestore, para mostrarlo en la pantalla. */
data class ResultadoReporte(val tipo: Tipo, val titulo: String, val detalle: String) {
    enum class Tipo { EXITO, PENDIENTE, ERROR }
}

/** Lista de reportes activos y si vienen del servidor o de la caché del teléfono. */
data class ListaReportes(val reportes: List<Reporte>, val sinConexion: Boolean)

/**
 * Pr9 — Altas, consultas, cambios y bajas de reportes en Cloud Firestore.
 *
 * Política para IDs repetidos: el alta usa una transacción que primero lee
 * el documento; si ya existe no lo sobrescribe (set() lo reemplazaría sin avisar).
 * Las reglas de seguridad aplican la misma política en el servidor.
 */
class ReportesRepositorio(private val db: FirebaseFirestore = FirebaseFirestore.getInstance()) {

    private val coleccion get() = db.collection(Reporte.COLECCION)

    suspend fun crear(reporte: Reporte): ResultadoReporte {
        reporte.validar()?.let { return error("No se guardó", it) }
        val ref = coleccion.document(reporte.id)
        return try {
            // Una transacción necesita al servidor: sin conexión falla en lugar de
            // quedar pendiente, así el alta nunca pisa un ID que ya exista en la nube.
            // Pr9, DEF-06: antes se lanzaba una excepción con Code.ALREADY_EXISTS, pero
            // Firestore la considera reintentable y repetía la transacción (≈ 8 s).
            // Ahora la transacción solo devuelve si el ID ya existía.
            val creado = withTimeout(ESPERA_MS) {
                db.runTransaction { tx ->
                    if (tx.get(ref).exists()) {
                        false
                    } else {
                        tx.set(ref, reporte.aMapa() + mapOf("fecha" to FieldValue.serverTimestamp()))
                        true
                    }
                }.await()
            }
            if (!creado) {
                return error("ID repetido", "Ya existe un reporte con el ID ${reporte.id}. No se sobrescribió: usa otro ID o modifica el existente.")
            }
            ResultadoReporte(ResultadoReporte.Tipo.EXITO, "Reporte ${reporte.id} guardado", "${reporte.equipo.trim()} · prioridad ${reporte.prioridad}.")
        } catch (e: FirebaseFirestoreException) {
            error("No se guardó", traducir(e))
        } catch (e: TimeoutCancellationException) {
            error("No se guardó", "Sin conexión con Firebase. El reporte ${reporte.id} no se guardó; inténtalo de nuevo con conexión.")
        }
    }

    /** null si el documento no existe. */
    suspend fun consultar(id: String): Pair<Reporte?, ResultadoReporte?> {
        Reporte.validarId(id)?.let { return null to error("Consulta inválida", it) }
        return try {
            val doc = withTimeout(ESPERA_MS) { coleccion.document(id).get().await() }
            if (!doc.exists()) {
                null to ResultadoReporte(ResultadoReporte.Tipo.ERROR, "Sin resultados", "No existe un reporte con el ID $id.")
            } else {
                Reporte.deMapa(doc.id, doc.data.orEmpty(), doc.metadata.hasPendingWrites()) to
                    if (doc.metadata.isFromCache) {
                        ResultadoReporte(ResultadoReporte.Tipo.PENDIENTE, "Datos sin conexión", "Se muestra la última copia guardada en el teléfono.")
                    } else {
                        null
                    }
            }
        } catch (e: FirebaseFirestoreException) {
            null to error("No se pudo consultar", traducir(e))
        } catch (e: TimeoutCancellationException) {
            null to error("No se pudo consultar", "Sin conexión con Firebase y el reporte no está guardado en el teléfono.")
        }
    }

    suspend fun cambiarPrioridad(id: String, prioridad: String): ResultadoReporte {
        if (prioridad !in Reporte.PRIORIDADES) return error("No se cambió", "La prioridad debe ser Baja, Media o Alta.")
        val (actual, problema) = consultar(id)
        if (actual == null) return problema ?: error("No se cambió", "No existe un reporte con el ID $id.")
        if (actual.prioridad == prioridad) return ResultadoReporte(ResultadoReporte.Tipo.EXITO, "Sin cambios", "$id ya tenía prioridad $prioridad.")
        return escribir(
            "Prioridad de $id: ${actual.prioridad} → $prioridad",
            coleccion.document(id).update(mapOf("prioridad" to prioridad, "actualizado" to FieldValue.serverTimestamp())),
        )
    }

    suspend fun eliminar(id: String): ResultadoReporte {
        // delete() de un documento inexistente no da error en Firestore: se revisa antes.
        val (actual, problema) = consultar(id)
        if (actual == null) return problema ?: error("No se eliminó", "No existe un reporte con el ID $id.")
        return escribir("Reporte $id eliminado", coleccion.document(id).delete())
    }

    /**
     * Los cambios y bajas se aplican primero en la caché local; la tarea termina
     * cuando el servidor confirma. Si tarda, se informa que quedó pendiente.
     */
    private suspend fun escribir(titulo: String, tarea: com.google.android.gms.tasks.Task<Void>): ResultadoReporte = try {
        if (withTimeoutOrNull(ESPERA_ESCRITURA_MS) { tarea.await() } == null) {
            ResultadoReporte(
                ResultadoReporte.Tipo.PENDIENTE, "$titulo (pendiente)",
                "Sin conexión: el cambio quedó guardado en el teléfono y se enviará a Firebase cuando vuelva la conexión.",
            )
        } else {
            ResultadoReporte(ResultadoReporte.Tipo.EXITO, titulo, "Confirmado por Firebase.")
        }
    } catch (e: FirebaseFirestoreException) {
        error("No se aplicó el cambio", traducir(e))
    }

    /** Reportes en tiempo real; incluye los cambios locales que esperan sincronizarse. */
    fun escuchar(): Flow<ListaReportes> = callbackFlow {
        val registro = coleccion.orderBy(com.google.firebase.firestore.FieldPath.documentId(), Query.Direction.ASCENDING)
            .addSnapshotListener(MetadataChanges.INCLUDE) { snap, e ->
                if (e != null) {
                    close(e)
                    return@addSnapshotListener
                }
                if (snap != null) {
                    trySend(ListaReportes(
                        snap.documents.map { Reporte.deMapa(it.id, it.data.orEmpty(), it.metadata.hasPendingWrites()) },
                        snap.metadata.isFromCache,
                    ))
                }
            }
        awaitClose { registro.remove() }
    }

    private fun error(titulo: String, detalle: String) = ResultadoReporte(ResultadoReporte.Tipo.ERROR, titulo, detalle)

    companion object {
        private const val ESPERA_MS = 10_000L
        private const val ESPERA_ESCRITURA_MS = 4_000L

        fun traducir(e: FirebaseFirestoreException): String = when (e.code) {
            Code.PERMISSION_DENIED -> "Firebase rechazó la operación (reglas de seguridad). Revisa la sesión y los datos."
            Code.UNAVAILABLE -> "Sin conexión con Firebase."
            Code.UNAUTHENTICATED -> "La sesión de Firebase no es válida. Sal y vuelve a entrar."
            Code.NOT_FOUND -> "El reporte ya no existe."
            else -> "Error de Firebase (${e.code}): ${e.message}"
        }
    }
}
