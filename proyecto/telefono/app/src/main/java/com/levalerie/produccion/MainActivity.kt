package com.levalerie.produccion

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.layout.ContentScale
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.wrapContentWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.systemBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Tab
import androidx.compose.material3.TabRow
import androidx.compose.material3.TabRowDefaults
import androidx.compose.material3.TabRowDefaults.tabIndicatorOffset
import androidx.compose.ui.graphics.Brush
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.lifecycleScope
import com.google.android.gms.wearable.MessageClient
import com.google.android.gms.wearable.MessageEvent
import com.google.android.gms.wearable.Node
import com.google.android.gms.wearable.Wearable
import com.google.firebase.auth.FirebaseAuth
import com.levalerie.produccion.reportes.PestanaReportes
import com.levalerie.produccion.reportes.ReportesRepositorio
import com.levalerie.produccion.registros.BaseDatos
import com.levalerie.produccion.registros.Recepcion
import com.levalerie.produccion.registros.RegistroEntity
import com.levalerie.produccion.registros.ResultadoRecepcion
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.tasks.await
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/** Pr7, DEF-02: sin contestar un ping en este tiempo, el reloj se muestra «sin respuesta». */
private const val SIN_RESPUESTA_MS = 10_000L

/** Paleta de la página web de Levalerie (frontend/src/styles.scss), igual que el reloj. */
private object Colores {
    val azul = Color(0xFF5B7FA6) // --color-blue-dark: barra superior, como el menú de la web
    val azulMedio = Color(0xFF5B8DB8) // --color-blue
    val azulClaro = Color(0xFFD6E4F0) // --color-blue-light
    val fondo = Color(0xFFEBEBEB) // --color-gray: fondo de la web
    val texto = Color(0xFF2B2B2B) // --color-text
    val tenue = Color(0xFF6B7280) // --color-gray-dark
    val ok = Color(0xFF2E7D32) // --color-success
    val aviso = Color(0xFFB8860B) // --color-warning
    val error = Color(0xFFC0392B) // --color-danger
}

/**
 * Responsivo: en pantallas anchas (tableta, teléfono horizontal) el contenido
 * no se estira de orilla a orilla; se queda en una columna centrada de hasta
 * 600 dp, y en teléfonos normales ocupa todo el ancho.
 */
private fun Modifier.anchoContenido(max: Int = 600) =
    fillMaxWidth().wrapContentWidth(Alignment.CenterHorizontally).widthIn(max = max.dp)

/**
 * Logotipo «le valerie» (letra manuscrita del logo oficial). [blanco] para la
 * barra azul; café para los fondos claros.
 *
 * Responsivo: ocupa una [fraccion] del ancho disponible y la altura sale de la
 * proporción del logo (ContentScale.Fit), con un tope [anchoMaximo] para que en
 * tabletas o en horizontal no crezca de más.
 */
@Composable
private fun Marca(blanco: Boolean, fraccion: Float, anchoMaximo: Int) {
    Image(
        painter = painterResource(if (blanco) R.drawable.logo_blanco else R.drawable.logo_oscuro),
        contentDescription = "le valerie",
        contentScale = ContentScale.Fit,
        alignment = Alignment.CenterStart,
        modifier = Modifier.fillMaxWidth(fraccion).widthIn(max = anchoMaximo.dp),
    )
}

/** Resultado que muestra el teléfono después de enviar un comando (Pr5). */
data class Resultado(val titulo: String, val detalle: String, val tipo: Tipo) {
    enum class Tipo { ESPERANDO, ACEPTADO, RECHAZADO, ERROR }
}

/**
 * App del teléfono de producción de Levalerie. La usa el encargado:
 * - Pr5: elige una receta y manda Iniciar / Pausar / Finalizar al reloj del
 *   panadero con MessageClient, y muestra la confirmación del reloj.
 * - Pr6: recibe los registros de producción del reloj (RegistroListenerService)
 *   y muestra el historial guardado en Room.
 */
class MainActivity : ComponentActivity(), MessageClient.OnMessageReceivedListener {

    private val api = ApiCliente()
    private val messageClient by lazy { Wearable.getMessageClient(this) }
    private val nodeClient by lazy { Wearable.getNodeClient(this) }

    private val sesion = mutableStateOf<String?>(null)
    private val recetas = mutableStateOf<List<Receta>>(emptyList())
    private val cargando = mutableStateOf(false)
    private val error = mutableStateOf<String?>(null)
    private val seleccionada = mutableStateOf<Receta?>(null)
    private val reloj = mutableStateOf<Node?>(null)
    private val resultado = mutableStateOf<Resultado?>(null)
    private val bitacora = mutableStateListOf<String>()
    private var esperaRespuesta: Job? = null
    private var vigilancia: Job? = null
    /** Pr7, DEF-02: el reloj contestó un ping hace menos de [SIN_RESPUESTA_MS]. */
    private val responde = mutableStateOf(true)
    @Volatile private var ultimoContacto = 0L

    // Pr9: reportes de fallas de equipo en Cloud Firestore.
    private val reportes by lazy { ReportesRepositorio() }
    private val usuarioFirebase = mutableStateOf<String?>(null)
    private val errorFirebase = mutableStateOf<String?>(null)

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent {
            MaterialTheme(colorScheme = lightColorScheme(primary = Colores.azul, secondaryContainer = Colores.azulClaro)) {
                Surface(Modifier.fillMaxSize(), color = Colores.fondo) {
                    if (sesion.value == null) {
                        PantallaLogin(cargando.value, error.value, ::iniciarSesion)
                    } else {
                        PantallaPrincipal()
                    }
                }
            }
        }
    }

    override fun onResume() {
        super.onResume()
        messageClient.addListener(this)
        // Revisa cada 3 s si hay un reloj conectado y, si lo hay, le manda un
        // ping para comprobar que de verdad responde (Pr7, DEF-02).
        ultimoContacto = System.currentTimeMillis()
        vigilancia = lifecycleScope.launch {
            while (isActive) {
                val nodo = buscarReloj()
                reloj.value = nodo
                if (nodo != null) {
                    runCatching { messageClient.sendMessage(nodo.id, Protocolo.RUTA_PING, ByteArray(0)).await() }
                }
                responde.value = System.currentTimeMillis() - ultimoContacto < SIN_RESPUESTA_MS
                delay(3000)
            }
        }
    }

    override fun onPause() {
        messageClient.removeListener(this)
        vigilancia?.cancel()
        super.onPause()
    }

    // ---------- Backend ----------

    private fun iniciarSesion(email: String, password: String) {
        lifecycleScope.launch {
            cargando.value = true
            error.value = null
            try {
                api.login(email.trim(), password)
                sesion.value = api.usuario
                cargarRecetas()
                entrarAFirebase(email.trim(), password)
            } catch (e: ApiException) {
                error.value = e.message
            } finally {
                cargando.value = false
            }
        }
    }

    private fun cargarRecetas() {
        lifecycleScope.launch {
            cargando.value = true
            error.value = null
            try {
                val lista = api.recetasActivas()
                recetas.value = lista
                Recepcion.rendimientos = lista.associate { it.id to it.rendimiento }
                if (seleccionada.value == null) seleccionada.value = lista.firstOrNull()
            } catch (e: ApiException) {
                error.value = e.message
                if (e.message?.contains("sesión") == true) cerrarSesion()
            } finally {
                cargando.value = false
            }
        }
    }

    /**
     * Pr9: las reglas de Firestore solo dejan leer y escribir a usuarios del
     * personal autenticados en Firebase Auth (mismo correo que en Levalerie).
     */
    private suspend fun entrarAFirebase(email: String, password: String) {
        errorFirebase.value = null
        try {
            FirebaseAuth.getInstance().signInWithEmailAndPassword(email, password).await()
            usuarioFirebase.value = email
        } catch (e: Exception) {
            usuarioFirebase.value = null
            errorFirebase.value = "No se pudo entrar a Firebase con $email: ${e.message}"
        }
    }

    private fun cerrarSesion() {
        FirebaseAuth.getInstance().signOut()
        usuarioFirebase.value = null
        // Pr 11-12 (V-01): revoca la sesión en el servidor, no solo en memoria.
        lifecycleScope.launch { api.logout() }
        sesion.value = null
        recetas.value = emptyList()
        seleccionada.value = null
    }

    // ---------- Pr5: comandos al reloj ----------

    private suspend fun buscarReloj(): Node? = try {
        nodeClient.connectedNodes.await().firstOrNull()
    } catch (e: Exception) {
        null
    }

    /** Actividad 2: envía el comando y la receta al reloj con MessageClient. */
    private fun enviarComando(comando: String) {
        val receta = seleccionada.value
        lifecycleScope.launch {
            val nodo = buscarReloj()
            reloj.value = nodo
            if (nodo == null) {
                mostrar(comando, Resultado(
                    "Reloj no conectado",
                    "No hay ningún reloj vinculado. El comando $comando no se envió.",
                    Resultado.Tipo.ERROR,
                ))
                return@launch
            }
            if (!responde.value) {
                mostrar(comando, Resultado(
                    "Reloj sin respuesta",
                    "${nodo.displayName} no contesta. El comando $comando no se envió.",
                    Resultado.Tipo.ERROR,
                ))
                return@launch
            }
            val mensaje = JSONObject().put("comando", comando)
            if (receta != null) mensaje.put("receta", receta.aJson())
            try {
                messageClient.sendMessage(nodo.id, Protocolo.RUTA_COMANDO, mensaje.toString().toByteArray()).await()
            } catch (e: Exception) {
                mostrar(comando, Resultado("Error al enviar", e.message ?: e.toString(), Resultado.Tipo.ERROR))
                return@launch
            }
            resultado.value = Resultado(
                "Comando $comando enviado",
                "Esperando la confirmación de ${nodo.displayName}…",
                Resultado.Tipo.ESPERANDO,
            )
            esperaRespuesta?.cancel()
            esperaRespuesta = launch {
                delay(5000)
                mostrar(comando, Resultado("Sin respuesta", "El reloj no confirmó el comando $comando.", Resultado.Tipo.ERROR))
            }
        }
    }

    /** Actividad 4: confirmación que envía el reloj. */
    override fun onMessageReceived(evento: MessageEvent) {
        // Cualquier mensaje del reloj (pong o respuesta) indica que responde.
        ultimoContacto = System.currentTimeMillis()
        if (evento.path == Protocolo.RUTA_PONG) {
            runOnUiThread { responde.value = true }
            return
        }
        if (evento.path != Protocolo.RUTA_RESPUESTA) return
        esperaRespuesta?.cancel()
        val r = try {
            Respuesta.deBytes(evento.data)
        } catch (e: Exception) {
            mostrar("?", Resultado("Respuesta ilegible", e.message ?: "", Resultado.Tipo.ERROR))
            return
        }
        val receta = if (r.receta.isNotBlank()) " · ${r.receta}" else ""
        mostrar(
            r.comando,
            if (r.aceptado) {
                Resultado("Comando procesado: ${r.estado}", r.mensaje + receta, Resultado.Tipo.ACEPTADO)
            } else {
                Resultado("Comando rechazado", "${r.mensaje}. Estado del reloj: ${r.estado}", Resultado.Tipo.RECHAZADO)
            },
        )
    }

    private fun mostrar(comando: String, r: Resultado) {
        resultado.value = r
        val hora = SimpleDateFormat("HH:mm:ss", Locale.getDefault()).format(Date())
        bitacora.add(0, "$hora  $comando → ${r.titulo}")
        while (bitacora.size > 8) bitacora.removeAt(bitacora.lastIndex)
    }

    // ---------- Interfaz ----------

    @Composable
    private fun PantallaPrincipal() {
        var pestana by remember { mutableStateOf(0) }
        Column(Modifier.fillMaxSize().systemBarsPadding()) {
            Row(
                Modifier.fillMaxWidth().background(Colores.azul).padding(horizontal = 16.dp, vertical = 12.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Column(Modifier.weight(1f)) {
                    Marca(blanco = true, fraccion = 0.62f, anchoMaximo = 180)
                    Text(
                        "Producción · ${sesion.value.orEmpty()}", color = Colores.azulClaro, fontSize = 13.sp,
                        maxLines = 1, overflow = TextOverflow.Ellipsis,
                    )
                }
                Spacer(Modifier.width(8.dp))
                OutlinedButton(
                    onClick = ::cerrarSesion,
                    border = BorderStroke(1.dp, Color.White.copy(alpha = 0.6f)),
                ) { Text("Salir", color = Color.White, maxLines = 1) }
            }
            // Pestañas en el azul del menú de la web; la activa se marca en blanco.
            TabRow(
                selectedTabIndex = pestana,
                containerColor = Colores.azul,
                contentColor = Color.White,
                indicator = { pos ->
                    TabRowDefaults.SecondaryIndicator(Modifier.tabIndicatorOffset(pos[pestana]), height = 3.dp, color = Color.White)
                },
            ) {
                // Una sola línea: con letra grande se reduce con «…» en vez de
                // partir la palabra en dos renglones.
                Tab(selected = pestana == 0, onClick = { pestana = 0 }, text = { Text("Producción", maxLines = 1, overflow = TextOverflow.Ellipsis) })
                Tab(selected = pestana == 1, onClick = { pestana = 1 }, text = { Text("Historial", maxLines = 1, overflow = TextOverflow.Ellipsis) })
                Tab(selected = pestana == 2, onClick = { pestana = 2 }, text = { Text("Reportes", maxLines = 1, overflow = TextOverflow.Ellipsis) })
            }
            when (pestana) {
                0 -> PestanaProduccion()
                1 -> PestanaHistorial()
                else -> PestanaReportes(reportes, usuarioFirebase.value, errorFirebase.value)
            }
        }
    }

    @Composable
    private fun PestanaProduccion() {
        val receta = seleccionada.value
        Column(
            Modifier.fillMaxSize().verticalScroll(rememberScrollState()).anchoContenido().padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            EstadoReloj(reloj.value, responde.value)

            Row(verticalAlignment = Alignment.CenterVertically) {
                Text("Receta", fontWeight = FontWeight.SemiBold, color = Colores.texto, modifier = Modifier.weight(1f))
                if (cargando.value) CircularProgressIndicator(Modifier.size(18.dp), strokeWidth = 2.dp)
                TextButton(onClick = ::cargarRecetas) { Text("Actualizar") }
            }
            error.value?.let { Text(it, color = Colores.error) }
            if (recetas.value.isEmpty() && !cargando.value) {
                Text("No hay recetas activas en el sistema.", color = Colores.tenue)
            }
            recetas.value.forEach { r ->
                val elegida = r.id == receta?.id
                Card(
                    modifier = Modifier.fillMaxWidth().clickable { seleccionada.value = r },
                    colors = CardDefaults.cardColors(containerColor = if (elegida) Colores.azulClaro else Color.White),
                    border = if (elegida) BorderStroke(2.dp, Colores.azul) else null,
                ) {
                    Column(Modifier.padding(12.dp)) {
                        Text(r.nombre, fontWeight = FontWeight.SemiBold, color = Colores.texto)
                        Text(
                            "Rinde ${formatear(r.rendimiento)} ${unidad(r.unidad)} · ${r.insumos.size} insumos",
                            fontSize = 13.sp, color = Colores.tenue,
                        )
                    }
                }
            }

            Spacer(Modifier.height(4.dp))
            BotonComando("Iniciar producción", Colores.ok) { enviarComando(Protocolo.INICIAR) }
            BotonComando("Pausar producción", Colores.aviso) { enviarComando(Protocolo.PAUSAR) }
            BotonComando("Finalizar producción", Colores.error) { enviarComando(Protocolo.FINALIZAR) }
            // Demuestra la validación del reloj: este comando no existe y el reloj lo rechaza.
            OutlinedButton(onClick = { enviarComando("REINICIAR") }, modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp)) {
                Text("Enviar comando no reconocido", textAlign = TextAlign.Center)
            }

            resultado.value?.let { TarjetaResultado(it) }

            if (bitacora.isNotEmpty()) {
                Text("Comandos enviados", fontWeight = FontWeight.SemiBold, color = Colores.texto)
                bitacora.forEach { Text(it, fontSize = 13.sp, color = Colores.tenue) }
            }
        }
    }

    @Composable
    private fun PestanaHistorial() {
        val registros by remember { BaseDatos.de(applicationContext).registros().observarTodos() }
            .collectAsState(initial = emptyList())
        val recepciones by Recepcion.ultimos.collectAsState()

        Column(
            Modifier.fillMaxSize().verticalScroll(rememberScrollState()).anchoContenido().padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            recepciones.firstOrNull()?.let { TarjetaRecepcion(it) }

            val piezas = registros.sumOf { it.piezas }
            val merma = registros.sumOf { it.merma }
            Text(
                "${registros.size} registros · $piezas piezas · $merma de merma",
                fontWeight = FontWeight.SemiBold, color = Colores.texto,
            )
            if (registros.isEmpty()) {
                Text(
                    "Todavía no llegan registros. En el reloj, al finalizar una producción, usa «Registrar producción».",
                    color = Colores.tenue,
                )
            }
            registros.forEach { FilaRegistro(it) }

            if (recepciones.size > 1) {
                Spacer(Modifier.height(6.dp))
                Text("Últimas recepciones", fontWeight = FontWeight.SemiBold, color = Colores.texto)
                recepciones.drop(1).forEach {
                    Text("${hora(it.hora)}  ${it.titulo}: ${it.detalle}", fontSize = 12.sp, color = Colores.tenue)
                }
            }
        }
    }
}

// ---------- Componentes ----------

@Composable
private fun PantallaLogin(cargando: Boolean, error: String?, onEntrar: (String, String) -> Unit) {
    var email by remember { mutableStateOf("inventario@levalerie.test") }
    var password by remember { mutableStateOf("") }
    var verPassword by remember { mutableStateOf(false) }
    // Mismo fondo que el inicio de sesión de la web: degradado azul claro → gris.
    // Responsivo: el formulario se centra con un ancho máximo de 480 dp, así
    // no se estira en tabletas ni con el teléfono en horizontal.
    Column(
        Modifier.fillMaxSize()
            .background(Brush.linearGradient(listOf(Colores.azulClaro, Colores.fondo)))
            .systemBarsPadding().imePadding().verticalScroll(rememberScrollState())
            .anchoContenido(max = 480).padding(horizontal = 24.dp, vertical = 16.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        Spacer(Modifier.height(24.dp))
        Marca(blanco = false, fraccion = 0.75f, anchoMaximo = 320)
        Text("Teléfono de producción", fontSize = 18.sp, fontWeight = FontWeight.SemiBold, color = Colores.texto)
        Text(
            "Controla la producción de recetas en el reloj del panadero y recibe los registros de piezas producidas.",
            color = Colores.tenue,
        )
        OutlinedTextField(
            value = email, onValueChange = { email = it }, label = { Text("Correo") }, singleLine = true,
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Email), modifier = Modifier.fillMaxWidth(),
        )
        OutlinedTextField(
            value = password, onValueChange = { password = it }, label = { Text("Contraseña") }, singleLine = true,
            // Punto normal de Android (•); «●» se veía enorme en el teléfono.
            // El botón «Ver» permite revisar lo escrito.
            visualTransformation = if (verPassword) VisualTransformation.None else PasswordVisualTransformation(),
            trailingIcon = {
                TextButton(onClick = { verPassword = !verPassword }) {
                    Text(if (verPassword) "Ocultar" else "Ver", fontSize = 13.sp)
                }
            },
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password), modifier = Modifier.fillMaxWidth(),
        )
        error?.let { Text(it, color = Colores.error) }
        Button(
            onClick = { onEntrar(email, password) },
            enabled = !cargando && email.isNotBlank() && password.length >= 8,
            modifier = Modifier.fillMaxWidth().heightIn(min = 50.dp),
        ) {
            if (cargando) CircularProgressIndicator(Modifier.size(20.dp), color = Color.White, strokeWidth = 2.dp)
            else Text("Iniciar sesión")
        }
        Text("Solo pueden entrar usuarios con rol Administrador o Inventario.", fontSize = 12.sp, color = Colores.tenue)
    }
}

/**
 * Pr7, DEF-02: tres estados. Antes solo se usaba la lista de nodos de Wear OS,
 * que puede seguir mostrando el reloj aunque esté apagado; ahora también se
 * exige que el reloj haya contestado el último ping.
 */
@Composable
private fun EstadoReloj(reloj: Node?, responde: Boolean) {
    val (color, titulo, detalle) = when {
        reloj == null -> Triple(Colores.error, "Reloj no conectado", "Vincula el reloj del panadero para enviar comandos")
        !responde -> Triple(Colores.aviso, "Reloj sin respuesta", "${reloj.displayName} no contesta. Revisa que esté encendido y cerca.")
        else -> Triple(Colores.ok, "Reloj conectado", reloj.displayName)
    }
    Card(Modifier.fillMaxWidth(), colors = CardDefaults.cardColors(containerColor = Color.White)) {
        Row(Modifier.padding(14.dp), verticalAlignment = Alignment.CenterVertically) {
            Spacer(Modifier.size(12.dp).background(color, CircleShape))
            Spacer(Modifier.width(10.dp))
            Column {
                Text(titulo, fontWeight = FontWeight.SemiBold, color = Colores.texto)
                Text(detalle, fontSize = 13.sp, color = Colores.tenue)
            }
        }
    }
}

@Composable
private fun BotonComando(texto: String, color: Color, onClick: () -> Unit) {
    // Alto mínimo en lugar de fijo: con letra grande el botón crece en vez de
    // cortar el texto.
    Button(
        onClick = onClick,
        modifier = Modifier.fillMaxWidth().heightIn(min = 52.dp),
        colors = ButtonDefaults.buttonColors(containerColor = color),
    ) { Text(texto, fontSize = 16.sp, textAlign = TextAlign.Center) }
}

@Composable
private fun TarjetaResultado(r: Resultado) {
    val (fondo, texto) = when (r.tipo) {
        Resultado.Tipo.ESPERANDO -> Color(0xFFE3F2FD) to Color(0xFF1565C0)
        Resultado.Tipo.ACEPTADO -> Color(0xFFE8F5E9) to Colores.ok
        Resultado.Tipo.RECHAZADO -> Color(0xFFFFF8E1) to Colores.aviso
        Resultado.Tipo.ERROR -> Color(0xFFFFEBEE) to Colores.error
    }
    Card(Modifier.fillMaxWidth(), colors = CardDefaults.cardColors(containerColor = fondo)) {
        Column(Modifier.padding(14.dp)) {
            Text("Respuesta del reloj", fontSize = 12.sp, color = Colores.tenue)
            Text(r.titulo, fontSize = 18.sp, fontWeight = FontWeight.Bold, color = texto)
            Text(r.detalle, color = Colores.texto)
        }
    }
}

@Composable
private fun TarjetaRecepcion(r: ResultadoRecepcion) {
    val (fondo, texto) = when (r.tipo) {
        ResultadoRecepcion.Tipo.GUARDADO -> Color(0xFFE8F5E9) to Colores.ok
        ResultadoRecepcion.Tipo.DUPLICADO -> Color(0xFFFFF8E1) to Colores.aviso
        ResultadoRecepcion.Tipo.INVALIDO -> Color(0xFFFFEBEE) to Colores.error
    }
    Card(Modifier.fillMaxWidth(), colors = CardDefaults.cardColors(containerColor = fondo)) {
        Column(Modifier.padding(14.dp)) {
            Text("Último registro recibido · ${hora(r.hora)}", fontSize = 12.sp, color = Colores.tenue)
            Text(r.titulo, fontSize = 18.sp, fontWeight = FontWeight.Bold, color = texto)
            Text(r.detalle, color = Colores.texto)
        }
    }
}

@Composable
private fun FilaRegistro(r: RegistroEntity) {
    Card(Modifier.fillMaxWidth(), colors = CardDefaults.cardColors(containerColor = Color.White)) {
        Column(Modifier.padding(12.dp)) {
            Row {
                Text(r.receta, fontWeight = FontWeight.SemiBold, color = Colores.texto, modifier = Modifier.weight(1f))
                Text(fechaHora(r.fechaHora), fontSize = 12.sp, color = Colores.tenue)
            }
            Text(
                "${r.piezas} piezas · ${r.merma} de merma · ${duracion(r.duracionSeg)}",
                fontSize = 14.sp, color = Colores.texto,
            )
            Text("ID ${r.id.take(8)}…", fontSize = 11.sp, color = Colores.tenue)
        }
    }
}

private fun formatear(n: Double) = if (n % 1.0 == 0.0) n.toLong().toString() else "%.2f".format(n)

private fun unidad(u: String) = when (u) {
    "PIEZA" -> "piezas"
    else -> u.lowercase()
}

private fun hora(ms: Long) = SimpleDateFormat("HH:mm:ss", Locale.getDefault()).format(Date(ms))

private fun fechaHora(ms: Long) = SimpleDateFormat("dd/MM HH:mm", Locale.getDefault()).format(Date(ms))

private fun duracion(seg: Long): String {
    val h = seg / 3600
    val m = (seg % 3600) / 60
    val s = seg % 60
    return if (h > 0) "${h} h ${m} min" else if (m > 0) "${m} min ${s} s" else "${s} s"
}
