package com.levalerie.produccion.registros

import android.database.sqlite.SQLiteConstraintException
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.flowOf
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import java.time.Instant

/**
 * Pr8, pruebas unitarias de la recepción en el teléfono. Room se reemplaza por
 * [DaoFalso], un doble de prueba en memoria que además cuenta las llamadas.
 */
class RecepcionTest {

    /** Doble de prueba (fake) del DAO de Room. */
    private class DaoFalso : RegistroDao {
        val guardados = mutableMapOf<String, RegistroEntity>()
        var insertarLlamadas = 0
        var fallarAlInsertar = false

        override fun existe(id: String) = id in guardados
        override fun insertar(registro: RegistroEntity) {
            insertarLlamadas++
            if (fallarAlInsertar) throw SQLiteConstraintException("UNIQUE constraint failed: registros.id")
            guardados[registro.id] = registro
        }
        override fun observarTodos(): Flow<List<RegistroEntity>> = flowOf(guardados.values.toList())
    }

    private lateinit var dao: DaoFalso
    private val hace5min = Instant.now().minusSeconds(300).toString()

    private fun json(id: String = "id-1", piezas: Int = 10, merma: Int = 1, reintento: Boolean = false): String {
        val extra = if (reintento) ""","reintento":true""" else ""
        return """{"id":"$id","fechaHora":"$hace5min","recetaId":"r1","receta":"Conchas 03881",""" +
            """"rendimiento":10,"piezas":$piezas,"merma":$merma,"duracionSeg":600$extra}"""
    }

    @Before
    fun preparar() {
        dao = DaoFalso()
        Recepcion.rendimientos = emptyMap()
    }

    @Test
    fun valido_seGuardaUnaVez() {
        val r = Recepcion.procesar(dao, json())
        assertEquals(ResultadoRecepcion.Tipo.GUARDADO, r.tipo)
        assertEquals("Conchas 03881 · 10 pzas, 1 de merma.", r.detalle)
        assertEquals(1, dao.guardados.size)
        assertEquals(10, dao.guardados["id-1"]!!.piezas)
    }

    @Test
    fun limite_mismoIdDosVeces_esDuplicadoYNoSeInsertaDeNuevo() {
        Recepcion.procesar(dao, json())
        val r = Recepcion.procesar(dao, json())
        assertEquals(ResultadoRecepcion.Tipo.DUPLICADO, r.tipo)
        assertEquals(1, dao.insertarLlamadas)
    }

    @Test
    fun limite_reintentoDeUnoYaGuardado_seConfirmaComoGuardado() {
        Recepcion.procesar(dao, json())
        val r = Recepcion.procesar(dao, json(reintento = true))
        assertEquals(ResultadoRecepcion.Tipo.GUARDADO, r.tipo)
        assertTrue(r.detalle.contains("ya estaba en el historial"))
        assertEquals(1, dao.insertarLlamadas)
    }

    @Test
    fun invalido_noLlegaALaBaseDeDatos() {
        val r = Recepcion.procesar(dao, json(piezas = 3, merma = 5))
        assertEquals(ResultadoRecepcion.Tipo.INVALIDO, r.tipo)
        assertEquals("Registro rechazado", r.titulo)
        assertEquals(0, dao.insertarLlamadas)
    }

    @Test
    fun error_jsonMalFormado_esInvalido() {
        val r = Recepcion.procesar(dao, "{no es json")
        assertEquals(ResultadoRecepcion.Tipo.INVALIDO, r.tipo)
        assertEquals("Registro inválido", r.titulo)
    }

    @Test
    fun error_choqueDeLlaveAlInsertar_seInformaComoDuplicado() {
        dao.fallarAlInsertar = true // dos envíos simultáneos del mismo id
        val r = Recepcion.procesar(dao, json())
        assertEquals(ResultadoRecepcion.Tipo.DUPLICADO, r.tipo)
    }

    @Test
    fun rendimientoDelBackend_seUsaParaValidar() {
        Recepcion.rendimientos = mapOf("r1" to 3.0) // máximo 9 piezas
        val r = Recepcion.procesar(dao, json(piezas = 10))
        assertEquals(ResultadoRecepcion.Tipo.INVALIDO, r.tipo)
        assertTrue(r.detalle.contains("permitido de 1 a 9"))
    }
}
