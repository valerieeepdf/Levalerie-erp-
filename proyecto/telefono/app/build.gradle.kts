plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.kotlin.android)
    alias(libs.plugins.ksp)
    alias(libs.plugins.google.services) // Pr9: lee app/google-services.json
}

android {
    namespace = "com.levalerie.produccion"
    compileSdk = 34

    defaultConfig {
        // Wearable Data Layer solo comunica apps con el mismo applicationId y
        // la misma firma: debe coincidir con la app del reloj (proyecto/reloj).
        applicationId = "com.levalerie.levalerie_reloj"
        minSdk = 26
        targetSdk = 34
        versionCode = 1
        versionName = "1.0"
        // Pr8: pruebas de integración en el emulador (androidTest).
        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
        }
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_1_8
        targetCompatibility = JavaVersion.VERSION_1_8
    }
    kotlinOptions {
        jvmTarget = "1.8"
    }
    buildFeatures {
        compose = true
    }
    composeOptions {
        kotlinCompilerExtensionVersion = "1.5.1"
    }
    testOptions {
        // Pr8: en las pruebas unitarias (JVM) android.util.Log no hace nada.
        unitTests.isReturnDefaultValues = true
    }
    packaging {
        resources {
            excludes += "/META-INF/{AL2.0,LGPL2.1}"
        }
    }
}

dependencies {
    implementation(libs.androidx.core.ktx)
    implementation(libs.androidx.lifecycle.runtime.ktx)
    implementation(libs.androidx.lifecycle.runtime.compose)
    implementation(libs.androidx.activity.compose)
    implementation(platform(libs.androidx.compose.bom))
    implementation(libs.androidx.ui)
    implementation(libs.androidx.ui.graphics)
    implementation(libs.androidx.material3)
    implementation(libs.play.services.wearable)
    implementation(libs.coroutines.play.services)
    // Pr6: historial local de registros de producción.
    implementation(libs.room.runtime)
    implementation(libs.room.ktx)
    ksp(libs.room.compiler)

    // Pr9: reportes de fallas de equipo en Cloud Firestore.
    implementation(platform(libs.firebase.bom))
    implementation(libs.firebase.firestore)
    implementation(libs.firebase.auth)

    // Seguridad (SCA con OSV-Scanner): Firebase trae versiones vulnerables de
    // estas dos librerías; se fuerzan las versiones corregidas.
    constraints {
        implementation("com.google.protobuf:protobuf-javalite:3.25.5") {
            because("GHSA-735f-pc8j-v9w8 (alta)")
        }
        implementation("com.google.guava:guava:33.7.2-android") {
            because("GHSA-xxph-c9ww-hj94 (alta)")
        }
    }

    // Pr8: pirámide de pruebas.
    testImplementation(libs.junit)
    testImplementation(libs.org.json) // org.json real: en la JVM android.jar solo trae stubs
    androidTestImplementation(libs.junit)
    androidTestImplementation(libs.androidx.test.ext.junit)
    androidTestImplementation(libs.androidx.test.runner)
    androidTestImplementation(libs.room.testing)
}
