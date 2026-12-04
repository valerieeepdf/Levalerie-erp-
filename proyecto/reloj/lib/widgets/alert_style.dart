import 'package:flutter/material.dart';

import '../models.dart';
import '../theme.dart';

/// Icono, color y etiqueta de cada alerta. El estado nunca se comunica solo
/// con color: siempre hay icono + texto.
class AlertStyle {
  const AlertStyle(this.icon, this.color, this.label);
  final IconData icon;
  final Color color;
  final String label;

  static AlertStyle of(StockAlert alert) {
    final color = alert.severity == AlertSeverity.critical
        ? LevalerieColors.critical
        : LevalerieColors.warning;
    return switch (alert.type) {
      AlertType.insumoCritico => AlertStyle(
        Icons.inventory_2_outlined,
        color,
        'Insumo',
      ),
      AlertType.productoStockBajo => AlertStyle(
        Icons.bakery_dining_outlined,
        color,
        'Producto',
      ),
      AlertType.compraPendiente => const AlertStyle(
        Icons.local_shipping_outlined,
        LevalerieColors.blue,
        'Compra',
      ),
    };
  }

  static (IconData, Color, String) ofStockStatus(String status) =>
      switch (status) {
        'agotado' => (Icons.error_outline, LevalerieColors.critical, 'Agotado'),
        'critico' => (
          Icons.warning_amber_rounded,
          LevalerieColors.warning,
          'Crítico',
        ),
        'bajo' => (
          Icons.warning_amber_rounded,
          LevalerieColors.warning,
          'Bajo',
        ),
        _ => (Icons.check_circle_outline, LevalerieColors.ok, 'Suficiente'),
      };
}
