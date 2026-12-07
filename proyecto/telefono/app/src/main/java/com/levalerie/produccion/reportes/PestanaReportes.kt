package com.levalerie.produccion.reportes

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.wrapContentWidth
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.FilterChip
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.flow.catch
import kotlinx.coroutines.launch

// Paleta de la web de Levalerie (frontend/src/styles.scss).
private val AZUL = Color(0xFF5B7FA6)
private val TEXTO = Color(0xFF2B2B2B)
private val TENUE = Color(0xFF6B7280)
private val VERDE = Color(0xFF2E7D32)
private val AMBAR = Color(0xFFB8860B)
private val ROJO = Color(0xFFC0392B)

/**
 * Pr9 — Pestaña «Reportes» del teléfono de producción: fallas de equipo en Firestore.
 * [usuarioFirebase] es el correo con el que se entró a Firebase, o null si no se pudo.
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun PestanaReportes(repo: ReportesRepositorio, usuarioFirebase: String?, errorFirebase: String?) {
    if (usuarioFirebase == null) {
        Column(Modifier.fillMaxSize().padding(16.dp)) {
            Tarjeta(ResultadoReporte(ResultadoReporte.Tipo.ERROR, "Sin acceso a Firebase", errorFirebase ?: "Inicia sesión para ver los reportes."))
        }
        return
    }
    val alcance = rememberCoroutineScope()
    var resultado by remember { mutableStateOf<ResultadoReporte?>(null) }
    var trabajando by remember { mutableStateOf(false) }
    val lista by remember { repo.escuchar().catch { emit(ListaReportes(emptyList(), true)) } }
        .collectAsState(initial = null)

    var id by remember { mutableStateOf("") }
    var equipo by remember { mutableStateOf("") }
    var descripcion by remember { mutableStateOf("") }
    var prioridad by remember { mutableStateOf("Media") }
    var idConsulta by remember { mutableStateOf("") }
    var consultado by remember { mutableStateOf<Reporte?>(null) }

    fun ejecutar(accion: suspend () -> ResultadoReporte) {
        alcance.launch {
            trabajando = true
            resultado = accion()
            trabajando = false
        }
    }

    Column(
        Modifier.fillMaxSize().verticalScroll(rememberScrollState())
            .fillMaxWidth().wrapContentWidth(Alignment.CenterHorizontally).widthIn(max = 600.dp)
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        if (lista?.sinConexion == true) {
            Tarjeta(ResultadoReporte(ResultadoReporte.Tipo.PENDIENTE, "Sin conexión con Firebase", "Se muestran los reportes guardados en el teléfono."))
        }

        Text("Nuevo reporte de falla", fontWeight = FontWeight.SemiBold, color = TEXTO)
        OutlinedTextField(id, { id = it.uppercase().trim() }, Modifier.fillMaxWidth(), label = { Text("ID (REP001)") }, singleLine = true)
        OutlinedTextField(equipo, { equipo = it }, Modifier.fillMaxWidth(), label = { Text("Equipo") }, singleLine = true)
        OutlinedTextField(descripcion, { descripcion = it }, Modifier.fillMaxWidth(), label = { Text("Descripción de la falla") })
        // FlowRow: si no caben en una fila (pantalla angosta o letra grande),
        // pasan al siguiente renglón en lugar de cortarse.
        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Reporte.PRIORIDADES.forEach { p ->
                FilterChip(selected = prioridad == p, onClick = { prioridad = p }, label = { Text(p) })
            }
        }
        Button(onClick = {
            ejecutar {
                repo.crear(Reporte(id, equipo, descripcion, prioridad, reportadoPor = usuarioFirebase)).also {
                    // Al guardarse, el formulario se vacía para el siguiente
                    // reporte. Antes los datos se quedaban y, al tocar Guardar
                    // otra vez, salía «ID repetido». Si no se guardó, se dejan
                    // para corregirlos sin volver a escribir todo.
                    if (it.tipo == ResultadoReporte.Tipo.EXITO) {
                        id = ""
                        equipo = ""
                        descripcion = ""
                        prioridad = "Media"
                    }
                }
            }
        }, enabled = !trabajando, modifier = Modifier.fillMaxWidth()) {
            Text(if (trabajando) "Guardando…" else "Guardar reporte")
        }

        resultado?.let { Tarjeta(it) }

        Text("Consultar por ID", fontWeight = FontWeight.SemiBold, color = TEXTO)
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            OutlinedTextField(idConsulta, { idConsulta = it.uppercase().trim() }, Modifier.weight(1f), label = { Text("ID") }, singleLine = true)
            OutlinedButton(onClick = {
                alcance.launch {
                    val (r, problema) = repo.consultar(idConsulta)
                    consultado = r
                    resultado = problema ?: ResultadoReporte(ResultadoReporte.Tipo.EXITO, "Reporte encontrado", "${r!!.id} · ${r.equipo}")
                }
            }, modifier = Modifier.padding(top = 8.dp)) { Text("Consultar") }
        }
        consultado?.let { FilaReporte(it, null, null) }

        val reportes = lista?.reportes.orEmpty()
        Text("Reportes activos (${reportes.size})", fontWeight = FontWeight.SemiBold, color = TEXTO)
        if (lista == null) Text("Cargando…", color = TENUE)
        reportes.forEach { r ->
            FilaReporte(
                r,
                onPrioridad = { p -> ejecutar { repo.cambiarPrioridad(r.id, p) } },
                onEliminar = { ejecutar { repo.eliminar(r.id).also { if (consultado?.id == r.id) consultado = null } } },
            )
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun FilaReporte(r: Reporte, onPrioridad: ((String) -> Unit)?, onEliminar: (() -> Unit)?) {
    Card(Modifier.fillMaxWidth(), colors = CardDefaults.cardColors(containerColor = Color.White)) {
        Column(Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Row {
                Text("${r.id} · ${r.equipo}", fontWeight = FontWeight.SemiBold, color = TEXTO, modifier = Modifier.weight(1f))
                Text(r.prioridad, fontWeight = FontWeight.Bold, color = colorPrioridad(r.prioridad))
            }
            Text(r.descripcion, fontSize = 14.sp, color = TEXTO)
            Text("${r.estado} · ${r.reportadoPor}", fontSize = 12.sp, color = TENUE)
            if (r.pendiente) Text("Pendiente de sincronizar con Firebase", fontSize = 12.sp, color = AMBAR)
            if (onPrioridad != null && onEliminar != null) {
                FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    Reporte.PRIORIDADES.forEach { p ->
                        FilterChip(selected = r.prioridad == p, onClick = { if (r.prioridad != p) onPrioridad(p) }, label = { Text(p, fontSize = 12.sp) })
                    }
                    OutlinedButton(onClick = onEliminar) { Text("Eliminar", color = ROJO, fontSize = 12.sp) }
                }
            }
        }
    }
}

@Composable
private fun Tarjeta(r: ResultadoReporte) {
    val (fondo, texto) = when (r.tipo) {
        ResultadoReporte.Tipo.EXITO -> Color(0xFFE6F4EA) to VERDE
        ResultadoReporte.Tipo.PENDIENTE -> Color(0xFFFFF4E0) to AMBAR
        ResultadoReporte.Tipo.ERROR -> Color(0xFFFDECEA) to ROJO
    }
    Card(Modifier.fillMaxWidth(), colors = CardDefaults.cardColors(containerColor = fondo)) {
        Column(Modifier.padding(12.dp)) {
            Text(r.titulo, fontWeight = FontWeight.Bold, color = texto)
            Text(r.detalle, fontSize = 14.sp, color = TEXTO)
        }
    }
}

private fun colorPrioridad(p: String) = when (p) {
    "Alta" -> ROJO
    "Media" -> AMBAR
    else -> AZUL
}
