import 'package:task_alert/task_alert.dart';

import '../models.dart';

/// Convierte las alertas nuevas en notificaciones del canal TaskAlert (Pr4).
/// Lo usan la app abierta y la tarea de segundo plano.
class TaskAlertNotifier {
  Future<bool> requestPermission() => TaskAlert.requestPermission();

  Future<bool> hasPermission() => TaskAlert.hasPermission();

  Future<bool> openSettings() => TaskAlert.openSettings();

  /// Devuelve false si no se pudo notificar (p.ej. permiso denegado).
  Future<bool> notify(List<StockAlert> nuevas) {
    if (nuevas.isEmpty) return Future.value(true);
    final critical = nuevas.any((a) => a.severity == AlertSeverity.critical);

    if (nuevas.length == 1) {
      final alert = nuevas.first;
      return TaskAlert.show(
        key: alert.id,
        title: alert.title,
        text: alert.message,
        critical: critical,
      );
    }
    // Varias alertas a la vez: una sola notificación resumen.
    return TaskAlert.show(
      key: 'resumen',
      title: '${nuevas.length} alertas nuevas en Levalerie',
      text: nuevas.map((a) => a.title).take(3).join(' · '),
      lines: [for (final a in nuevas) '${a.title} — ${a.message}'],
      critical: critical,
    );
  }

  Future<void> cancelAll() => TaskAlert.cancelAll();
}
