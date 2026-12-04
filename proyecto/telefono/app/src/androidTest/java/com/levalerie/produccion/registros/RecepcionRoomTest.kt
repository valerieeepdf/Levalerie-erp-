package com.levalerie.produccion.registros

import android.database.sqlite.SQLiteConstraintException
import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import java.time.Instant

/**
 * Pr8, pruebas de integración (se ejecutan en el emulador del teléfono):
 * Recepcion + Room/SQLite reales, sin dobles de prueba. Se usa una base en
 * memoria para no tocar el historial real de la app.
 */
@RunWith(AndroidJUnit4::class)
class RecepcionRoomTest {

    private lateinit var db: BaseDatos
    private lateinit var dao: RegistroDao
    private val fecha = Instant.now().minusSeconds(600).toString()

    private fun json(id: String, piezas: Int = 10, merma: Int = 1) =
        """{"id":"$id","fechaHora":"$fecha","recetaId":"r1","receta":"Conchas 03881",""" +
            """"rendimiento":10,"piezas":$piezas,"merma":$merma,"duracionSeg":615}"""

    @Before
    fun abrir() {
        db = Room.inMemoryDatabaseBuilder(ApplicationProvider.getApplicationContext(), BaseDatos::class.java).build()
        dao = db.registros()
        Recepcion.rendimientos = emptyMap()
    }

    @After
    fun cerrar() = db.close()

    @Test
    fun flujoCorrecto_elRegistroValidoQuedaEnElHistorial() = runBlocking {
        val r = Recepcion.procesar(dao, json("int-1"))

        assertEquals(ResultadoRecepcion.Tipo.GUARDADO, r.tipo)
        val historial = dao.observarTodos().first()
        assertEquals(1, historial.size)
        with(historial.single()) {
            assertEquals("int-1", id)
            assertEquals("Conchas 03881", receta)
            assertEquals(10, piezas)
            assertEquals(1, merma)
            assertEquals(615L, duracionSeg)
            assertEquals(Instant.parse(fecha).toEpochMilli(), fechaHora)
        }
    }

    @Test
    fun error_duplicadoEInvalido_noCambianElHistorial() = runBlocking {
        Recepcion.procesar(dao, json("int-2"))

        val duplicado = Recepcion.procesar(dao, json("int-2"))
        val invalido = Recepcion.procesar(dao, json("int-3", piezas = 3, merma = 5))

        assertEquals(ResultadoRecepcion.Tipo.DUPLICADO, duplicado.tipo)
        assertEquals(ResultadoRecepcion.Tipo.INVALIDO, invalido.tipo)
        assertEquals(1, dao.observarTodos().first().size)
        assertFalse(dao.existe("int-3"))
    }

    @Test
    fun error_laLlavePrimariaDeSQLiteImpideSobrescribir() {
        // Lo que el doble de prueba solo simulaba: Room con ABORT lanza la excepción
        // real de SQLite y el registro original no se modifica.
        Recepcion.procesar(dao, json("int-4", piezas = 10))
        val otro = ProductionRecord.deJson(json("int-4", piezas = 20)).aEntidad()

        assertThrows(SQLiteConstraintException::class.java) { dao.insertar(otro) }
        assertTrue(dao.existe("int-4"))
        assertEquals(10, runBlocking { dao.observarTodos().first() }.single().piezas)
    }
}
