import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../services/produccion.dart';
import '../theme.dart';
import '../widgets/watch_shell.dart';
import '../widgets/watch_ui.dart';
import 'registro_produccion_screen.dart';

String _formatoDuracion(Duration d) {
  final h = d.inHours;
  final m = d.inMinutes.remainder(60).toString().padLeft(2, '0');
  final s = d.inSeconds.remainder(60).toString().padLeft(2, '0');
  return h > 0 ? '$h:$m:$s' : '$m:$s';
}

String _cantidad(double n) =>
    n == n.roundToDouble() ? n.toInt().toString() : n.toStringAsFixed(2);

String _unidad(String u) => switch (u) {
  'PIEZA' => 'pzas',
  'KG' => 'kg',
  'G' => 'g',
  'L' => 'L',
  'ML' => 'ml',
  _ => u.toLowerCase(),
};

/// Pr5 — Pantalla de Producción del reloj del panadero: muestra la receta que
/// mandó el encargado desde el teléfono, el estado (En curso, En pausa,
/// Finalizada) y los insumos. Pr6 — al finalizar permite registrar las piezas
/// producidas y la merma.
class ProduccionScreen extends StatefulWidget {
  const ProduccionScreen({super.key, required this.service});
  final ProduccionService service;

  @override
  State<ProduccionScreen> createState() => _ProduccionScreenState();
}

class _ProduccionScreenState extends State<ProduccionScreen> {
  Timer? _reloj;
  List<RegistroPendiente> _pendientes = const [];
  String? _aviso;

  @override
  void initState() {
    super.initState();
    widget.service.refrescar();
    _revisarPendientes();
    // Cronómetro y revisión de registros pendientes de sincronizar.
    _reloj = Timer.periodic(const Duration(seconds: 1), (t) {
      if (t.tick % 3 == 0) _revisarPendientes();
      setState(() {});
    });
  }

  Future<void> _revisarPendientes() async {
    final lista = await widget.service.pendientes();
    if (mounted) setState(() => _pendientes = lista);
  }

  Future<void> _registrar(InfoProduccion info) async {
    final enviado = await Navigator.of(context).push<bool>(
      MaterialPageRoute(
        builder: (_) =>
            RegistroProduccionScreen(service: widget.service, info: info),
      ),
    );
    if (enviado == true) {
      setState(() => _aviso = null);
      _revisarPendientes();
    }
  }

  /// Reenvía el último registro con el mismo ID: el teléfono lo reconoce
  /// como duplicado y no lo guarda dos veces.
  Future<void> _reenviar() async {
    try {
      await widget.service.reenviarUltimo();
      setState(() => _aviso = 'Reenviado con el mismo ID');
    } on PlatformException catch (e) {
      setState(() => _aviso = e.message);
    }
    _revisarPendientes();
  }

  @override
  void dispose() {
    _reloj?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return WatchShell(
      child: ListenableBuilder(
        listenable: widget.service,
        builder: (context, _) {
          final info = widget.service.info;
          if (info == null) {
            return const Center(child: CircularProgressIndicator());
          }
          final color = switch (info.estado) {
            EstadoProduccion.enCurso => LevalerieColors.ok,
            EstadoProduccion.enPausa => LevalerieColors.warning,
            EstadoProduccion.finalizada => LevalerieColors.blueLight,
            EstadoProduccion.sinProduccion => LevalerieColors.textMuted,
          };
          final icono = switch (info.estado) {
            EstadoProduccion.enCurso => Icons.play_circle,
            EstadoProduccion.enPausa => Icons.pause_circle,
            EstadoProduccion.finalizada => Icons.check_circle,
            EstadoProduccion.sinProduccion => Icons.bakery_dining,
          };

          return ListView(
            padding: WatchShell.listPadding(context),
            children: [
              const SizedBox(height: 6),
              Center(
                child: IconoCirculo(icon: icono, color: color, size: 38),
              ),
              const SizedBox(height: 2),
              Text(
                info.estadoTexto,
                textAlign: TextAlign.center,
                // Blanco sobre el fondo azul; el color del estado va en el
                // ícono y en el borde del cronómetro.
                style: const TextStyle(
                  fontSize: 13,
                  fontWeight: FontWeight.w700,
                  color: Colors.white,
                ),
              ),
              if (info.receta.isNotEmpty) ...[
                const SizedBox(height: 4),
                Text(
                  info.receta,
                  textAlign: TextAlign.center,
                  style: const TextStyle(
                    fontSize: 15,
                    fontWeight: FontWeight.w700,
                  ),
                ),
                Text(
                  'Rinde ${_cantidad(info.rendimiento)} ${_unidad(info.unidad)}',
                  textAlign: TextAlign.center,
                  style: const TextStyle(
                    fontSize: 11,
                    color: LevalerieColors.textMuted,
                  ),
                ),
                const SizedBox(height: 6),
                Center(
                  child: Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 16,
                      vertical: 4,
                    ),
                    decoration: BoxDecoration(
                      borderRadius: BorderRadius.circular(30),
                      border: Border.all(color: color, width: 2),
                    ),
                    child: Text(
                      _formatoDuracion(info.duracion(DateTime.now())),
                      style: const TextStyle(
                        fontSize: 22,
                        fontFeatures: [FontFeature.tabularFigures()],
                      ),
                    ),
                  ),
                ),
              ] else
                const Padding(
                  padding: EdgeInsets.symmetric(vertical: 8),
                  child: Text(
                    'El encargado inicia la producción desde su teléfono.',
                    textAlign: TextAlign.center,
                    style: TextStyle(fontSize: 12),
                  ),
                ),
              const SizedBox(height: 4),
              _UltimaOrden(info: info),
              if (info.insumos.isNotEmpty &&
                  info.estado != EstadoProduccion.finalizada) ...[
                const SizedBox(height: 8),
                const Text(
                  'Insumos',
                  textAlign: TextAlign.center,
                  style: TextStyle(
                    fontSize: 11,
                    color: LevalerieColors.textMuted,
                  ),
                ),
                for (final i in info.insumos)
                  Padding(
                    padding: const EdgeInsets.symmetric(vertical: 2),
                    child: Row(
                      children: [
                        Expanded(
                          child: Text(
                            i.nombre,
                            style: const TextStyle(fontSize: 12),
                            overflow: TextOverflow.ellipsis,
                          ),
                        ),
                        Text(
                          '${_cantidad(i.cantidad)} ${_unidad(i.unidad)}',
                          style: const TextStyle(
                            fontSize: 12,
                            fontWeight: FontWeight.w600,
                          ),
                        ),
                      ],
                    ),
                  ),
              ],
              const SizedBox(height: 8),
              _ResultadoRegistro(info: info),
              if (info.puedeRegistrar)
                AnchoReloj(
                  fraccion: 0.82,
                  child: FilledButton.icon(
                    onPressed: () => _registrar(info),
                    icon: const Icon(Icons.edit_note, size: 18),
                    label: TextoBoton(
                      info.resultadoRegistro == 'INVALIDO'
                          ? 'Corregir registro'
                          : 'Registrar producción',
                    ),
                  ),
                ),
              if (info.registrada && info.resultadoRegistro != 'ENVIADO') ...[
                TextButton(
                  onPressed: _reenviar,
                  child: const Text(
                    'Reenviar registro',
                    style: TextStyle(fontSize: 11),
                  ),
                ),
              ],
              if (_aviso != null)
                Text(
                  _aviso!,
                  textAlign: TextAlign.center,
                  style: const TextStyle(
                    fontSize: 11,
                    color: LevalerieColors.blueLight,
                  ),
                ),
              if (_pendientes.isNotEmpty)
                Padding(
                  padding: const EdgeInsets.only(top: 4),
                  child: Row(
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: [
                      const Icon(
                        Icons.sync_problem,
                        size: 14,
                        color: LevalerieColors.warning,
                      ),
                      const SizedBox(width: 4),
                      Flexible(
                        child: Text(
                          '${_pendientes.length} pendiente${_pendientes.length == 1 ? '' : 's'} de sincronizar',
                          style: const TextStyle(
                            fontSize: 11,
                            color: LevalerieColors.warning,
                          ),
                        ),
                      ),
                    ],
                  ),
                ),
              const SizedBox(height: 8),
              Center(
                child: IconButton.filledTonal(
                  tooltip: 'Volver',
                  icon: const Icon(Icons.arrow_back),
                  onPressed: () => Navigator.of(context).pop(),
                ),
              ),
            ],
          );
        },
      ),
    );
  }
}

class _UltimaOrden extends StatelessWidget {
  const _UltimaOrden({required this.info});
  final InfoProduccion info;

  @override
  Widget build(BuildContext context) {
    if (info.ultimoComando.isEmpty) return const SizedBox.shrink();
    final color = info.ultimoAceptado
        ? LevalerieColors.textMuted
        : LevalerieColors.critical;
    // «FINALIZAR» → «Finalizar»; con margen lateral extra porque cae en la
    // parte baja del círculo, donde la pantalla es más angosta.
    final comando =
        info.ultimoComando[0] + info.ultimoComando.substring(1).toLowerCase();
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 16),
      child: Text(
        '$comando · ${info.ultimoMensaje}',
        textAlign: TextAlign.center,
        style: TextStyle(fontSize: 11, color: color),
      ),
    );
  }
}

/// Pr6: lo que contestó el teléfono del último registro enviado.
class _ResultadoRegistro extends StatelessWidget {
  const _ResultadoRegistro({required this.info});
  final InfoProduccion info;

  @override
  Widget build(BuildContext context) {
    if (info.resultadoRegistro.isEmpty) return const SizedBox.shrink();
    final (color, icono) = switch (info.resultadoRegistro) {
      'GUARDADO' => (LevalerieColors.ok, Icons.check_circle),
      'DUPLICADO' => (LevalerieColors.warning, Icons.content_copy),
      'INVALIDO' => (LevalerieColors.critical, Icons.error),
      _ => (LevalerieColors.blueLight, Icons.sync),
    };
    return Padding(
      padding: const EdgeInsets.fromLTRB(14, 0, 14, 6),
      child: Column(
        children: [
          Row(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              Icon(icono, size: 14, color: color),
              const SizedBox(width: 4),
              Flexible(
                child: Text(
                  info.resultadoTitulo,
                  style: TextStyle(
                    fontSize: 12,
                    fontWeight: FontWeight.w700,
                    color: color,
                  ),
                ),
              ),
            ],
          ),
          Text(
            info.resultadoDetalle,
            textAlign: TextAlign.center,
            style: const TextStyle(fontSize: 10, color: LevalerieColors.text),
          ),
        ],
      ),
    );
  }
}
