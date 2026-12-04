package com.levalerie.produccion.registros

import org.json.JSONException
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.Instant

/**
 * Pr8, pruebas unitarias: reglas de validación del registro de producción.
 * La hora actual se inyecta ([ahora]) para que el resultado no dependa del reloj
 * de la computadora.
 */
class ProductionRecordTest {

    private val ahora: Instant = Instant.parse("2026-12-02T16:00:00Z")

    private fun registro(
        piezas: Int = 10,
        merma: Int = 1,
        rendimiento: Double = 10.0,
        fechaHora: String = "2026-12-02T15:30:00Z",
        id: String = "53e035a1-0000-4000-8000-000000000001",
        receta: String = "Conchas 03881",
        duracionSeg: Long = 900,
    ) = ProductionRecord(id, fechaHora, "receta-1", receta, rendimiento, piezas, merma, duracionSeg)

    // ---- Caso válido
    @Test
    fun registroValido_noTieneCausaDeRechazo() {
        assertNull(registro().validar(ahora))
    }

    // ---- Casos límite
    @Test
    fun limites_delRangoDePiezasYMerma_sonAceptados() {
        assertNull("1 pieza (mínimo)", registro(piezas = 1, merma = 0).validar(ahora))
        assertNull("30 piezas = 3 × rendimiento (máximo)", registro(piezas = 30).validar(ahora))
        assertNull("merma igual a las piezas", registro(piezas = 5, merma = 5).validar(ahora))
        assertNull("duración 0", registro(duracionSeg = 0).validar(ahora))
    }

    @Test
    fun limites_justoFueraDelRango_sonRechazados() {
        assertTrue(registro(piezas = 0, merma = 0).validar(ahora)!!.startsWith("Piezas fuera de rango"))
        assertTrue(registro(piezas = 31).validar(ahora)!!.startsWith("Piezas fuera de rango: 31 (permitido de 1 a 30"))
    }

    @Test
    fun limites_toleranciaDeCincoMinutosEnLaFecha() {
        assertNull("+300 s se tolera", registro(fechaHora = "2026-12-02T16:05:00Z").validar(ahora))
        assertEquals("La fecha está en el futuro", registro(fechaHora = "2026-12-02T16:05:01Z").validar(ahora))
    }

    // ---- Casos inválidos
    @Test
    fun invalido_mermaMayorQueLasPiezas() {
        assertEquals(
            "La merma (5) es mayor que las piezas producidas (3)",
            registro(piezas = 3, merma = 5).validar(ahora),
        )
    }

    @Test
    fun invalido_mermaNegativa_fechaMal_idVacio_recetaVacia() {
        assertEquals("La merma no puede ser negativa", registro(merma = -2).validar(ahora))
        assertEquals("La fecha «ayer» no es válida", registro(fechaHora = "ayer").validar(ahora))
        assertEquals("El identificador está vacío", registro(id = " ").validar(ahora))
        assertEquals("No indica la receta producida", registro(receta = "").validar(ahora))
        assertEquals("La duración no puede ser negativa", registro(duracionSeg = -1).validar(ahora))
    }

    @Test
    fun invalido_rendimientoCeroONoNumerico() {
        val esperado = "El rendimiento de la receta no es válido"
        assertEquals("0", esperado, registro(rendimiento = 0.0).validar(ahora))
        assertEquals("NaN", esperado, registro(rendimiento = Double.NaN).validar(ahora))
        assertEquals("Infinito", esperado, registro(rendimiento = Double.POSITIVE_INFINITY).validar(ahora))
    }

    @Test
    fun rendimientoConocido_delBackend_tienePrioridadSobreElDelReloj() {
        // Doble de prueba: el catálogo de recetas dice que rinde 5, no 10.
        val r = registro(piezas = 25, rendimiento = 10.0)
        assertNull(r.validar(ahora))
        assertTrue(r.validar(ahora, rendimientoConocido = 5.0)!!.contains("permitido de 1 a 15"))
    }

    // ---- Lectura del JSON que publica el reloj
    @Test
    fun deJson_leeElRegistroDelReloj() {
        val r = ProductionRecord.deJson(
            """{"id":"abc","fechaHora":"2026-12-02T15:30:00Z","recetaId":"r1","receta":"Conchas",
               "rendimiento":10,"piezas":9,"merma":2,"duracionSeg":600}""",
        )
        assertEquals(ProductionRecord("abc", "2026-12-02T15:30:00Z", "r1", "Conchas", 10.0, 9, 2, 600), r)
    }

    @Test
    fun deJson_sinPiezas_lanzaJSONException() {
        assertThrows(JSONException::class.java) {
            ProductionRecord.deJson("""{"id":"abc","merma":1,"duracionSeg":5}""")
        }
    }

    @Test
    fun deJson_piezasConDecimales_esRechazado() {
        // No existen 10.5 piezas: el registro debe rechazarse, no redondearse.
        assertThrows(JSONException::class.java) {
            ProductionRecord.deJson(
                """{"id":"abc","fechaHora":"2026-12-02T15:30:00Z","recetaId":"r1","receta":"Conchas",
                   "rendimiento":10,"piezas":10.5,"merma":1,"duracionSeg":600}""",
            )
        }
    }
}
