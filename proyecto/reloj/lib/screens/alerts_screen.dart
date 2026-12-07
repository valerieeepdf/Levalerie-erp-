import 'package:flutter/material.dart';

import '../models.dart';
import '../services/alert_monitor.dart';
import '../theme.dart';
import '../widgets/alert_style.dart';
import '../widgets/watch_shell.dart';
import '../widgets/watch_ui.dart';
import 'alert_detail_screen.dart';
import 'stock_screen.dart';

String _hhmm(DateTime t) =>
    '${t.hour.toString().padLeft(2, '0')}:${t.minute.toString().padLeft(2, '0')}';

/// Pantalla principal del reloj: alertas activas, de un vistazo.
class AlertsScreen extends StatelessWidget {
  const AlertsScreen({
    super.key,
    required this.monitor,
    required this.userName,
    required this.onLogout,
    required this.searchStock,
    required this.onProduccion,
    this.notificacionesActivas = true,
    this.onActivarNotificaciones,
  });

  final AlertMonitor monitor;
  final String userName;
  final VoidCallback onLogout;
  final StockSearch searchStock;

  /// Pr5: abre la pantalla de Producción (órdenes del teléfono del encargado).
  final VoidCallback onProduccion;

  /// V-05: si es false, se avisa que no llegarán notificaciones de alertas nuevas.
  final bool notificacionesActivas;
  final VoidCallback? onActivarNotificaciones;

  @override
  Widget build(BuildContext context) {
    return WatchShell(
      child: ListenableBuilder(
        listenable: monitor,
        builder: (context, _) {
          final alerts = monitor.alerts;
          final criticas = alerts
              .where((a) => a.severity == AlertSeverity.critical)
              .length;

          return RefreshIndicator(
            onRefresh: monitor.refresh,
            child: ListView(
              padding: WatchShell.listPadding(context),
              children: [
                _Header(
                  count: alerts.length,
                  criticas: criticas,
                  loading: monitor.loading,
                ),
                _StatusLine(monitor: monitor),
                if (!notificacionesActivas)
                  _AvisoNotificaciones(onActivar: onActivarNotificaciones),
                const SizedBox(height: 6),
                if (alerts.isEmpty)
                  const _AllGood()
                else
                  for (final alert in alerts)
                    _AlertTile(
                      alert: alert,
                      onTap: () => Navigator.of(context).push(
                        MaterialPageRoute(
                          builder: (_) => AlertDetailScreen(alert: alert),
                        ),
                      ),
                    ),
                const SizedBox(height: 8),
                Wrap(
                  // Wrap: con 4 botones de 48 dp la fila no cabe en una pantalla
                  // redonda pequeña; el último pasa al siguiente renglón.
                  alignment: WrapAlignment.center,
                  spacing: 8,
                  runSpacing: 6,
                  children: [
                    // Producción va en azul porque es la función principal
                    // del panadero; los demás botones quedan en gris.
                    IconButton.filled(
                      tooltip: 'Producción',
                      icon: const Icon(Icons.bakery_dining),
                      onPressed: onProduccion,
                    ),
                    IconButton.filledTonal(
                      tooltip: 'Consultar stock',
                      icon: const Icon(Icons.search),
                      onPressed: () => Navigator.of(context).push(
                        MaterialPageRoute(
                          builder: (_) => StockScreen(search: searchStock),
                        ),
                      ),
                    ),
                    IconButton.filledTonal(
                      tooltip: 'Actualizar',
                      icon: const Icon(Icons.refresh),
                      onPressed: monitor.loading ? null : monitor.refresh,
                    ),
                    IconButton.filledTonal(
                      tooltip: 'Cerrar sesión',
                      icon: const Icon(Icons.logout),
                      onPressed: onLogout,
                    ),
                  ],
                ),
                const SizedBox(height: 4),
                Text(
                  userName,
                  textAlign: TextAlign.center,
                  style: const TextStyle(
                    fontSize: 10,
                    color: LevalerieColors.textMuted,
                  ),
                ),
              ],
            ),
          );
        },
      ),
    );
  }
}

class _Header extends StatelessWidget {
  const _Header({
    required this.count,
    required this.criticas,
    required this.loading,
  });
  final int count;
  final int criticas;
  final bool loading;

  @override
  Widget build(BuildContext context) {
    return Column(
      children: [
        const Marca(fraccion: 0.42),
        const SizedBox(height: 4),
        AnilloAlertas(total: count, criticas: criticas, cargando: loading),
        const SizedBox(height: 4),
        if (criticas > 0)
          Etiqueta(
            texto: '$criticas sin existencias',
            color: LevalerieColors.critical,
            icon: Icons.error_outline,
          ),
      ],
    );
  }
}

class _StatusLine extends StatelessWidget {
  const _StatusLine({required this.monitor});
  final AlertMonitor monitor;

  @override
  Widget build(BuildContext context) {
    final updated = monitor.lastUpdated;
    final String text;
    final Color color;
    if (monitor.offline) {
      text = updated != null
          ? 'Sin conexión · datos de ${_hhmm(updated)}'
          : 'Sin conexión';
      color = LevalerieColors.warning;
    } else if (monitor.error != null) {
      text = monitor.error!;
      color = LevalerieColors.critical;
    } else {
      text = updated != null ? 'Actualizado ${_hhmm(updated)}' : 'Cargando…';
      color = LevalerieColors.textMuted;
    }
    return Row(
      mainAxisAlignment: MainAxisAlignment.center,
      children: [
        if (monitor.offline) ...[
          Icon(Icons.cloud_off, size: 12, color: color),
          const SizedBox(width: 3),
        ],
        Flexible(
          child: Text(
            text,
            textAlign: TextAlign.center,
            style: TextStyle(fontSize: 10, color: color),
          ),
        ),
      ],
    );
  }
}

class _AllGood extends StatelessWidget {
  const _AllGood();

  @override
  Widget build(BuildContext context) {
    return const Padding(
      padding: EdgeInsets.symmetric(vertical: 18),
      child: Column(
        children: [
          Icon(Icons.check_circle_outline, size: 34, color: LevalerieColors.ok),
          SizedBox(height: 4),
          Text('Todo en orden', style: TextStyle(fontSize: 13)),
        ],
      ),
    );
  }
}

class _AlertTile extends StatelessWidget {
  const _AlertTile({required this.alert, required this.onTap});
  final StockAlert alert;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final style = AlertStyle.of(alert);
    return Tarjeta(
      color: style.color,
      onTap: onTap,
      child: Row(
        children: [
          IconoCirculo(icon: style.icon, color: style.color, size: 30),
          const SizedBox(width: 8),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  alert.title,
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(
                    fontSize: 12.5,
                    fontWeight: FontWeight.w600,
                  ),
                ),
                Text(
                  alert.message,
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(
                    fontSize: 10.5,
                    color: LevalerieColors.cardMuted,
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

/// V-05 (Pr 11-12): sin permiso de notificaciones la app sigue mostrando las
/// alertas en pantalla, pero no puede avisar de las nuevas. Se explica y se
/// ofrece abrir los ajustes.
class _AvisoNotificaciones extends StatelessWidget {
  const _AvisoNotificaciones({this.onActivar});

  final VoidCallback? onActivar;

  @override
  Widget build(BuildContext context) {
    return Card(
      color: LevalerieColors.warning.withValues(alpha: 0.18),
      margin: const EdgeInsets.only(top: 6),
      child: InkWell(
        onTap: onActivar,
        borderRadius: BorderRadius.circular(12),
        child: const Padding(
          padding: EdgeInsets.symmetric(horizontal: 10, vertical: 8),
          child: Column(
            children: [
              Row(
                mainAxisAlignment: MainAxisAlignment.center,
                children: [
                  Icon(
                    Icons.notifications_off,
                    size: 16,
                    color: LevalerieColors.warning,
                  ),
                  SizedBox(width: 6),
                  Text(
                    'Avisos desactivados',
                    style: TextStyle(fontSize: 12, fontWeight: FontWeight.w600),
                  ),
                ],
              ),
              SizedBox(height: 2),
              Text(
                'Sin permiso de notificaciones no te avisaré de alertas nuevas. Toca para activarlo.',
                textAlign: TextAlign.center,
                style: TextStyle(
                  fontSize: 10,
                  color: LevalerieColors.textMuted,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
