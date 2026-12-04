import 'package:flutter/widgets.dart';
import 'package:workmanager/workmanager.dart';

import '../api/api_client.dart';
import 'alert_monitor.dart';
import 'task_alert.dart';

/// Revisión de alertas en segundo plano (WorkManager de Android).
///
/// Con la app abierta, [AlertMonitor] consulta cada 60 s. Cuando la app pasa
/// a segundo plano, Android la congela y ese temporizador se detiene; esta
/// tarea periódica sigue revisando aunque la app esté cerrada y notifica por
/// el canal TaskAlert. Android no permite programarla con una frecuencia
/// menor a 15 minutos.
class BackgroundCheck {
  static const uniqueName = 'levalerie-revisar-alertas';
  static const taskName = 'revisarAlertas';
  static const frequency = Duration(minutes: 15);

  static Future<void> initialize() =>
      Workmanager().initialize(callbackDispatcher);

  static Future<void> schedule() => Workmanager().registerPeriodicTask(
    uniqueName,
    taskName,
    frequency: frequency,
    // Sin restricción de red a propósito: NetworkType.connected exige
    // internet "validado" por Android, y el backend de la panadería puede
    // estar en la red local sin salida a internet (o en 10.0.2.2 desde el
    // emulador), donde la tarea nunca correría. Si no hay conexión, run()
    // devuelve false y WorkManager reintenta más tarde.
    existingWorkPolicy: ExistingPeriodicWorkPolicy.update,
  );

  static Future<void> cancel() => Workmanager().cancelByUniqueName(uniqueName);

  /// Lo que hace cada ejecución. Devuelve true si terminó (aunque no hubiera
  /// alertas nuevas) para que WorkManager no la reintente sin necesidad.
  static Future<bool> run() async {
    // Si la app abierta consultó hace poco, ella ya notificó.
    if (await AlertStore.foregroundPolledWithin(const Duration(minutes: 2))) {
      return true;
    }

    final api = ApiClient();
    try {
      if (!await api.restoreSession(background: true)) return true;
      final fresh = await api.fetchAlerts();
      final nuevas = await AlertStore.saveAndDiff(fresh);
      if (nuevas.isNotEmpty) await TaskAlertNotifier().notify(nuevas);
      return true;
    } on OfflineException {
      return false; // WorkManager reintentará más tarde.
    } on ApiException {
      return true;
    }
  }
}

/// Punto de entrada del isolate de segundo plano (debe ser una función de
/// nivel superior marcada como entry-point).
@pragma('vm:entry-point')
void callbackDispatcher() {
  Workmanager().executeTask((task, inputData) async {
    WidgetsFlutterBinding.ensureInitialized();
    return BackgroundCheck.run();
  });
}
