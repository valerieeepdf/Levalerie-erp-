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
  bool _loading = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    _error = widget.notice;
  }

  @override
  void dispose() {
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
          const Marca(size: 20),
          const SizedBox(height: 2),
          const Text(
            'Alertas de la panadería',
            textAlign: TextAlign.center,
            style: TextStyle(fontSize: 11, color: LevalerieColors.textMuted),
          ),
          const SizedBox(height: 10),
          TextField(
            controller: _email,
            keyboardType: TextInputType.emailAddress,
            autocorrect: false,
            textInputAction: TextInputAction.next,
            style: const TextStyle(fontSize: 13),
            decoration: const InputDecoration(labelText: 'Correo'),
          ),
          const SizedBox(height: 6),
          TextField(
            controller: _password,
            obscureText: true,
            textInputAction: TextInputAction.done,
            onSubmitted: (_) => _submit(),
            style: const TextStyle(fontSize: 13),
            decoration: const InputDecoration(labelText: 'Contraseña'),
          ),
          if (_error != null) ...[
            const SizedBox(height: 6),
            Text(
              _error!,
              textAlign: TextAlign.center,
              style: const TextStyle(
                fontSize: 11,
                color: LevalerieColors.critical,
              ),
            ),
          ],
          const SizedBox(height: 8),
          FilledButton(
            onPressed: _loading ? null : _submit,
            child: _loading
                ? const SizedBox(
                    width: 18,
                    height: 18,
                    child: CircularProgressIndicator(strokeWidth: 2),
                  )
                : const Text('Entrar'),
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
          TextField(
            controller: _controller,
            keyboardType: TextInputType.url,
            autocorrect: false,
            textInputAction: TextInputAction.done,
            onSubmitted: (_) => _guardar(),
            style: const TextStyle(fontSize: 12),
            decoration: const InputDecoration(labelText: 'URL'),
          ),
          const SizedBox(height: 8),
          FilledButton(onPressed: _guardar, child: const Text('Guardar')),
          TextButton(
            onPressed: () => Navigator.pop(context),
            child: const Text('Cancelar'),
          ),
        ],
      ),
    );
  }
}
