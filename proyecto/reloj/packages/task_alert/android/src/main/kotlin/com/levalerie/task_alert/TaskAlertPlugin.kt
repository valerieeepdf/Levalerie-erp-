package com.levalerie.task_alert

import android.Manifest
import android.app.Activity
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.provider.Settings
import android.content.pm.PackageManager
import android.media.AudioAttributes
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.VibrationAttributes
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import io.flutter.embedding.engine.plugins.FlutterPlugin
import io.flutter.embedding.engine.plugins.activity.ActivityAware
import io.flutter.embedding.engine.plugins.activity.ActivityPluginBinding
import io.flutter.plugin.common.MethodCall
import io.flutter.plugin.common.MethodChannel

/**
 * Pr4 — Notificación: canal "TaskAlert" con importancia normal.
 *
 * Se eligió importancia NORMAL (IMPORTANCE_DEFAULT) porque las alertas de la
 * panadería deben notificarse sin ser invasivas ni interrumpir al personal:
 * aparecen en la lista de notificaciones con sonido/vibración, pero sin
 * ventana emergente sobre lo que se esté haciendo (eso sería IMPORTANCE_HIGH).
 *
 * Es un plugin (y no código dentro de MainActivity) para que funcione en los
 * dos casos:
 *  - con la app abierta (motor de Flutter de la Activity), y
 *  - en segundo plano, desde la tarea periódica de WorkManager, que corre en
 *    otro motor de Flutter sin Activity. Flutter registra los plugins en
 *    ambos motores automáticamente.
 */
class TaskAlertPlugin : FlutterPlugin, MethodChannel.MethodCallHandler, ActivityAware {

    companion object {
        const val CHANNEL_ID = "TaskAlert"
        const val METHOD_CHANNEL = "com.levalerie/task_alert"
        private const val PERMISSION_REQUEST = 4001
        private const val SUMMARY_ID = 4000

        // Vibración del canal: dos pulsos cortos (alerta normal).
        private val CHANNEL_PATTERN = longArrayOf(0, 250, 150, 250)

        // Alerta crítica (sin existencias): tres pulsos largos, distinguible
        // sin mirar la pantalla.
        private val CRITICAL_PATTERN = longArrayOf(0, 450, 150, 450, 150, 450)
    }

    private lateinit var channel: MethodChannel
    private lateinit var context: Context
    private var activity: Activity? = null

    override fun onAttachedToEngine(binding: FlutterPlugin.FlutterPluginBinding) {
        context = binding.applicationContext
        createTaskAlertChannel()
        channel = MethodChannel(binding.binaryMessenger, METHOD_CHANNEL)
        channel.setMethodCallHandler(this)
    }

    override fun onDetachedFromEngine(binding: FlutterPlugin.FlutterPluginBinding) {
        channel.setMethodCallHandler(null)
    }

    override fun onAttachedToActivity(binding: ActivityPluginBinding) {
        activity = binding.activity
    }

    override fun onDetachedFromActivityForConfigChanges() {
        activity = null
    }

    override fun onReattachedToActivityForConfigChanges(binding: ActivityPluginBinding) {
        activity = binding.activity
    }

    override fun onDetachedFromActivity() {
        activity = null
    }

    override fun onMethodCall(call: MethodCall, result: MethodChannel.Result) {
        when (call.method) {
            "requestPermission" -> {
                requestNotificationPermission()
                result.success(hasNotificationPermission())
            }
            "hasPermission" -> result.success(hasNotificationPermission())
            // Pr 11-12 (V-05): si el usuario negó el permiso, Android ya no vuelve a
            // preguntar; la app lleva a los ajustes para que lo active ahí.
            "openSettings" -> result.success(openNotificationSettings())
            "show" -> {
                val key = call.argument<String>("key") ?: ""
                val title = call.argument<String>("title") ?: "Levalerie"
                val text = call.argument<String>("text") ?: ""
                val lines = call.argument<List<String>>("lines") ?: emptyList()
                val critical = call.argument<Boolean>("critical") ?: false
                result.success(showTaskAlert(key, title, text, lines, critical))
            }
            "cancelAll" -> {
                NotificationManagerCompat.from(context).cancelAll()
                result.success(true)
            }
            else -> result.notImplemented()
        }
    }

    /**
     * Abre los ajustes de notificaciones de la app; si el reloj no tiene esa
     * pantalla, abre la información de la app (desde ahí se llega a Permisos).
     */
    private fun openNotificationSettings(): Boolean {
        val base = activity ?: context
        val intents = listOf(
            Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS)
                .putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName),
            Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:${context.packageName}")),
        )
        for (intent in intents) {
            if (activity == null) intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            try {
                base.startActivity(intent)
                return true
            } catch (_: Exception) {
                // Siguiente opción.
            }
        }
        return false
    }

    /** Crea el canal TaskAlert (idempotente). Requerido desde Android 8. */
    private fun createTaskAlertChannel() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        val channel = NotificationChannel(
            CHANNEL_ID,
            "TaskAlert",
            NotificationManager.IMPORTANCE_DEFAULT,
        ).apply {
            description = "Alertas de stock crítico y compras pendientes de Levalerie"
            enableVibration(true)
            vibrationPattern = CHANNEL_PATTERN
        }
        context.getSystemService(NotificationManager::class.java).createNotificationChannel(channel)
    }

    private fun hasNotificationPermission(): Boolean =
        Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU ||
            ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) ==
            PackageManager.PERMISSION_GRANTED

    /** Android 13+ exige pedir permiso en tiempo de ejecución (requiere la app abierta). */
    private fun requestNotificationPermission() {
        val current = activity ?: return
        if (!hasNotificationPermission() && Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            current.requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), PERMISSION_REQUEST)
        }
    }

    /**
     * Muestra una notificación en el canal TaskAlert.
     * - Una alerta: `key` (id estable de la alerta) hace que la misma alerta
     *   reemplace su notificación en vez de duplicarse.
     * - Varias a la vez: una sola notificación resumen, una línea por alerta.
     */
    private fun showTaskAlert(
        key: String,
        title: String,
        text: String,
        lines: List<String>,
        critical: Boolean,
    ): Boolean {
        if (!hasNotificationPermission()) return false

        val builder = NotificationCompat.Builder(context, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_task_alert)
            .setContentTitle(title)
            .setContentText(text)
            .setPriority(NotificationCompat.PRIORITY_DEFAULT)
            .setCategory(NotificationCompat.CATEGORY_REMINDER)
            .setColor(0xFF5B8DB8.toInt())
            .setAutoCancel(true)
            .setVibrate(CHANNEL_PATTERN)

        // Al tocar la notificación se abre la app.
        context.packageManager.getLaunchIntentForPackage(context.packageName)?.let { launch ->
            builder.setContentIntent(
                PendingIntent.getActivity(
                    context,
                    0,
                    launch,
                    PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
                ),
            )
        }

        if (lines.isNotEmpty()) {
            val inbox = NotificationCompat.InboxStyle().setBigContentTitle(title)
            lines.take(6).forEach { inbox.addLine(it) }
            if (lines.size > 6) inbox.setSummaryText("+${lines.size - 6} más")
            builder.setStyle(inbox)
        } else {
            builder.setStyle(NotificationCompat.BigTextStyle().bigText(text))
        }

        val id = if (lines.isNotEmpty()) SUMMARY_ID else key.hashCode()
        try {
            NotificationManagerCompat.from(context).notify(id, builder.build())
        } catch (e: SecurityException) {
            return false
        }

        // El sistema vibra primero con el patrón estándar de la notificación;
        // la vibración de «crítica» va después para que no la cancele.
        if (critical) Handler(Looper.getMainLooper()).postDelayed({ vibrateCritical() }, 1200)
        return true
    }

    private fun vibrateCritical() {
        val vibrator: Vibrator = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            (context.getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as VibratorManager).defaultVibrator
        } else {
            @Suppress("DEPRECATION")
            context.getSystemService(Context.VIBRATOR_SERVICE) as Vibrator
        }
        if (!vibrator.hasVibrator()) return
        // Se declara como vibración de ALARMA. Probado en el emulador Wear OS 5:
        // - sin tipo (UNKNOWN), Android la ignora con la app en segundo plano
        //   («ignored_background»), justo cuando la lanza WorkManager;
        // - como NOTIFICATION, Wear OS la bloquea siempre («ignored_app_ops»),
        //   porque la vibración de las notificaciones la controla el sistema.
        // ALARM sí se permite en segundo plano y corresponde a una alerta crítica
        // (insumo sin existencias); las alertas normales solo usan la vibración
        // estándar de la notificación.
        val efecto = VibrationEffect.createWaveform(CRITICAL_PATTERN, -1)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            vibrator.vibrate(efecto, VibrationAttributes.createForUsage(VibrationAttributes.USAGE_ALARM))
        } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            @Suppress("DEPRECATION")
            vibrator.vibrate(
                efecto,
                AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).build(),
            )
        } else {
            @Suppress("DEPRECATION")
            vibrator.vibrate(CRITICAL_PATTERN, -1)
        }
    }
}
