import 'package:flutter/material.dart';

import '../api/api_client.dart';
import '../models.dart';
import '../theme.dart';
import '../widgets/alert_style.dart';
import '../widgets/watch_shell.dart';
import '../widgets/watch_ui.dart';

typedef StockSearch = Future<List<QuickStockItem>> Function(String query);

/// Consulta rápida del estado de stock de un insumo o producto (Reporte §4.3).
class StockScreen extends StatefulWidget {
  const StockScreen({super.key, required this.search});
  final StockSearch search;

  @override
  State<StockScreen> createState() => _StockScreenState();
}

class _StockScreenState extends State<StockScreen> {
  final _query = TextEditingController();
  List<QuickStockItem>? _results;
  bool _loading = false;
  String? _error;

  @override
  void dispose() {
    _query.dispose();
    super.dispose();
  }

  Future<void> _run() async {
    final q = _query.text.trim();
    if (q.isEmpty) return;
    FocusScope.of(context).unfocus();
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final results = await widget.search(q);
      setState(() => _results = results);
    } on ApiException catch (e) {
      setState(() => _error = e.message);
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  String _fmt(double value) => value == value.roundToDouble()
      ? value.toStringAsFixed(0)
      : value.toStringAsFixed(2);

  @override
  Widget build(BuildContext context) {
    return WatchShell(
      child: ListView(
        padding: WatchShell.listPadding(context),
        children: [
          const SizedBox(height: 6),
          const Center(
            child: IconoCirculo(
              icon: Icons.search,
              color: LevalerieColors.blue,
              size: 32,
            ),
          ),
          const SizedBox(height: 4),
          const Text(
            'Consultar stock',
            textAlign: TextAlign.center,
            style: TextStyle(fontSize: 14, fontWeight: FontWeight.w600),
          ),
          const SizedBox(height: 6),
          TextField(
            controller: _query,
            textInputAction: TextInputAction.search,
            onSubmitted: (_) => _run(),
            style: const TextStyle(fontSize: 13),
            decoration: InputDecoration(
              hintText: 'Harina, concha…',
              suffixIcon: IconButton(
                icon: _loading
                    ? const SizedBox(
                        width: 16,
                        height: 16,
                        child: CircularProgressIndicator(strokeWidth: 2),
                      )
                    : const Icon(Icons.search, size: 20),
                onPressed: _loading ? null : _run,
              ),
            ),
          ),
          const SizedBox(height: 6),
          if (_error != null)
            Text(
              _error!,
              textAlign: TextAlign.center,
              style: const TextStyle(
                fontSize: 11,
                color: LevalerieColors.critical,
              ),
            ),
          if (_results != null && _results!.isEmpty)
            const Text(
              'Sin resultados',
              textAlign: TextAlign.center,
              style: TextStyle(fontSize: 12, color: LevalerieColors.textMuted),
            ),
          for (final item in _results ?? const <QuickStockItem>[])
            _StockTile(item: item, fmt: _fmt),
          const SizedBox(height: 8),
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

class _StockTile extends StatelessWidget {
  const _StockTile({required this.item, required this.fmt});
  final QuickStockItem item;
  final String Function(double) fmt;

  @override
  Widget build(BuildContext context) {
    final (icon, color, label) = AlertStyle.ofStockStatus(item.status);
    // Nombre arriba (hasta 2 renglones) y abajo el tipo, la existencia y
    // la etiqueta del estado, para que el nombre no se corte.
    return Tarjeta(
      color: color,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            item.name,
            maxLines: 2,
            overflow: TextOverflow.ellipsis,
            style: const TextStyle(fontSize: 12.5, fontWeight: FontWeight.w600),
          ),
          const SizedBox(height: 3),
          Row(
            children: [
              Expanded(
                child: Text(
                  '${item.kind == 'insumo' ? 'Insumo' : 'Producto'} · ${fmt(item.stock)} ${item.unit}',
                  style: const TextStyle(
                    fontSize: 10.5,
                    color: LevalerieColors.cardMuted,
                  ),
                ),
              ),
              Etiqueta(texto: label, color: color, icon: icon),
            ],
          ),
        ],
      ),
    );
  }
}
