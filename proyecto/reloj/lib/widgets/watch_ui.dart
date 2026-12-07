import 'package:flutter/material.dart';

import '../theme.dart';

/// Icono de color dentro de un círculo blanco (se lee sobre el fondo azul y
/// sobre las tarjetas).
/// Se usa en las alertas, el detalle, el inicio de sesión y la producción.
class IconoCirculo extends StatelessWidget {
  const IconoCirculo({
    super.key,
    required this.icon,
    required this.color,
    this.size = 36,
  });

  final IconData icon;
  final Color color;
  final double size;

  @override
  Widget build(BuildContext context) {
    return Container(
      width: size,
      height: size,
      decoration: BoxDecoration(
        shape: BoxShape.circle,
        color: Colors.white,
        border: Border.all(color: color.withValues(alpha: 0.55), width: 1.5),
      ),
      child: Icon(icon, size: size * 0.55, color: color),
    );
  }
}

/// Anillo con el número de alertas en el centro. La parte roja del anillo
/// es la proporción de alertas sin existencias.
class AnilloAlertas extends StatelessWidget {
  const AnilloAlertas({
    super.key,
    required this.total,
    required this.criticas,
    required this.cargando,
  });

  final int total;
  final int criticas;
  final bool cargando;

  @override
  Widget build(BuildContext context) {
    double avance = 0;
    if (total > 0) avance = criticas / total;
    final color = total == 0 ? LevalerieColors.ok : LevalerieColors.critical;

    return SizedBox(
      width: 78,
      height: 78,
      child: Stack(
        alignment: Alignment.center,
        children: [
          SizedBox(
            width: 78,
            height: 78,
            child: CircularProgressIndicator(
              value: cargando ? null : (total == 0 ? 1 : avance),
              strokeWidth: 5,
              strokeCap: StrokeCap.round,
              color: color,
              backgroundColor: Colors.white.withValues(alpha: 0.25),
            ),
          ),
          Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Text(
                '$total',
                style: const TextStyle(
                  fontSize: 26,
                  fontWeight: FontWeight.w700,
                  height: 1,
                ),
              ),
              Text(
                total == 1 ? 'alerta' : 'alertas',
                style: const TextStyle(
                  fontSize: 10,
                  color: LevalerieColors.textMuted,
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }
}

/// Etiqueta pequeña con fondo de color sólido y texto blanco
/// (por ejemplo «Sin existencias» o «Suficiente»).
class Etiqueta extends StatelessWidget {
  const Etiqueta({
    super.key,
    required this.texto,
    required this.color,
    this.icon,
  });

  final String texto;
  final Color color;
  final IconData? icon;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 2),
      decoration: BoxDecoration(
        color: color,
        borderRadius: BorderRadius.circular(20),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          if (icon != null) ...[
            Icon(icon, size: 11, color: Colors.white),
            const SizedBox(width: 3),
          ],
          Text(
            texto,
            style: const TextStyle(
              fontSize: 10,
              color: Colors.white,
              fontWeight: FontWeight.w700,
            ),
          ),
        ],
      ),
    );
  }
}

/// Tarjeta de las listas: blanca, con texto oscuro y una barra de color a la
/// izquierda que indica el tipo o la gravedad (como en la web).
class Tarjeta extends StatelessWidget {
  const Tarjeta({
    super.key,
    required this.child,
    required this.color,
    this.onTap,
  });

  final Widget child;
  final Color color;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 3),
      child: Material(
        color: LevalerieColors.surface,
        borderRadius: BorderRadius.circular(18),
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          onTap: onTap,
          child: Container(
            decoration: BoxDecoration(
              border: Border(left: BorderSide(color: color, width: 4)),
            ),
            padding: const EdgeInsets.fromLTRB(8, 8, 10, 8),
            child: DefaultTextStyle.merge(
              style: const TextStyle(color: LevalerieColors.cardText),
              child: IconTheme.merge(
                data: const IconThemeData(color: LevalerieColors.cardText),
                child: child,
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// Centra [child] y lo limita a una fracción del ancho disponible.
///
/// Responsivo para pantallas redondas: los campos y botones que ocupaban todo
/// el ancho quedaban cortados por la curva del borde cuando estaban lejos del
/// centro. Al ser proporcional, se adapta igual a relojes de ~190 dp y ~240 dp.
class AnchoReloj extends StatelessWidget {
  const AnchoReloj({super.key, required this.child, this.fraccion = 0.88});

  final Widget child;
  final double fraccion;

  @override
  Widget build(BuildContext context) {
    return Align(
      alignment: Alignment.center,
      child: FractionallySizedBox(widthFactor: fraccion, child: child),
    );
  }
}

/// Mensaje de error legible sobre el fondo azul: texto blanco en una
/// etiqueta roja (el texto rojo directo sobre azul casi no se leía).
class MensajeError extends StatelessWidget {
  const MensajeError(this.texto, {super.key});

  final String texto;

  @override
  Widget build(BuildContext context) {
    return AnchoReloj(
      fraccion: 0.9,
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
        decoration: BoxDecoration(
          color: LevalerieColors.critical,
          borderRadius: BorderRadius.circular(14),
        ),
        child: Text(
          texto,
          textAlign: TextAlign.center,
          style: const TextStyle(
            fontSize: 11,
            color: Colors.white,
            fontWeight: FontWeight.w600,
          ),
        ),
      ),
    );
  }
}

/// Texto de botón que se reduce en lugar de cortarse o partirse en dos
/// renglones cuando el botón es angosto (relojes pequeños o letra grande).
class TextoBoton extends StatelessWidget {
  const TextoBoton(this.texto, {super.key});

  final String texto;

  @override
  Widget build(BuildContext context) {
    return FittedBox(
      fit: BoxFit.scaleDown,
      child: Text(texto, maxLines: 1),
    );
  }
}

/// Logotipo «le valerie» (letra manuscrita del logo oficial) en blanco, para
/// leerse sobre el fondo azul.
///
/// Responsivo: su ancho es una [fraccion] del lado corto de la pantalla, así
/// guarda la misma proporción en relojes chicos (~190 dp) y grandes (~240 dp).
/// En pantallas grandes (teléfono) se limita a [anchoMaximo].
class Marca extends StatelessWidget {
  const Marca({super.key, this.fraccion = 0.5, this.anchoMaximo = 160});

  final double fraccion;
  final double anchoMaximo;

  @override
  Widget build(BuildContext context) {
    final lado = MediaQuery.sizeOf(context).shortestSide;
    final ancho = (lado * fraccion).clamp(60.0, anchoMaximo);
    return Center(
      child: Image.asset(
        'assets/logo_blanco.png',
        width: ancho,
        fit: BoxFit.contain,
        filterQuality: FilterQuality.medium,
        semanticLabel: 'le valerie',
      ),
    );
  }
}
