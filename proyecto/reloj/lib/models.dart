// Modelos que llegan del backend de Levalerie (Fastify).

enum AlertType { insumoCritico, productoStockBajo, compraPendiente }

enum AlertSeverity { critical, warning }

class StockAlert {
  StockAlert({
    required this.id,
    required this.type,
    required this.severity,
    required this.title,
    required this.message,
    required this.since,
  });

  /// Identificador estable (tipo:entidad). Sirve para saber qué alertas ya
  /// se notificaron y vibrar solo por las nuevas.
  final String id;
  final AlertType type;
  final AlertSeverity severity;
  final String title;
  final String message;
  final DateTime since;

  static AlertType _parseType(String value) => switch (value) {
    'INSUMO_CRITICO' => AlertType.insumoCritico,
    'PRODUCTO_STOCK_BAJO' => AlertType.productoStockBajo,
    _ => AlertType.compraPendiente,
  };

  factory StockAlert.fromJson(Map<String, dynamic> json) => StockAlert(
    id: json['id'] as String,
    type: _parseType(json['type'] as String),
    severity: json['severity'] == 'critical'
        ? AlertSeverity.critical
        : AlertSeverity.warning,
    title: json['title'] as String,
    message: json['message'] as String,
    since: DateTime.parse(json['since'] as String).toLocal(),
  );

  Map<String, dynamic> toJson() => {
    'id': id,
    'type': switch (type) {
      AlertType.insumoCritico => 'INSUMO_CRITICO',
      AlertType.productoStockBajo => 'PRODUCTO_STOCK_BAJO',
      AlertType.compraPendiente => 'COMPRA_PENDIENTE',
    },
    'severity': severity == AlertSeverity.critical ? 'critical' : 'warning',
    'title': title,
    'message': message,
    'since': since.toUtc().toIso8601String(),
  };
}

class QuickStockItem {
  QuickStockItem({
    required this.kind,
    required this.name,
    required this.stock,
    required this.unit,
    required this.status,
  });

  final String kind; // insumo | producto
  final String name;
  final double stock;
  final String unit;
  final String status; // agotado | critico | bajo | suficiente

  factory QuickStockItem.fromJson(Map<String, dynamic> json) => QuickStockItem(
    kind: json['kind'] as String,
    name: json['name'] as String,
    stock: (json['stock'] as num).toDouble(),
    unit: json['unit'] as String,
    status: json['status'] as String,
  );
}

class SessionUser {
  SessionUser({required this.name, required this.email, required this.role});

  final String name;
  final String email;
  final String role; // ADMIN | INVENTARIO | CAJERO

  factory SessionUser.fromJson(Map<String, dynamic> json) => SessionUser(
    name: json['name'] as String,
    email: json['email'] as String,
    role: json['role'] as String,
  );
}
