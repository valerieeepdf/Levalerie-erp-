import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import 'api/api_client.dart';
import 'models.dart';
import 'screens/alerts_screen.dart';
import 'screens/login_screen.dart';
import 'screens/produccion_screen.dart';
import 'services/agitar.dart';
import 'services/alert_monitor.dart';
import 'services/background_check.dart';
import 'services/produccion.dart';
import 'services/task_alert.dart';
import 'theme.dart';
import 'widgets/watch_shell.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  // Revisión de alertas en segundo plano (WorkManager).
  await BackgroundCheck.initialize();
  runApp(const LevalerieWatchApp());
}

/// App complementaria del reloj inteligente de Levalerie (Reporte §3–§5):
/// recibe las alertas de stock crítico y compras pendientes generadas por el
/// backend Fastify y permite consultar rápidamente el stock.
class LevalerieWatchApp extends StatefulWidget {
  const LevalerieWatchApp({super.key});

  @override
  State<LevalerieWatchApp> createState() => _LevalerieWatchAppState();
}

enum _Phase { starting, login, home }

class _LevalerieWatchAppState extends State<LevalerieWatchApp>
    with WidgetsBindingObserver {
  final _api = ApiClient();
  final _notifier = TaskAlertNotifier();
  final _navigatorKey = GlobalKey<NavigatorState>();
  // Pr5/Pr6: órdenes del teléfono de producción y registros de producción.
  final _produccion = ProduccionService();
  bool _produccionAbierta = false;
  _Phase _phase = _Phase.starting;
  AlertMonitor? _monitor;
  String? _loginNotice;

  /// V-05: false si el usuario negó el permiso de notificaciones; la pantalla de
  /// alertas lo avisa y ofrece abrir los ajustes. null = aún no se sabe.
  bool? _notificacionesActivas;

  /// D2: agitar el reloj actualiza las alertas (acelerómetro, solo en primer plano).
  late final _agitar = SensorAgitar(_alAgitar);

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    // Si el encargado inicia una producción con la app abierta, se muestra
    // la pantalla de Producción (el reloj ya vibró en el servicio).
    _produccion.alIniciar = () {
      if (_phase == _Phase.home && !_produccionAbierta) _abrirProduccion();
    };
    _restore();
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _agitar.detener();
    super.dispose();
  }

  /// Al volver de los ajustes (o de otra app) se revisa otra vez el permiso, y el
  /// acelerómetro solo escucha con la app en primer plano.
  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) {
      if (_phase == _Phase.home) {
        _revisarNotificaciones();
        _agitar.iniciar();
      }
    } else if (state == AppLifecycleState.paused) {
      _agitar.detener();
    }
  }

  Future<void> _revisarNotificaciones() async {
    final activas = await _notifier.hasPermission();
    if (mounted && activas != _notificacionesActivas) {
      setState(() => _notificacionesActivas = activas);
    }
  }

  void _alAgitar() {
    final monitor = _monitor;
    if (_phase != _Phase.home || monitor == null || monitor.loading) return;
    // Registro sin datos personales: sirve de evidencia en las pruebas (D2).
    debugPrint('LevalerieSensor: sacudida detectada, actualizando alertas');
    HapticFeedback.mediumImpact();
    monitor.refresh();
  }

  Future<void> _abrirProduccion() async {
    final navigator = _navigatorKey.currentState;
    if (navigator == null || _produccionAbierta) return;
    _produccionAbierta = true;
    await navigator.push(
      MaterialPageRoute(builder: (_) => ProduccionScreen(service: _produccion)),
    );
    _produccionAbierta = false;
  }

  Future<void> _restore() async {
    bool restored = false;
    try {
      restored = await _api.restoreSession();
    } on ApiException {
      // Sin conexión al abrir: se pide iniciar sesión cuando vuelva la red.
    }
    if (restored) {
      _startSession();
    } else {
      setState(() => _phase = _Phase.login);
    }
  }

  void _startSession() {
    final monitor = AlertMonitor(_api);
    monitor.onNewAlerts(_onNewAlerts);
    monitor.addListener(() {
      if (monitor.sessionExpired && identical(monitor, _monitor)) {
        _endSession(notice: 'La sesión expiró. Inicia sesión de nuevo.');
      }
    });
    setState(() {
      _monitor = monitor;
      _phase = _Phase.home;
      _loginNotice = null;
    });
    monitor.start();
    // Android 13+ pide permiso para notificar (canal TaskAlert, Pr4). Si ya se
    // negó, Android no vuelve a preguntar: la pantalla lo avisa (V-05).
    _notifier.requestPermission().then((_) => _revisarNotificaciones());
    _agitar.iniciar();
    // Sigue revisando alertas cada 15 min aunque la app quede en segundo plano.
    BackgroundCheck.schedule();
  }

  /// Alertas nuevas (Reporte §3): notificación del sistema en el canal
  /// TaskAlert con su patrón de vibración. Solo si no se pudo notificar (p.ej.
  /// permiso denegado) se usa la vibración háptica como respaldo.
  Future<void> _onNewAlerts(List<StockAlert> nuevas) async {
    if (await _notifier.notify(nuevas)) return;
    HapticFeedback.vibrate();
    if (nuevas.any((a) => a.severity == AlertSeverity.critical)) {
      Future.delayed(const Duration(milliseconds: 350), HapticFeedback.vibrate);
    }
  }

  Future<void> _logout() async {
    await _api.logout();
    await BackgroundCheck.cancel();
    await AlertStore.clear();
    await _notifier.cancelAll();
    _endSession();
  }

  void _endSession({String? notice}) {
    _agitar.detener();
    final monitor = _monitor;
    _monitor = null;
    monitor?.stop();
    _navigatorKey.currentState?.popUntil((route) => route.isFirst);
    setState(() {
      _phase = _Phase.login;
      _loginNotice = notice;
    });
    // Se libera cuando el árbol ya no escucha al monitor.
    WidgetsBinding.instance.addPostFrameCallback((_) => monitor?.dispose());
  }

  @override
  Widget build(BuildContext context) {
    final Widget home = switch (_phase) {
      _Phase.starting => const WatchShell(
        child: Center(child: CircularProgressIndicator()),
      ),
      _Phase.login => LoginScreen(
        api: _api,
        onLoggedIn: _startSession,
        notice: _loginNotice,
      ),
      _Phase.home => AlertsScreen(
        monitor: _monitor!,
        userName: _api.user?.name ?? '',
        onLogout: _logout,
        searchStock: _api.quickStock,
        onProduccion: _abrirProduccion,
        notificacionesActivas: _notificacionesActivas ?? true,
        onActivarNotificaciones: _notifier.openSettings,
      ),
    };

    return MaterialApp(
      title: 'Levalerie Reloj',
      navigatorKey: _navigatorKey,
      debugShowCheckedModeBanner: false,
      theme: buildWatchTheme(),
      home: home,
    );
  }
}
