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

/// Marca «le valerie✦» como en la web: texto blanco y la estrella salmón.
class Marca extends StatelessWidget {
  const Marca({super.key, this.size = 18});

  final double size;

  @override
  Widget build(BuildContext context) {
    return Text.rich(
      TextSpan(
        text: 'le valerie',
        style: TextStyle(
          fontSize: size,
          fontWeight: FontWeight.w700,
          color: Colors.white,
        ),
        children: const [
          TextSpan(
            text: '✦',
            style: TextStyle(color: LevalerieColors.star),
          ),
        ],
      ),
      textAlign: TextAlign.center,
    );
  }
}
