import 'package:flutter/material.dart';

import '../models.dart';
import '../theme.dart';
import '../widgets/alert_style.dart';
import '../widgets/watch_shell.dart';
import '../widgets/watch_ui.dart';

class AlertDetailScreen extends StatelessWidget {
  const AlertDetailScreen({super.key, required this.alert});
  final StockAlert alert;

  @override
  Widget build(BuildContext context) {
    final style = AlertStyle.of(alert);
    final since = alert.since;
    final date =
        '${since.day.toString().padLeft(2, '0')}/${since.month.toString().padLeft(2, '0')} '
        '${since.hour.toString().padLeft(2, '0')}:${since.minute.toString().padLeft(2, '0')}';
    final severity = alert.severity == AlertSeverity.critical
        ? 'Sin existencias'
        : 'Atención';

    return WatchShell(
      child: ListView(
        padding: WatchShell.listPadding(context),
        children: [
          const SizedBox(height: 10),
          Center(
            child: IconoCirculo(icon: style.icon, color: style.color, size: 44),
          ),
          const SizedBox(height: 6),
          Center(
            child: Etiqueta(
              texto: '${style.label} · $severity',
              color: style.color,
            ),
          ),
          const SizedBox(height: 6),
          Text(
            alert.title,
            textAlign: TextAlign.center,
            style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w700),
          ),
          const SizedBox(height: 6),
          Text(
            alert.message,
            textAlign: TextAlign.center,
            style: const TextStyle(fontSize: 13),
          ),
          const SizedBox(height: 6),
          Text(
            'Desde $date',
            textAlign: TextAlign.center,
            style: const TextStyle(
              fontSize: 10,
              color: LevalerieColors.textMuted,
            ),
          ),
          const SizedBox(height: 10),
          Center(
            child: IconButton.filledTonal(
              tooltip: 'Volver',
              icon: const Icon(Icons.arrow_back),
              onPressed: () => Navigator.of(context).pop(),
            ),
          ),
        ],
      ),
    );
  }
}
