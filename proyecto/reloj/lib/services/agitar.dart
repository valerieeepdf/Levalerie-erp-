import 'dart:async';
import 'dart:math';

import 'package:sensors_plus/sensors_plus.dart';

/// Detecta una sacudida a partir de lecturas del acelerómetro (m/s², con gravedad).
///
/// En reposo el acelerómetro mide ~9.81 m/s² (solo la gravedad). Una sacudida es
/// una lectura que se aleja de la gravedad más de [umbral]. Para que un golpe
/// suelto no cuente, se piden [picos] lecturas así dentro de [ventana]; después
/// de detectar una sacudida se ignoran las lecturas durante [pausa].
///
/// Es lógica pura (sin sensores) para poder probarla con lecturas simuladas.
class DetectorAgitar {
  DetectorAgitar({
    this.umbral = 8.0,
    this.picos = 2,
    this.ventana = const Duration(milliseconds: 800),
    this.pausa = const Duration(seconds: 2),
  });

  static const gravedad = 9.81;

  final double umbral;
  final int picos;
  final Duration ventana;
  final Duration pausa;

  final List<DateTime> _recientes = [];
  DateTime? _ultimaSacudida;

  /// Registra una lectura; devuelve true si con ella se completa una sacudida.
  bool registrar(double x, double y, double z, DateTime hora) {
    final ultima = _ultimaSacudida;
    if (ultima != null && hora.difference(ultima) < pausa) return false;

    final desviacion = (sqrt(x * x + y * y + z * z) - gravedad).abs();
    if (desviacion < umbral) return false;

    _recientes
      ..add(hora)
      ..removeWhere((t) => hora.difference(t) > ventana);
    if (_recientes.length < picos) return false;

    _recientes.clear();
    _ultimaSacudida = hora;
    return true;
  }
}

/// Escucha el acelerómetro del reloj y llama a [alAgitar] con cada sacudida.
///
/// Pr 11-12 / revisión D2 (sensores): agitar el reloj actualiza las alertas, útil
/// con las manos ocupadas en masa. El acelerómetro no requiere permiso en
/// Android; se usa a ~15 Hz (SensorInterval.uiInterval) y solo mientras la app
/// está en primer plano, para no gastar batería.
class SensorAgitar {
  SensorAgitar(this.alAgitar, {DetectorAgitar? detector})
    : _detector = detector ?? DetectorAgitar();

  final void Function() alAgitar;
  final DetectorAgitar _detector;
  StreamSubscription<AccelerometerEvent>? _sub;

  bool get activo => _sub != null;

  void iniciar() {
    if (_sub != null) return;
    _sub = accelerometerEventStream(samplingPeriod: SensorInterval.uiInterval)
        .listen(
          (e) {
            if (_detector.registrar(e.x, e.y, e.z, DateTime.now())) alAgitar();
          },
          // Reloj sin acelerómetro: la función simplemente no está disponible.
          onError: (_) => detener(),
          cancelOnError: true,
        );
  }

  void detener() {
    _sub?.cancel();
    _sub = null;
  }
}
