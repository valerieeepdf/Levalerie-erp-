package com.levalerie.produccion.reportes

/**
 * Pr9 — Reporte de falla de un equipo de la panadería (horno, batidora,
 * refrigerador…), guardado en Cloud Firestore, colección «reportes».
 * El identificador (REP001…) es el ID del documento.
 */
data class Reporte(
    val id: String,
    val equipo: String,
    val descripcion: String,
    val prioridad: String,
    val estado: String = ESTADOS.first(),
    val reportadoPor: String = "",
    /** Solo para mostrar: el documento tiene cambios que aún no llegan al servidor. */
    val pendiente: Boolean = false,
) {
    /** Devuelve la causa por la que no se puede guardar, o null si es válido. */
    fun validar(): String? {
        val faltan = buildList {
            if (equipo.isBlank()) add("el equipo")
            if (descripcion.isBlank()) add("la descripción")
        }
        if (faltan.isNotEmpty()) return "Falta ${faltan.joinToString(" y ")}."
        validarId(id)?.let { return it }
        if (equipo.trim().length > 60) return "El nombre del equipo admite hasta 60 caracteres."
        if (descripcion.trim().length < 5) return "Describe la falla con al menos 5 caracteres."
        if (descripcion.trim().length > 500) return "La descripción admite hasta 500 caracteres."
        if (prioridad !in PRIORIDADES) return "La prioridad debe ser Baja, Media o Alta."
        if (estado !in ESTADOS) return "El estado «$estado» no es válido."
        return null
    }

    /** Campos del documento (el ID no se guarda como campo). */
    fun aMapa(): Map<String, Any> = mapOf(
        "equipo" to equipo.trim(),
        "descripcion" to descripcion.trim(),
        "prioridad" to prioridad,
        "estado" to estado,
        "reportadoPor" to reportadoPor,
    )

    companion object {
        const val COLECCION = "reportes"
        val PRIORIDADES = listOf("Baja", "Media", "Alta")
        val ESTADOS = listOf("Abierto", "En revisión", "Resuelto")
        private val FORMATO_ID = Regex("^REP\\d{3,6}$")

        /** El ID va en la ruta del documento: vacío o con «/» haría fallar a Firestore. */
        fun validarId(id: String): String? = when {
            id.isBlank() -> "Escribe el ID del reporte."
            !FORMATO_ID.matches(id) -> "El ID debe tener el formato REP001."
            else -> null
        }

        fun deMapa(id: String, datos: Map<String, Any?>, pendiente: Boolean = false) = Reporte(
            id = id,
            equipo = datos["equipo"] as? String ?: "",
            descripcion = datos["descripcion"] as? String ?: "",
            prioridad = datos["prioridad"] as? String ?: "",
            estado = datos["estado"] as? String ?: "",
            reportadoPor = datos["reportadoPor"] as? String ?: "",
            pendiente = pendiente,
        )
    }
}
