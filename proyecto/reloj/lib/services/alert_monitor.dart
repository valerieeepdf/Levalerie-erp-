import 'dart:async';
import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../api/api_client.dart';
import '../models.dart';

/// Datos de alertas guardados en el dispositivo. Los comparten la app
/// abierta ([AlertMonitor]) y la tarea de segundo plano (WorkManager), que
/// corren en isolates distintos: por eso se recarga antes de leer.
class AlertStore {
  static const _seenKey = 'alerts_seen_ids';
  static const _cacheKey = 'alerts_cache';
  static const _cacheTimeKey = 'alerts_cache_time';
  static const _foregroundPollKey = 'alerts_foreground_poll';

  /// Guarda la lista recibida y devuelve solo las alertas nuevas (no
  /// notificadas antes). Se conservan únicamente los ids que siguen activos:
  /// si una alerta se resuelve y vuelve a aparecer, se notifica otra vez.
  static Future<List<StockAlert>> saveAndDiff(List<StockAlert> fresh) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.reload();
    final seen = (prefs.getStringList(_seenKey) ?? []).toSet();
    final nuevas = fresh.where((a) => !seen.contains(a.id)).toList();

    await prefs.setStringList(_seenKey, fresh.map((a) => a.id).toList());
    await prefs.setString(
      _cacheKey,
      jsonEncode(fresh.map((a) => a.toJson()).toList()),
    );
    await prefs.setString(_cacheTimeKey, DateTime.now().toIso8601String());
    return nuevas;
  }

  static Future<(List<StockAlert>, DateTime?)> loadCache() async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.reload();
    final raw = prefs.getString(_cacheKey);
    if (raw == null) return (<StockAlert>[], null);
    final alerts = (jsonDecode(raw) as List)
        .map((a) => StockAlert.fromJson(a as Map<String, dynamic>))
        .toList();
    final time = prefs.getString(_cacheTimeKey);
    return (alerts, time != null ? DateTime.tryParse(time) : null);
  }

  /// La app abierta marca cada consulta; la tarea de fondo se salta su turno
  /// si la app consultó hace poco (evita notificar doble y renovar la sesión
  /// desde dos lugares a la vez).
  static Future<void> markForegroundPoll() async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_foregroundPollKey, DateTime.now().toIso8601String());
  }

  static Future<bool> foregroundPolledWithin(Duration window) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.reload();
    final raw = prefs.getString(_foregroundPollKey);
    final last = raw != null ? DateTime.tryParse(raw) : null;
    return last != null && DateTime.now().difference(last) < window;
  }

  /// Al cerrar sesión se borra lo guardado en el dispositivo.
  static Future<void> clear() async {
    final prefs = await SharedPreferences.getInstance();
    for (final key in [
      _seenKey,
      _cacheKey,
      _cacheTimeKey,
      _foregroundPollKey,
    ]) {
      await prefs.remove(key);
    }
  }
}

/// Consulta periódicamente `/alerts` mientras la app está abierta y detecta
/// cuáles son nuevas. Sin conexión, sigue mostrando las últimas alertas
/// conocidas con la hora de actualización.
class AlertMonitor extends ChangeNotifier {
  AlertMonitor(this._api, {this.interval = const Duration(seconds: 60)});

  final ApiClient _api;
  final Duration interval;

  /// Se llama con las alertas nuevas (para notificar / vibrar).
  final List<void Function(List<StockAlert> nuevas)> _listeners = [];

  Timer? _timer;
  List<StockAlert> alerts = [];
  DateTime? lastUpdated;
  bool loading = false;
  bool offline = false;
  bool sessionExpired = false;
  String? error;

  void onNewAlerts(void Function(List<StockAlert> nuevas) listener) =>
      _listeners.add(listener);

  Future<void> start() async {
    final (cached, time) = await AlertStore.loadCache();
    alerts = cached;
    lastUpdated = time;
    notifyListeners();
    await refresh();
    _timer?.cancel();
    _timer = Timer.periodic(interval, (_) => refresh());
  }

  void stop() {
    _timer?.cancel();
    _timer = null;
  }

  Future<void> refresh() async {
    if (loading) return;
    loading = true;
    notifyListeners();

    try {
      await AlertStore.markForegroundPoll();
      final fresh = await _api.fetchAlerts();
      final nuevas = await AlertStore.saveAndDiff(fresh);

      alerts = fresh;
      lastUpdated = DateTime.now();
      offline = false;
      error = null;
      if (nuevas.isNotEmpty) {
        for (final listener in _listeners) {
          listener(nuevas);
        }
      }
    } on SessionExpiredException {
      sessionExpired = true;
      stop();
    } on OfflineException {
      offline = true;
    } on ApiException catch (e) {
      error = e.message;
    } finally {
      loading = false;
      notifyListeners();
    }
  }

  @override
  void dispose() {
    stop();
    super.dispose();
  }
}
