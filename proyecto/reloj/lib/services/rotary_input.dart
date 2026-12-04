import 'dart:async';

import 'package:flutter/services.dart';

/// Giros de la corona / bisel del reloj (Pr1: interacción propia del
/// dispositivo). MainActivity.kt reenvía cada giro como un desplazamiento en
/// píxeles lógicos (positivo = bajar).
class RotaryInput {
  static const _channel = MethodChannel('com.levalerie/rotary');
  static final _controller = StreamController<double>.broadcast();
  static bool _listening = false;

  static Stream<double> get scrolls {
    if (!_listening) {
      _listening = true;
      _channel.setMethodCallHandler((call) async {
        if (call.method == 'scroll') {
          _controller.add((call.arguments as num).toDouble());
        }
      });
    }
    return _controller.stream;
  }
}
