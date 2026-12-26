import org.jetbrains.kotlin.gradle.dsl.JvmTarget

plugins {
    id("com.android.library")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "app.rezics.vault.folders"
    compileSdk = 36
    buildFeatures { buildConfig = true }
    sourceSets.getByName("main").assets.srcDir("../../../dist-provider")
    defaultConfig {
        minSdk = 24
        val pin = providers.environmentVariable("REZICS_BROWSER_CERT_SHA256").orElse("").get().uppercase()
        require(pin.isEmpty() || pin.matches(Regex("(?:[0-9A-F]{2}:){31}[0-9A-F]{2}")))
        buildConfigField("String", "BROWSER_CERTIFICATE", "\"$pin\"")
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_1_8
        targetCompatibility = JavaVersion.VERSION_1_8
    }
}

kotlin {
    compilerOptions {
        jvmTarget = JvmTarget.JVM_1_8
    }
}

dependencies {
    implementation(project(":tauri-android"))
    implementation("androidx.credentials:credentials:1.6.0")
    implementation("androidx.appcompat:appcompat:1.8.0")
}
