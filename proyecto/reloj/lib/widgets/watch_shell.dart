import 'dart:async';

import 'package:flutter/material.dart';

import '../services/rotary_input.dart';
import '../theme.dart';

/// Contenedor que adapta la interfaz a la pantalla (Pr1: adaptarse al tamaño
/// de pantalla y forma del dispositivo).
///
/// - En un reloj real (pantalla pequeña, lado corto < 320 dp) ocupa toda la
///   pantalla y deja un margen extra para que nada quede cortado en las
///   esquinas de una pantalla redonda.
/// - En el emulador de teléfono (Pr3, Alternativa A) dibuja una carátula
///   redonda de reloj de 300 dp en el centro, para revisar la interfaz con
///   las mismas proporciones que tendría en la muñeca.
class WatchShell extends StatelessWidget {
  const WatchShell({super.key, required this.child});

  final Widget child;

  static const watchSize = 300.0;

  /// Fondo con un degradado radial en los azules de la web: el centro
  /// (arriba) más claro y las orillas en azul oscuro, así se nota la forma
  /// redonda del reloj.
  static const fondoReloj = RadialGradient(
    center: Alignment(0, -0.4),
    radius: 0.95,
    colors: [LevalerieColors.blue, LevalerieColors.background],
  );

  /// Relleno de las listas: el margen inferior extra permite desplazar el
  /// último elemento (p.ej. un botón) hasta la zona central de una pantalla
  /// redonda, donde no lo corta la curva del borde.
  /// Proporcional al tamaño de la pantalla (responsivo): el primer elemento
  /// empieza donde el círculo ya es ancho y el último puede subir hasta el
  /// centro, en relojes chicos (~190 dp) y grandes (~240 dp) por igual.
  static EdgeInsets listPadding(BuildContext context) {
    final s = MediaQuery.sizeOf(context).shortestSide;
    // Abajo 0.40: con 0.32 el último botón no alcanzaba a subir por encima
    // de la zona que se desvanece y quedaba cortado (p.ej. «Entrar»).
    return EdgeInsets.only(top: s * 0.13, bottom: s * 0.40);
  }

  /// Margen interior para pantallas redondas: el cuadrado inscrito en un
  /// círculo deja ~14.6 % libre por lado; se usa algo menos porque las
  /// listas pueden pasar por las curvas mientras se desplazan.
  /// Solo margen lateral: arriba y abajo la lista llega hasta el borde y se
  /// desvanece (ver [_BordeDesvanecido]) en lugar de cortarse en una línea
  /// recta dentro del círculo.
  static EdgeInsets roundInsets(double size) =>
      EdgeInsets.symmetric(horizontal: size * 0.10);

  @override
  Widget build(BuildContext context) {
    final size = MediaQuery.sizeOf(context);
    final isRealWatch = size.shortestSide < 320;

    if (isRealWatch) {
      // Texto proporcional a la pantalla (responsivo): el diseño se hizo para
      // ~227 dp (454 px a 320 dpi); en relojes chicos el texto se reduce hasta
      // 85 % y en grandes crece hasta 115 %, respetando la escala del usuario.
      final mq = MediaQuery.of(context);
      final escala = (size.shortestSide / 227).clamp(0.85, 1.15);
      return MediaQuery(
        data: mq.copyWith(
          textScaler: TextScaler.linear(mq.textScaler.scale(1) * escala),
        ),
        child: Scaffold(
          body: Container(
            decoration: const BoxDecoration(gradient: fondoReloj),
            padding: roundInsets(size.shortestSide),
            child: _BordeDesvanecido(child: _RotaryScroll(child: child)),
          ),
        ),
      );
    }

    return Scaffold(
      backgroundColor: const Color(0xFFE9EEF3),
      // Desplazable para que el teclado del emulador no tape la carátula.
      body: LayoutBuilder(
        builder: (context, constraints) => SingleChildScrollView(
          child: ConstrainedBox(
            constraints: BoxConstraints(minHeight: constraints.maxHeight),
            child: Center(child: _watchFace(context)),
          ),
        ),
      ),
    );
  }

  Widget _watchFace(BuildContext context) {
    return Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        Container(
          width: watchSize + 24,
          height: watchSize + 24,
          decoration: BoxDecoration(
            shape: BoxShape.circle,
            color: const Color(0xFF2B2F36),
            boxShadow: [
              BoxShadow(
                color: Colors.black.withValues(alpha: 0.25),
                blurRadius: 18,
                offset: const Offset(0, 8),
              ),
            ],
          ),
          alignment: Alignment.center,
          child: ClipOval(
            child: SizedBox(
              width: watchSize,
              height: watchSize,
              child: MediaQuery(
                // Los widgets internos "creen" estar en una pantalla de reloj.
                data: MediaQuery.of(context).copyWith(
                  size: const Size(watchSize, watchSize),
                  padding: EdgeInsets.zero,
                  viewPadding: EdgeInsets.zero,
                  viewInsets: EdgeInsets.zero,
                  textScaler: TextScaler.noScaling,
                ),
                child: DecoratedBox(
                  decoration: const BoxDecoration(gradient: fondoReloj),
                  child: Padding(
                    padding: roundInsets(watchSize),
                    child: _BordeDesvanecido(
                      child: _RotaryScroll(child: child),
                    ),
                  ),
                ),
              ),
            ),
          ),
        ),
      ],
    );
  }
}

/// Desplaza la lista de la pantalla visible al girar la corona del reloj.
/// Usa el PrimaryScrollController de la ruta, que es el que toman los
/// ListView de las pantallas; solo responde la pantalla que está al frente.
class _RotaryScroll extends StatefulWidget {
  const _RotaryScroll({required this.child});
  final Widget child;

  @override
  State<_RotaryScroll> createState() => _RotaryScrollState();
}

class _RotaryScrollState extends State<_RotaryScroll> {
  StreamSubscription<double>? _sub;

  @override
  void initState() {
    super.initState();
    _sub = RotaryInput.scrolls.listen(_onRotate);
  }

  void _onRotate(double delta) {
    if (!mounted || !(ModalRoute.of(context)?.isCurrent ?? true)) return;
    final controller = PrimaryScrollController.maybeOf(context);
    if (controller == null || !controller.hasClients) return;
    final position = controller.position;
    final target = (position.pixels + delta).clamp(
      position.minScrollExtent,
      position.maxScrollExtent,
    );
    controller.animateTo(
      target,
      duration: const Duration(milliseconds: 120),
      curve: Curves.easeOut,
    );
  }

  @override
  void dispose() {
    _sub?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => widget.child;
}

/// Desvanece el contenido en la parte de arriba y de abajo de la pantalla,
/// donde el círculo se angosta, como las listas de Wear OS.
class _BordeDesvanecido extends StatelessWidget {
  const _BordeDesvanecido({required this.child});
  final Widget child;

  @override
  Widget build(BuildContext context) {
    return ShaderMask(
      blendMode: BlendMode.dstIn,
      shaderCallback: (rect) => const LinearGradient(
        begin: Alignment.topCenter,
        end: Alignment.bottomCenter,
        colors: [
          Colors.transparent,
          Colors.white,
          Colors.white,
          Colors.transparent,
        ],
        stops: [0.0, 0.11, 0.89, 1.0],
      ).createShader(rect),
      child: child,
    );
  }
}
