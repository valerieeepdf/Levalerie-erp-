package com.levalerie.produccion.reportes

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/** Pr9 — validaciones del reporte antes de escribir en Firestore (TC02 y TC06). */
class ReporteTest {

    private fun reporte(id: String = "REP001", equipo: String = "Horno de piso", descripcion: String = "No alcanza los 180 °C", prioridad: String = "Media") =
        Reporte(id, equipo, descripcion, prioridad, reportadoPor = "inventario@levalerie.test")

    @Test
    fun valido() = assertNull(reporte().validar())

    @Test
    fun sinEquipoNiDescripcion_TC02() =
        assertEquals("Falta el equipo y la descripción.", reporte(equipo = "", descripcion = "  ").validar())

    @Test
    fun soloEspacios_cuentaComoVacio() =
        assertEquals("Falta el equipo.", reporte(equipo = "   ").validar())

    @Test
    fun idVacioOConFormatoIncorrecto() {
        assertEquals("Escribe el ID del reporte.", Reporte.validarId(""))
        assertEquals("El ID debe tener el formato REP001.", Reporte.validarId("REP/001"))
        assertEquals("El ID debe tener el formato REP001.", Reporte.validarId("rep001"))
        assertNull(Reporte.validarId("REP999"))
    }

    @Test
    fun limitesDeLongitudYPrioridad() {
        assertNull(reporte(descripcion = "Falla").validar())
        assertEquals("Describe la falla con al menos 5 caracteres.", reporte(descripcion = "Mal").validar())
        assertEquals("El nombre del equipo admite hasta 60 caracteres.", reporte(equipo = "x".repeat(61)).validar())
        assertEquals("La prioridad debe ser Baja, Media o Alta.", reporte(prioridad = "Urgente").validar())
    }

    @Test
    fun aMapa_noGuardaElIdComoCampoYQuitaEspacios() {
        val mapa = reporte(equipo = "  Batidora  ").aMapa()
        assertEquals(setOf("equipo", "descripcion", "prioridad", "estado", "reportadoPor"), mapa.keys)
        assertEquals("Batidora", mapa["equipo"])
    }
}
