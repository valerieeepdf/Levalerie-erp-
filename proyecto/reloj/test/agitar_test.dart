// Revisión del proyecto (D2, sensores): detección de la sacudida del reloj con
// lecturas simuladas del acelerómetro.
import 'package:flutter_test/flutter_test.dart';
import 'package:levalerie_reloj/services/agitar.dart';

void main() {
  final t0 = DateTime(2026, 12, 3, 10);
  DateTime ms(int n) => t0.add(Duration(milliseconds: n));

  test('en reposo (solo gravedad) no detecta nada', () {
    final d = DetectorAgitar();
    for (var i = 0; i < 50; i++) {
      expect(d.registrar(0, 0, 9.81, ms(i * 66)), isFalse);
    }
  });

  test('un golpe suelto no cuenta como sacudida', () {
    final d = DetectorAgitar();
    expect(d.registrar(20, 0, 9.81, ms(0)), isFalse);
    expect(d.registrar(0, 0, 9.81, ms(66)), isFalse);
  });

  test('dos picos dentro de la ventana son una sacudida', () {
    final d = DetectorAgitar();
    expect(d.registrar(20, 0, 9.81, ms(0)), isFalse);
    expect(d.registrar(-18, 2, 9.81, ms(300)), isTrue);
  });

  test('dos picos muy separados no son una sacudida', () {
    final d = DetectorAgitar();
    expect(d.registrar(20, 0, 9.81, ms(0)), isFalse);
    expect(d.registrar(20, 0, 9.81, ms(1500)), isFalse);
  });

  test('después de una sacudida hay una pausa de 2 s', () {
    final d = DetectorAgitar();
    d.registrar(20, 0, 9.81, ms(0));
    expect(d.registrar(20, 0, 9.81, ms(200)), isTrue);
    expect(d.registrar(20, 0, 9.81, ms(400)), isFalse);
    expect(d.registrar(20, 0, 9.81, ms(600)), isFalse);
    expect(d.registrar(20, 0, 9.81, ms(2400)), isFalse);
    expect(d.registrar(20, 0, 9.81, ms(2600)), isTrue);
  });

  test('la caída libre (casi 0 m/s²) también se aleja de la gravedad', () {
    final d = DetectorAgitar();
    d.registrar(0, 0, 0.5, ms(0));
    expect(d.registrar(0, 0, 0.5, ms(100)), isTrue);
  });
}
