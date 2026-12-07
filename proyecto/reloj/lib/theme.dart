import 'package:flutter/material.dart';

/// Paleta del reloj = paleta de la página web de Levalerie
/// (frontend/src/styles.scss), como en el boceto del formato de avances:
/// fondo en degradado azul, tarjetas blancas con texto oscuro y la estrella
/// salmón del logotipo. Los colores de estado siempre van acompañados de un
/// icono y una etiqueta, nunca solo color.
class LevalerieColors {
  static const background = Color(0xFF5B7FA6); // --color-blue-dark
  static const surface = Color(0xFFFFFFFF); // tarjetas
  static const surfaceHigh = Color(0x33FFFFFF); // campos de texto sobre azul
  static const blue = Color(0xFF5B8DB8); // --color-blue
  static const blueDark = Color(0xFF5B7FA6);
  static const blueLight = Color(0xFFD6E4F0); // --color-blue-light
  static const star = Color(0xFFFFB199); // estrella del logotipo
  static const text = Color(0xFFFFFFFF); // texto sobre el fondo azul
  static const textMuted = Color(0xFFD6E4F0); // texto secundario sobre azul
  static const cardText = Color(0xFF2B2B2B); // --color-text (en tarjetas)
  static const cardMuted = Color(0xFF6B7280); // --color-gray-dark
  static const critical = Color(0xFFC0392B); // --color-danger
  static const warning = Color(0xFFE0A043);
  static const ok = Color(0xFF4F9A6B);
}

ThemeData buildWatchTheme() {
  final base = ThemeData(
    useMaterial3: true,
    brightness: Brightness.dark,
    // Botones principales (filled) blancos con ícono azul; secundarios
    // (filledTonal) en blanco translúcido con ícono blanco, sobre el fondo azul.
    colorScheme:
        ColorScheme.fromSeed(
          seedColor: LevalerieColors.blue,
          brightness: Brightness.dark,
          surface: LevalerieColors.surface,
        ).copyWith(
          primary: Colors.white,
          onPrimary: LevalerieColors.blueDark,
          secondaryContainer: const Color(0x40FFFFFF),
          onSecondaryContainer: Colors.white,
        ),
    scaffoldBackgroundColor: LevalerieColors.background,
  );

  return base.copyWith(
    textTheme: base.textTheme.apply(
      bodyColor: LevalerieColors.text,
      displayColor: LevalerieColors.text,
    ),
    inputDecorationTheme: InputDecorationTheme(
      isDense: true,
      filled: true,
      fillColor: LevalerieColors.surfaceHigh,
      // La etiqueta flotante se salía del campo relleno y quedaba encima,
      // sobre el fondo azul. Ahora el nombre del campo es un texto guía
      // dentro del campo que desaparece al escribir.
      floatingLabelBehavior: FloatingLabelBehavior.never,
      contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
      border: OutlineInputBorder(
        borderRadius: BorderRadius.circular(22),
        borderSide: BorderSide.none,
      ),
      // Borde blanco al escribir, para saber qué campo está activo.
      focusedBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(22),
        borderSide: const BorderSide(color: Colors.white, width: 1.5),
      ),
      hintStyle: const TextStyle(
        color: LevalerieColors.textMuted,
        fontSize: 13,
      ),
      labelStyle: const TextStyle(
        color: LevalerieColors.textMuted,
        fontSize: 13,
      ),
      prefixIconColor: LevalerieColors.textMuted,
      suffixIconColor: LevalerieColors.textMuted,
    ),
    cardTheme: const CardThemeData(color: LevalerieColors.surface),
    textButtonTheme: TextButtonThemeData(
      style: TextButton.styleFrom(foregroundColor: Colors.white),
    ),
    filledButtonTheme: FilledButtonThemeData(
      style: FilledButton.styleFrom(
        // Botón blanco con texto azul, como en la web y el boceto.
        backgroundColor: Colors.white,
        foregroundColor: LevalerieColors.blueDark,
        textStyle: const TextStyle(fontWeight: FontWeight.w700),
        // Objetivos táctiles de al menos 48 dp: el dedo cubre buena parte
        // de una pantalla de reloj.
        minimumSize: const Size(48, 48),
        shape: const StadiumBorder(),
      ),
    ),
  );
}
