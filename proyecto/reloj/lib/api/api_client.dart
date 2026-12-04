import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:http/http.dart' as http;

import '../models.dart';

/// Backend en la nube (Render + Neon, HTTPS): funciona sin la PC encendida.
/// Para usar el backend local se escribe en «Servidor» http://10.0.2.2:3000
/// (emulador) o http://localhost:3000 (dispositivo real con adb reverse).
const defaultServerUrl = 'https://levalerie-api.onrender.com';

class ApiException implements Exception {
  ApiException(this.message, {this.statusCode});
  final String message;
  final int? statusCode;
  @override
  String toString() => message;
}

/// La sesión expiró o fue revocada (logout, cambio de rol, usuario
/// desactivado): hay que volver a iniciar sesión.
class SessionExpiredException extends ApiException {
  SessionExpiredException()
    : super('La sesión expiró. Inicia sesión de nuevo.', statusCode: 401);
}

/// Sin conexión con el servidor (red caída o backend apagado).
class OfflineException extends ApiException {
  OfflineException() : super('Sin conexión con el servidor.');
}

/// Hosts a los que se permite HTTP sin cifrar: la PC de desarrollo vista desde
/// el emulador (10.0.2.2) y la propia máquina. Es la misma lista que
/// res/xml/network_security_config.xml.
const _hostsHttpPermitidos = {'10.0.2.2', 'localhost', '127.0.0.1'};

/// true si la URL usa HTTPS o es HTTP hacia la PC de desarrollo.
bool servidorPermitido(String url) {
  final uri = Uri.tryParse(url.trim());
  if (uri == null || uri.host.isEmpty) return false;
  if (uri.scheme == 'https') return true;
  return uri.scheme == 'http' && _hostsHttpPermitidos.contains(uri.host);
}

/// Cliente HTTP del reloj. Mismo esquema de sesión que la web (SEC1):
/// - access token JWT de vida corta, solo en memoria;
/// - refresh token en la cookie `levalerie_refresh`, guardado cifrado con
///   flutter_secure_storage (Android Keystore), nunca en texto plano.
/// Ante un 401 renueva la sesión una vez y repite la petición.
class ApiClient {
  ApiClient({FlutterSecureStorage? storage})
    : _storage = storage ?? const FlutterSecureStorage();

  static const _cookieKey = 'levalerie_refresh_cookie';
  static const _serverKey = 'levalerie_server_url';
  static const _userKey = 'levalerie_user';
  // El servidor gratis en la nube tarda hasta ~50 s en despertar.
  static const _timeout = Duration(seconds: 60);

  final FlutterSecureStorage _storage;
  final http.Client _http = http.Client();

  String serverUrl = defaultServerUrl;
  String? _accessToken;
  SessionUser? user;

  /// Evita lanzar dos renovaciones a la vez: el refresh token rota en cada
  /// uso, así que una segunda renovación simultánea fallaría.
  Future<void>? _refreshing;

  Uri _uri(String path, [Map<String, String>? query]) {
    // Pr 11-12 (V-08): el cliente HTTP de Dart no aplica el
    // network_security_config de Android, así que la regla se repite aquí:
    // nada sale sin cifrar salvo hacia la PC de desarrollo.
    if (!servidorPermitido(serverUrl)) {
      throw ApiException('El servidor debe usar HTTPS.');
    }
    return Uri.parse('$serverUrl$path').replace(queryParameters: query);
  }

  /// Intenta recuperar la sesión guardada al abrir la app.
  /// Si es true, esta instancia corre en la tarea de segundo plano: un 401
  /// al renovar no borra la sesión guardada (la decisión queda para la app
  /// abierta, que puede pedir login de nuevo).
  bool _background = false;

  Future<bool> restoreSession({bool background = false}) async {
    _background = background;
    serverUrl = await _storage.read(key: _serverKey) ?? defaultServerUrl;
    final cookie = await _storage.read(key: _cookieKey);
    if (cookie == null) return false;
    try {
      await _refresh();
      return true;
    } on SessionExpiredException {
      return false;
    } on ApiException {
      // Pr 2 (sin conexión): si al abrir la app no hay red o el servidor no
      // responde, la sesión guardada sigue siendo válida hasta que el
      // servidor diga lo contrario. Se entra sin conexión con el usuario
      // guardado: el monitor muestra la caché de alertas y la sesión se
      // renueva sola en la siguiente consulta, cuando vuelva la red.
      if (background) rethrow;
      final guardado = await _storage.read(key: _userKey);
      if (guardado != null) {
        user = SessionUser.fromJson(
          jsonDecode(guardado) as Map<String, dynamic>,
        );
      }
      return true;
    }
  }

  Future<void> login({
    required String server,
    required String email,
    required String password,
  }) async {
    serverUrl = server.trim().replaceAll(RegExp(r'/+$'), '');
    final res = await _send(
      () => _http.post(
        _uri('/users/login'),
        headers: {'Content-Type': 'application/json'},
        body: jsonEncode({'email': email.trim(), 'password': password}),
      ),
    );

    if (res.statusCode != 200) {
      throw ApiException(
        _errorMessage(res, 'No se pudo iniciar sesión.'),
        statusCode: res.statusCode,
      );
    }
    await _storage.write(key: _serverKey, value: serverUrl);
    await _saveCookie(res);
    await _applySession(res);
  }

  Future<void> logout() async {
    final cookie = await _storage.read(key: _cookieKey);
    if (cookie != null) {
      try {
        // Revoca el refresh token en el servidor (SEC4).
        await _send(
          () => _http.post(_uri('/users/logout'), headers: {'Cookie': cookie}),
        );
      } on ApiException {
        // Aunque el servidor no responda, la sesión local se borra igual.
      }
    }
    await _storage.delete(key: _cookieKey);
    await _storage.delete(key: _userKey);
    _accessToken = null;
    user = null;
  }

  Future<List<StockAlert>> fetchAlerts() async {
    final json = await _getJson('/alerts');
    return (json['alerts'] as List)
        .map((a) => StockAlert.fromJson(a as Map<String, dynamic>))
        .toList();
  }

  Future<List<QuickStockItem>> quickStock(String query) async {
    final json = await _getJson('/stock/quick', {'q': query});
    return (json['results'] as List)
        .map((r) => QuickStockItem.fromJson(r as Map<String, dynamic>))
        .toList();
  }

  // --- internos ---

  Future<Map<String, dynamic>> _getJson(
    String path, [
    Map<String, String>? query,
  ]) async {
    if (_accessToken == null) await _refresh();

    var res = await _send(
      () => _http.get(_uri(path, query), headers: _authHeaders()),
    );
    if (res.statusCode == 401) {
      await _refresh();
      res = await _send(
        () => _http.get(_uri(path, query), headers: _authHeaders()),
      );
    }
    if (res.statusCode == 401) throw SessionExpiredException();
    if (res.statusCode != 200) {
      throw ApiException(
        _errorMessage(res, 'Error del servidor.'),
        statusCode: res.statusCode,
      );
    }
    return jsonDecode(utf8.decode(res.bodyBytes)) as Map<String, dynamic>;
  }

  Map<String, String> _authHeaders() => {
    'Authorization': 'Bearer $_accessToken',
  };

  Future<void> _refresh() {
    return _refreshing ??= _doRefresh().whenComplete(() => _refreshing = null);
  }

  Future<void> _doRefresh() async {
    final cookie = await _storage.read(key: _cookieKey);
    if (cookie == null) throw SessionExpiredException();

    var res = await _send(
      () => _http.post(_uri('/users/refresh'), headers: {'Cookie': cookie}),
    );
    if (res.statusCode == 401) {
      // La app abierta y la tarea de segundo plano comparten la sesión. Si la
      // otra parte la renovó justo antes (el refresh token rota en cada uso),
      // la cookie guardada ya es otra: se reintenta una vez con la nueva.
      final latest = await _storage.read(key: _cookieKey);
      if (latest != null && latest != cookie) {
        res = await _send(
          () => _http.post(_uri('/users/refresh'), headers: {'Cookie': latest}),
        );
      }
    }
    if (res.statusCode == 401 || res.statusCode == 403) {
      if (!_background) await _storage.delete(key: _cookieKey);
      _accessToken = null;
      throw SessionExpiredException();
    }
    if (res.statusCode != 200) {
      throw ApiException(
        _errorMessage(res, 'No se pudo renovar la sesión.'),
        statusCode: res.statusCode,
      );
    }
    // El refresh token rota: se guarda la cookie nueva.
    await _saveCookie(res);
    await _applySession(res);
  }

  Future<void> _applySession(http.Response res) async {
    final json = jsonDecode(utf8.decode(res.bodyBytes)) as Map<String, dynamic>;
    _accessToken = json['accessToken'] as String;
    user = SessionUser.fromJson(json['user'] as Map<String, dynamic>);
    // Nombre, correo y rol (sin tokens) para poder abrir sin conexión.
    await _storage.write(key: _userKey, value: jsonEncode(json['user']));
  }

  Future<void> _saveCookie(http.Response res) async {
    final setCookie = res.headers['set-cookie'];
    if (setCookie == null) return;
    final match = RegExp(r'levalerie_refresh=[^;,\s]+').firstMatch(setCookie);
    if (match != null) {
      await _storage.write(key: _cookieKey, value: match.group(0)!);
    }
  }

  Future<http.Response> _send(Future<http.Response> Function() request) async {
    try {
      return await request().timeout(_timeout);
    } on TimeoutException {
      throw OfflineException();
    } on http.ClientException {
      throw OfflineException();
    } on SocketException {
      throw OfflineException();
    }
  }

  String _errorMessage(http.Response res, String fallback) {
    try {
      final json =
          jsonDecode(utf8.decode(res.bodyBytes)) as Map<String, dynamic>;
      return (json['message'] as String?) ?? fallback;
    } catch (_) {
      return fallback;
    }
  }
}
