import 'package:flutter/material.dart';

import '../api/api_client.dart';
import '../theme.dart';
import '../widgets/watch_shell.dart';
import '../widgets/watch_ui.dart';

class LoginScreen extends StatefulWidget {
  const LoginScreen({
    super.key,
    required this.api,
    required this.onLoggedIn,
    this.notice,
  });

  final ApiClient api;
  final VoidCallback onLoggedIn;

  /// Mensaje a mostrar al llegar (p.ej. "La sesión expiró").
  final String? notice;

  @override
  State<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends State<LoginScreen> {
  final _email = TextEditingController();
  final _password = TextEditingController();
  late final _server = TextEditingController(text: widget.api.serverUrl);
  final _focoEmail = FocusNode();
  final _focoPassword = FocusNode();
  bool _loading = false;
  bool _verPassword = false;
  String? _error;

  static const _iconoCampo = BoxConstraints(minWidth: 32, minHeight: 32);

  @override
  void initState() {
    super.initState();
    _error = widget.notice;
    // El teclado de Wear OS abre con el cursor al PRINCIPIO del texto que ya
    // tiene el campo: lo nuevo se metía delante y borrar no quitaba nada
    // (quedaba p.ej. «LevInven123!LevInven123»). Por eso:
    // - la contraseña se vacía al tocarla y siempre se escribe completa;
    // - en el correo el cursor se manda al final para poder corregir.
    _focoPassword.addListener(() {
      if (_focoPassword.hasFocus && _password.text.isNotEmpty) {
        _password.clear();
      }
    });
    _focoEmail.addListener(() {
      if (_focoEmail.hasFocus) {
        _email.selection = TextSelection.collapsed(offset: _email.text.length);
      }
    });
  }

  @override
  void dispose() {
    _focoEmail.dispose();
    _focoPassword.dispose();
    _email.dispose();
    _password.dispose();
    _server.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    final email = _email.text.trim();
    if (!RegExp(r'^[^\s@]+@[^\s@]+\.[^\s@]+$').hasMatch(email) ||
        _password.text.length < 8) {
      setState(() => _error = 'Correo válido y contraseña de 8+ caracteres.');
      return;
    }
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      await widget.api.login(
        server: _server.text,
        email: email,
        password: _password.text,
      );
      _password.clear();
      widget.onLoggedIn();
    } on ApiException catch (e) {
      setState(() => _error = e.message);
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  /// El error se quita al volver a escribir, para no dejar un aviso viejo.
  void _limpiarError(String _) {
    if (_error != null) setState(() => _error = null);
  }

  Future<void> _editServer() async {
    // Pr 11-12: antes era un AlertDialog, pero en la pantalla redonda no le
    // quedaba espacio al campo de texto y no se podía escribir la URL. Ahora es
    // una pantalla completa con desplazamiento, como el resto del reloj.
    final value = await Navigator.of(context).push<String>(
      MaterialPageRoute(builder: (_) => _ServerScreen(initial: _server.text)),
    );
    if (value != null && value.trim().isNotEmpty) {
      setState(() => _server.text = value.trim());
    }
  }

  @override
  Widget build(BuildContext context) {
    // En relojes chicos (< 205 dp) los íconos de los campos le quitan espacio
    // al texto; se ocultan y el campo usa todo su ancho (responsivo).
    final angosto = MediaQuery.sizeOf(context).shortestSide < 205;
    return WatchShell(
      child: ListView(
        padding: WatchShell.listPadding(context),
        children: [
          const SizedBox(height: 6),
          // Mantener presionado el logo abre la configuración del servidor
          // (oculta para el usuario normal; sigue validando HTTPS, V-08).
          Center(
            child: GestureDetector(
              onLongPress: _editServer,
              child: const IconoCirculo(
                icon: Icons.bakery_dining,
                color: LevalerieColors.blue,
                size: 40,
              ),
            ),
          ),
          const SizedBox(height: 4),
          // Más grande en el inicio de sesión: es la portada de la app.
          const Marca(fraccion: 0.56),
          const SizedBox(height: 2),
          const Text(
            'Alertas de la panadería',
            textAlign: TextAlign.center,
            style: TextStyle(fontSize: 11, color: LevalerieColors.textMuted),
          ),
          const SizedBox(height: 10),
          AnchoReloj(
            child: TextField(
              controller: _email,
              focusNode: _focoEmail,
              onTap: () => _email.selection =
                  TextSelection.collapsed(offset: _email.text.length),
              keyboardType: TextInputType.emailAddress,
              autocorrect: false,
              // «Listo» y no «Siguiente»: con «Siguiente», el teclado de
              // Wear OS no se reiniciaba al pasar a la contraseña y le metía
              // el correo completo (la contraseña quedaba «abc123correo@…» y
              // el inicio de sesión fallaba). Al cerrar el teclado aquí, la
              // contraseña abre un teclado nuevo y vacío.
              textInputAction: TextInputAction.done,
              onSubmitted: (_) => FocusScope.of(context).unfocus(),
              onChanged: _limpiarError,
              style: const TextStyle(fontSize: 13),
              decoration: InputDecoration(
                hintText: 'Correo',
                prefixIcon: angosto
                    ? null
                    : const Icon(Icons.mail_outline, size: 16),
                prefixIconConstraints: _iconoCampo,
              ),
            ),
          ),
          const SizedBox(height: 6),
          AnchoReloj(
            child: TextField(
              controller: _password,
              focusNode: _focoPassword,
              // También al volver a tocarla con el campo ya activo (el foco no
              // cambia, así que el listener de arriba no se entera).
              onTap: () {
                if (_password.text.isNotEmpty) _password.clear();
              },
              obscureText: !_verPassword,
              // Punto redondo más grueso y espaciado: el punto por defecto se
              // veía diminuto y pegado abajo en la pantalla del reloj.
              obscuringCharacter: '●',
              enableSuggestions: false,
              autocorrect: false,
              textInputAction: TextInputAction.done,
              onSubmitted: (_) => _submit(),
              onChanged: _limpiarError,
              style: TextStyle(
                fontSize: _verPassword ? 13 : 11,
                letterSpacing: _verPassword ? null : 0.8,
              ),
              decoration: InputDecoration(
                hintText: 'Contraseña',
                // Sin el espaciado de los puntos, o el texto guía se corta.
                hintStyle: const TextStyle(letterSpacing: 0, fontSize: 13),
                prefixIcon: angosto
                    ? null
                    : const Icon(Icons.lock_outline, size: 16),
                prefixIconConstraints: _iconoCampo,
                suffixIconConstraints: _iconoCampo,
                // Ver la contraseña: en el reloj es fácil equivocarse al
                // teclear, así se revisa antes de enviar.
                suffixIcon: IconButton(
                  tooltip: _verPassword
                      ? 'Ocultar contraseña'
                      : 'Mostrar contraseña',
                  iconSize: 18,
                  padding: EdgeInsets.zero,
                  constraints: _iconoCampo,
                  visualDensity: VisualDensity.compact,
                  icon: Icon(
                    _verPassword ? Icons.visibility_off : Icons.visibility,
                  ),
                  onPressed: () =>
                      setState(() => _verPassword = !_verPassword),
                ),
              ),
            ),
          ),
          if (_error != null) ...[
            const SizedBox(height: 6),
            MensajeError(_error!),
          ],
          const SizedBox(height: 8),
          AnchoReloj(
            fraccion: 0.72,
            child: FilledButton(
              onPressed: _loading ? null : _submit,
              child: _loading
                  ? const SizedBox(
                      width: 18,
                      height: 18,
                      child: CircularProgressIndicator(strokeWidth: 2),
                    )
                  : const TextoBoton('Entrar'),
            ),
          ),
        ],
      ),
    );
  }
}

/// Pantalla para cambiar la URL del servidor (Pr 11-12, antes un diálogo).
class _ServerScreen extends StatefulWidget {
  const _ServerScreen({required this.initial});

  final String initial;

  @override
  State<_ServerScreen> createState() => _ServerScreenState();
}

class _ServerScreenState extends State<_ServerScreen> {
  late final _controller = TextEditingController(text: widget.initial);

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  void _guardar() => Navigator.pop(context, _controller.text);

  @override
  Widget build(BuildContext context) {
    return WatchShell(
      child: ListView(
        padding: WatchShell.listPadding(context),
        children: [
          const SizedBox(height: 24),
          const Text(
            'Servidor',
            textAlign: TextAlign.center,
            style: TextStyle(fontSize: 16, fontWeight: FontWeight.w600),
          ),
          const SizedBox(height: 8),
          AnchoReloj(
            child: TextField(
              controller: _controller,
              keyboardType: TextInputType.url,
              autocorrect: false,
              textInputAction: TextInputAction.done,
              onSubmitted: (_) => _guardar(),
              style: const TextStyle(fontSize: 12),
              decoration: const InputDecoration(hintText: 'URL'),
            ),
          ),
          const SizedBox(height: 8),
          AnchoReloj(
            fraccion: 0.72,
            child: FilledButton(
              onPressed: _guardar,
              child: const TextoBoton('Guardar'),
            ),
          ),
          TextButton(
            onPressed: () => Navigator.pop(context),
            child: const Text('Cancelar'),
          ),
        ],
      ),
    );
  }
}
