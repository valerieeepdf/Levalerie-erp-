package com.levalerie.produccion

import android.os.Build
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL

/** Backend en la nube (Render + Neon, HTTPS): funciona sin la PC encendida. */
const val SERVIDOR_NUBE = "https://levalerie-api.onrender.com"

fun servidorPorDefecto(): String = SERVIDOR_NUBE

/**
 * Backend local de la PC, por si se quiere probar sin la nube: en el emulador
 * es 10.0.2.2; en un teléfono real, localhost con «adb reverse tcp:3000 tcp:3000».
 * Las dos están permitidas por HTTP en network_security_config.xml.
 */
fun servidorLocal(): String =
    if (esEmulador()) "http://10.0.2.2:3000" else "http://localhost:3000"

private fun esEmulador(): Boolean =
    Build.FINGERPRINT.startsWith("generic") || Build.FINGERPRINT.contains("emulator") ||
        Build.PRODUCT.startsWith("sdk_") || Build.HARDWARE.contains("ranchu") ||
        Build.HARDWARE.contains("goldfish")

class ApiException(mensaje: String) : Exception(mensaje)

/**
 * Cliente mínimo del backend Fastify de Levalerie. El access token JWT vive
 * solo en memoria (igual que en la web y el reloj); al cerrar la app hay que
 * volver a iniciar sesión.
 */
class ApiCliente(private val servidor: String = servidorPorDefecto()) {


    private var token: String? = null

    /**
     * Pr 11-12 (V-01): cookie de refresh que el servidor manda en el login. Antes se
     * descartaba (HttpURLConnection no guarda cookies) y la sesión quedaba viva 7 días
     * en el servidor aunque el usuario pulsara «Salir». Se guarda solo en memoria para
     * poder revocarla en logout().
     */
    private var cookieRefresh: String? = null
    var usuario: String? = null
        private set

    suspend fun login(email: String, password: String) {
        val respuesta = peticion(
            "POST", "/users/login",
            JSONObject().put("email", email).put("password", password),
        )
        val user = respuesta.getJSONObject("user")
        val rol = user.getString("role")
        // GET /recipes solo lo permiten ADMIN e INVENTARIO.
        if (rol != "ADMIN" && rol != "INVENTARIO") {
            throw ApiException("Tu usuario ($rol) no puede consultar recetas.")
        }
        token = respuesta.getString("accessToken")
        usuario = user.getString("name")
    }

    /**
     * Cierra la sesión también en el servidor: POST /users/logout con la cookie de
     * refresh, que el backend revoca. Si no hay red, la sesión local se borra igual.
     */
    suspend fun logout() {
        val cookie = cookieRefresh
        token = null
        usuario = null
        cookieRefresh = null
        if (cookie != null) {
            runCatching { peticion("POST", "/users/logout", JSONObject(), cookie = cookie) }
        }
    }

    suspend fun recetasActivas(): List<Receta> {
        val json = peticion("GET", "/recipes?status=activo")
        val lista = json.getJSONArray("recipes")
        return (0 until lista.length()).map { Receta.deBackend(lista.getJSONObject(it)) }
    }

    private suspend fun peticion(
        metodo: String,
        ruta: String,
        cuerpo: JSONObject? = null,
        cookie: String? = null,
    ): JSONObject =
        withContext(Dispatchers.IO) {
            val conexion = (URL(servidor + ruta).openConnection() as HttpURLConnection).apply {
                requestMethod = metodo
                connectTimeout = 60000 // el servidor gratis tarda hasta ~50 s en despertar
                readTimeout = 60000
                setRequestProperty("Accept", "application/json")
                token?.let { setRequestProperty("Authorization", "Bearer $it") }
                cookie?.let { setRequestProperty("Cookie", it) }
            }
            try {
                if (cuerpo != null) {
                    conexion.doOutput = true
                    conexion.setRequestProperty("Content-Type", "application/json")
                    conexion.outputStream.use { it.write(cuerpo.toString().toByteArray()) }
                }
                val codigo = conexion.responseCode
                if (ruta == "/users/login" && codigo in 200..299) {
                    cookieRefresh = conexion.headerFields["Set-Cookie"].orEmpty()
                        .firstOrNull { it.startsWith("$COOKIE_REFRESH=") }
                        ?.substringBefore(';')
                }
                val texto = (if (codigo in 200..299) conexion.inputStream else conexion.errorStream)
                    ?.bufferedReader()?.use { it.readText() }.orEmpty()
                if (codigo !in 200..299) {
                    val mensaje = runCatching { JSONObject(texto).optString("message") }.getOrNull()
                        ?.takeIf { it.isNotBlank() }
                    throw ApiException(
                        when {
                            codigo == 401 && ruta == "/users/login" -> mensaje ?: "Credenciales inválidas."
                            codigo == 401 -> "La sesión expiró. Inicia sesión de nuevo."
                            codigo == 429 -> "Demasiados intentos. Espera un minuto."
                            else -> mensaje ?: "Error $codigo del servidor."
                        },
                    )
                }
                JSONObject(texto)
            } catch (e: IOException) {
                throw ApiException("Sin conexión con el servidor de Levalerie.")
            } finally {
                conexion.disconnect()
            }
        }

    private companion object {
        const val COOKIE_REFRESH = "levalerie_refresh"
    }
}
