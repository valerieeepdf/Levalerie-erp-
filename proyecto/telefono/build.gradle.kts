// App del teléfono de producción de Levalerie (Pr5 y Pr6).
plugins {
    alias(libs.plugins.android.application) apply false
    alias(libs.plugins.kotlin.android) apply false
    alias(libs.plugins.ksp) apply false
    alias(libs.plugins.google.services) apply false // Pr9: Firebase
}
