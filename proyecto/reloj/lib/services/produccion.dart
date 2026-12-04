import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';

/// Insumo de la receta que mandó el teléfono de producción.
class InsumoReceta {
  InsumoReceta(this.nombre, this.cantidad, this.unidad);
  final String nombre;
  final double cantidad;
  final String unidad;
}

enum EstadoProduccion { sinProduccion, enCurso, enPausa, finalizada }

/// Estado de la producción tal como lo guarda Kotlin (Produccion.kt).
class InfoProduccion {
  InfoProduccion({
    required this.estado,
    required this.estadoTexto,
    required this.receta,
    required this.rendimiento,
    required this.unidad,
    required this.insumos,
    required this.acumuladoMs,
    required this.inicioMs,
    required this.ultimoComando,
    required this.ultimoMensaje,
    required this.ultimoAceptado,
    required this.registrada,
    required this.resultadoRegistro,
    required this.resultadoTitulo,
    required this.resultadoDetalle,
  });

  final EstadoProduccion estado;
  final String estadoTexto;
  final String receta;
  final double rendimiento;
  final String unidad;
  final List<InsumoReceta> insumos;
  final int acumuladoMs;
  final int inicioMs;
  final String ultimoComando;
  final String ultimoMensaje;
  final bool ultimoAceptado;
  final bool registrada;

  /// Pr6: respuesta del teléfono al último registro: GUARDADO, DUPLICADO,
  /// INVALIDO, o ENVIADO mientras no contesta.
  final String resultadoRegistro;
  final String resultadoTitulo;
  final String resultadoDetalle;

  /// Tiempo transcurrido de la producción (sin contar las pausas).
  Duration duracion(DateTime ahora) => Duration(
    milliseconds:
        acumuladoMs +
        (estado == EstadoProduccion.enCurso
            ? ahora.millisecondsSinceEpoch - inicioMs
            : 0),
  );

  bool get puedeRegistrar =>
      estado == EstadoProduccion.finalizada && !registrada;

  factory InfoProduccion.deMapa(Map<dynamic, dynamic> m) => InfoProduccion(
    estado: switch (m['estado']) {
      'EN_CURSO' => EstadoProduccion.enCurso,
      'EN_PAUSA' => EstadoProduccion.enPausa,
      'FINALIZADA' => EstadoProduccion.finalizada,
      _ => EstadoProduccion.sinProduccion,
    },
    estadoTexto: m['estadoTexto'] as String? ?? '',
    receta: m['receta'] as String? ?? '',
    rendimiento: (m['rendimiento'] as num?)?.toDouble() ?? 0,
    unidad: m['unidad'] as String? ?? '',
    insumos: [
      for (final i in (m['insumos'] as List? ?? const []))
        InsumoReceta(
          (i as Map)['nombre'] as String,
          (i['cantidad'] as num).toDouble(),
          i['unidad'] as String,
        ),
    ],
    acumuladoMs: (m['acumuladoMs'] as num?)?.toInt() ?? 0,
    inicioMs: (m['inicioMs'] as num?)?.toInt() ?? 0,
    ultimoComando: m['ultimoComando'] as String? ?? '',
    ultimoMensaje: m['ultimoMensaje'] as String? ?? '',
    ultimoAceptado: m['ultimoAceptado'] as bool? ?? true,
    registrada: m['registrada'] as bool? ?? false,
    resultadoRegistro: m['resultadoRegistro'] as String? ?? '',
    resultadoTitulo: m['resultadoTitulo'] as String? ?? '',
    resultadoDetalle: m['resultadoDetalle'] as String? ?? '',
  );
}

/// Registro que sigue en el reloj esperando que el teléfono lo procese (Pr6).
class RegistroPendiente {
  RegistroPendiente(this.id, this.receta, this.piezas);
  final String id;
  final String receta;
  final int piezas;
}

/// Puente con Kotlin (canal com.levalerie/produccion):
/// - Pr5: el estado cambia cuando el teléfono manda Iniciar/Pausar/Finalizar
///   (ProduccionListenerService.kt) y Kotlin avisa con "cambio".
/// - Pr6: registrar la producción con DataClient y consultar los pendientes.
class ProduccionService extends ChangeNotifier {
  ProduccionService() {
    _canal.setMethodCallHandler((call) async {
      if (call.method == 'cambio') {
        _actualizar(InfoProduccion.deMapa(call.arguments as Map));
      }
    });
    refrescar();
  }

  static const _canal = MethodChannel('com.levalerie/produccion');

  InfoProduccion? _info;
  InfoProduccion? get info => _info;

  /// Se llama cuando el teléfono inicia una producción con la app abierta.
  VoidCallback? alIniciar;

  void _actualizar(InfoProduccion nueva) {
    final antes = _info;
    _info = nueva;
    notifyListeners();
    final recienIniciada =
        nueva.estado == EstadoProduccion.enCurso &&
        nueva.ultimoComando == 'INICIAR' &&
        nueva.ultimoAceptado &&
        antes?.estado != EstadoProduccion.enCurso;
    if (recienIniciada) alIniciar?.call();
  }

  Future<void> refrescar() async {
    final mapa = await _canal.invokeMapMethod<dynamic, dynamic>('estado');
    if (mapa != null) _actualizar(InfoProduccion.deMapa(mapa));
  }

  /// Publica el registro con DataClient. Devuelve el id generado.
  Future<String> registrar({required int piezas, required int merma}) async {
    final id = await _canal.invokeMethod<String>('registrar', {
      'piezas': piezas,
      'merma': merma,
    });
    await refrescar();
    return id!;
  }

  /// Prueba de duplicados: reenvía el último registro con el mismo id.
  Future<String> reenviarUltimo() async =>
      (await _canal.invokeMethod<String>('reenviarUltimo'))!;

  Future<List<RegistroPendiente>> pendientes() async {
    final lista = await _canal.invokeListMethod<dynamic>('pendientes') ?? [];
    return [
      for (final p in lista)
        RegistroPendiente(
          (p as Map)['id'] as String,
          p['receta'] as String,
          (p['piezas'] as num).toInt(),
        ),
    ];
  }
}
