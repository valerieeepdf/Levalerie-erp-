// Pr8, pruebas unitarias del reloj: estado de la producción que manda Kotlin
// (InfoProduccion). Es la lógica que decide si el panadero puede registrar y
// cuánto duró la producción que se envía al teléfono.
import 'package:flutter_test/flutter_test.dart';
import 'package:levalerie_reloj/services/produccion.dart';

Map<String, dynamic> mapa({
  String estado = 'FINALIZADA',
  bool registrada = false,
  int acumuladoMs = 600000,
  int inicioMs = 0,
}) => {
  'estado': estado,
  'estadoTexto': 'Finalizada',
  'receta': 'Conchas 03881',
  'rendimiento': 10,
  'unidad': 'PIEZA',
  'insumos': [
    {'nombre': 'Harina de trigo', 'cantidad': 1.5, 'unidad': 'KG'},
  ],
  'acumuladoMs': acumuladoMs,
  'inicioMs': inicioMs,
  'ultimoComando': 'FINALIZAR',
  'ultimoMensaje': 'Producción finalizada',
  'ultimoAceptado': true,
  'registrada': registrada,
};

void main() {
  group('Caso válido', () {
    test('una producción finalizada y sin registrar se puede registrar', () {
      final info = InfoProduccion.deMapa(mapa());
      expect(info.estado, EstadoProduccion.finalizada);
      expect(info.rendimiento, 10.0);
      expect(info.insumos.single.nombre, 'Harina de trigo');
      expect(info.puedeRegistrar, isTrue);
      expect(info.duracion(DateTime(2026, 12, 2)), const Duration(minutes: 10));
    });
  });

  group('Casos límite', () {
    test('ya registrada: no se puede registrar dos veces', () {
      expect(
        InfoProduccion.deMapa(mapa(registrada: true)).puedeRegistrar,
        isFalse,
      );
    });

    test('en pausa: la duración no avanza aunque pase el tiempo', () {
      final info = InfoProduccion.deMapa(
        mapa(estado: 'EN_PAUSA', acumuladoMs: 15000, inicioMs: 1000),
      );
      expect(
        info.duracion(DateTime.fromMillisecondsSinceEpoch(999999999)),
        const Duration(seconds: 15),
      );
      expect(info.puedeRegistrar, isFalse);
    });

    test('en curso: suma lo acumulado y el tiempo desde el último inicio', () {
      final info = InfoProduccion.deMapa(
        mapa(estado: 'EN_CURSO', acumuladoMs: 15000, inicioMs: 100000),
      );
      expect(
        info.duracion(DateTime.fromMillisecondsSinceEpoch(160000)),
        const Duration(seconds: 75),
      );
    });
  });

  group('Casos inválidos', () {
    test('estado desconocido se trata como «sin producción»', () {
      final info = InfoProduccion.deMapa(mapa(estado: 'REINICIAR'));
      expect(info.estado, EstadoProduccion.sinProduccion);
      expect(info.puedeRegistrar, isFalse);
    });

    test('mapa vacío (Kotlin sin datos) no truena y usa valores seguros', () {
      final info = InfoProduccion.deMapa({});
      expect(info.estado, EstadoProduccion.sinProduccion);
      expect(info.receta, '');
      expect(info.rendimiento, 0);
      expect(info.insumos, isEmpty);
      expect(info.puedeRegistrar, isFalse);
    });

    test('insumo sin cantidad: error de tipo (dato corrupto)', () {
      final m = mapa()
        ..['insumos'] = [
          {'nombre': 'Azúcar', 'unidad': 'KG'},
        ];
      expect(() => InfoProduccion.deMapa(m), throwsA(isA<TypeError>()));
    });
  });
}
