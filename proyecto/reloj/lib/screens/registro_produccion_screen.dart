import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../services/produccion.dart';
import '../theme.dart';
import '../widgets/watch_shell.dart';

/// Pr6, Actividad 2 — El panadero indica cuántas piezas salieron y cuántas se
/// echaron a perder; el reloj genera un registro con un ID nuevo y lo manda al
/// teléfono con DataClient. La validación (rango de piezas, merma ≤ piezas)
/// la hace el teléfono al recibirlo.
class RegistroProduccionScreen extends StatefulWidget {
  const RegistroProduccionScreen({
    super.key,
    required this.service,
    required this.info,
  });
  final ProduccionService service;
  final InfoProduccion info;

  @override
  State<RegistroProduccionScreen> createState() =>
      _RegistroProduccionScreenState();
}

class _RegistroProduccionScreenState extends State<RegistroProduccionScreen> {
  late int _piezas = widget.info.rendimiento.round().clamp(1, _maxPiezas);
  int _merma = 0;
  bool _enviando = false;
  String? _error;

  /// Pr7, DEF-01: los contadores respetan las mismas reglas que valida el
  /// teléfono (piezas de 1 a 3 veces el rendimiento y 0 ≤ merma ≤ piezas),
  /// para que el panadero no pueda capturar un registro que se va a rechazar.
  int get _maxPiezas {
    final maximo = (widget.info.rendimiento * 3).floor();
    return maximo < 1 ? 1 : maximo;
  }

  void _cambiarPiezas(int valor) => setState(() {
    _piezas = valor.clamp(1, _maxPiezas);
    if (_merma > _piezas) _merma = _piezas;
  });

  void _cambiarMerma(int valor) =>
      setState(() => _merma = valor.clamp(0, _piezas));

  Future<void> _enviar() async {
    setState(() {
      _enviando = true;
      _error = null;
    });
    try {
      await widget.service.registrar(piezas: _piezas, merma: _merma);
      HapticFeedback.mediumImpact();
      if (mounted) Navigator.of(context).pop(true);
    } on PlatformException catch (e) {
      setState(() {
        _enviando = false;
        _error = e.message;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    return WatchShell(
      child: ListView(
        padding: WatchShell.listPadding(context),
        children: [
          Text(
            widget.info.receta,
            textAlign: TextAlign.center,
            style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w700),
          ),
          const SizedBox(height: 6),
          _Contador(
            etiqueta: 'Piezas buenas',
            valor: _piezas,
            minimo: 1,
            maximo: _maxPiezas,
            alCambiar: _cambiarPiezas,
          ),
          const SizedBox(height: 6),
          _Contador(
            etiqueta: 'Merma',
            valor: _merma,
            minimo: 0,
            maximo: _piezas,
            alCambiar: _cambiarMerma,
          ),
          const SizedBox(height: 8),
          if (_error != null)
            Text(
              _error!,
              textAlign: TextAlign.center,
              style: const TextStyle(
                fontSize: 11,
                color: LevalerieColors.critical,
              ),
            ),
          FilledButton.icon(
            onPressed: _enviando ? null : _enviar,
            icon: _enviando
                ? const SizedBox(
                    width: 14,
                    height: 14,
                    child: CircularProgressIndicator(strokeWidth: 1.5),
                  )
                : const Icon(Icons.send, size: 16),
            label: const Text('Enviar'),
          ),
          TextButton(
            onPressed: _enviando ? null : () => Navigator.of(context).pop(),
            child: const Text('Cancelar'),
          ),
        ],
      ),
    );
  }
}

/// Contador táctil para el reloj: botones grandes de −/+ en lugar de teclado.
/// Un toque largo suma o resta 10. Al llegar a [minimo] o [maximo] el botón
/// correspondiente se desactiva (Pr7, DEF-01).
class _Contador extends StatelessWidget {
  const _Contador({
    required this.etiqueta,
    required this.valor,
    required this.minimo,
    required this.maximo,
    required this.alCambiar,
  });
  final String etiqueta;
  final int valor;
  final int minimo;
  final int maximo;
  final ValueChanged<int> alCambiar;

  @override
  Widget build(BuildContext context) {
    return Column(
      children: [
        Text(
          etiqueta,
          style: const TextStyle(
            fontSize: 11,
            color: LevalerieColors.textMuted,
          ),
        ),
        Row(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            GestureDetector(
              onLongPress: valor > minimo ? () => alCambiar(valor - 10) : null,
              child: IconButton.filledTonal(
                tooltip: 'Restar (mantén para −10)',
                icon: const Icon(Icons.remove),
                onPressed: valor > minimo ? () => alCambiar(valor - 1) : null,
              ),
            ),
            SizedBox(
              width: 56,
              child: Text(
                '$valor',
                textAlign: TextAlign.center,
                style: const TextStyle(
                  fontSize: 22,
                  fontWeight: FontWeight.w700,
                ),
              ),
            ),
            GestureDetector(
              onLongPress: valor < maximo ? () => alCambiar(valor + 10) : null,
              child: IconButton.filledTonal(
                tooltip: 'Sumar (mantén para +10)',
                icon: const Icon(Icons.add),
                onPressed: valor < maximo ? () => alCambiar(valor + 1) : null,
              ),
            ),
          ],
        ),
      ],
    );
  }
}
