import 'package:flutter/services.dart';

/// Acceso desde Dart al canal de notificaciones nativo "TaskAlert" (Pr4),
/// implementado en Kotlin (android/src/main/kotlin/.../TaskAlertPlugin.kt).
/// Funciona tanto con la app abierta como en la tarea de segundo plano.
class TaskAlert {
  static const _channel = MethodChannel('com.levalerie/task_alert');

  /// Pide el permiso de notificaciones (Android 13+, requiere la app abierta).
  static Future<bool> requestPermission() => _call('requestPermission');

  static Future<bool> hasPermission() => _call('hasPermission');

  /// Abre los ajustes de notificaciones de la app (Pr 11-12, V-05).
  static Future<bool> openSettings() => _call('openSettings');

  /// Muestra una notificación. Con [lines] se muestra como resumen de varias
  /// alertas. Devuelve false si no se pudo (p.ej. sin permiso).
  static Future<bool> show({
    required String key,
    required String title,
    required String text,
    List<String> lines = const [],
    bool critical = false,
  }) => _call('show', {
    'key': key,
    'title': title,
    'text': text,
    'lines': lines,
    'critical': critical,
  });

  static Future<bool> cancelAll() => _call('cancelAll');

  static Future<bool> _call(String method, [Map<String, Object>? args]) async {
    try {
      return await _channel.invokeMethod<bool>(method, args) ?? false;
    } on PlatformException {
      return false;
    } on MissingPluginException {
      return false;
    }
  }
}
