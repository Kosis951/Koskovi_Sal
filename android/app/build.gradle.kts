plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
    id("org.jetbrains.kotlin.plugin.compose")
    id("org.jetbrains.kotlin.plugin.serialization")
}

// Notifications through Google: the Firebase project's settings
// (google-services.json, from the GitHub secret GOOGLE_SERVICES_JSON). Without
// them the app builds, just without notifications.
if (file("google-services.json").exists()) {
    apply(plugin = "com.google.gms.google-services")
}

// The release key comes from GitHub secrets (see android/README.md); without
// it the APK is signed with the debug key (installs, but cannot update a
// release build).
val keystoreFile = System.getenv("ANDROID_KEYSTORE_PATH")

android {
    namespace = "cz.tkkoskovi.sal"
    compileSdk = 36

    defaultConfig {
        applicationId = "cz.tkkoskovi.sal"
        minSdk = 26
        targetSdk = 36
        versionCode = (System.getenv("VERSION_CODE") ?: "1").toInt()
        versionName = System.getenv("VERSION_NAME") ?: "1.2.9"
        // Updates itself from GitHub (Updates.kt); not the Google Play build.
        buildConfigField("boolean", "SELF_UPDATE", "true")
        buildConfigField("String", "WEB_HOST", "\"${System.getenv("KOSKOVI_HOST") ?: "sal.tkkoskovi.cz"}\"")
        // Where the app looks for its newer version (see android.yml).
        buildConfigField(
            "String",
            "UPDATE_URL",
            "\"${System.getenv("UPDATE_URL") ?: "https://github.com/${System.getenv("GITHUB_REPOSITORY") ?: "Kosis951/Koskovi_Sal"}/releases/download/android-latest/version.json"}\"",
        )
    }

    signingConfigs {
        if (keystoreFile != null) {
            create("release") {
                storeFile = file(keystoreFile)
                storePassword = System.getenv("ANDROID_KEYSTORE_PASSWORD")
                keyAlias = System.getenv("ANDROID_KEY_ALIAS")
                keyPassword = System.getenv("ANDROID_KEY_PASSWORD")
            }
        }
    }

    buildTypes {
        release {
            // R8: smaller app, obfuscated code; the mapping for crash reports
            // goes inside the app bundle for Google Play.
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
            signingConfig = if (keystoreFile != null) signingConfigs.getByName("release") else signingConfigs.getByName("debug")
        }
        // The demo build for the emulator pictures runs through R8 too
        // (gradle assembleDebug -Pr8), so they also check the release rules.
        debug {
            if (project.hasProperty("r8")) {
                isMinifyEnabled = true
                isShrinkResources = true
                proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
            }
        }
        // For Google Play (gradle bundlePlay): updates come from the store, so
        // without its own updater and the permission to install packages
        // (src/play/AndroidManifest.xml).
        create("play") {
            initWith(getByName("release"))
            matchingFallbacks += "release"
            buildConfigField("boolean", "SELF_UPDATE", "false")
        }
    }

    buildFeatures {
        compose = true
        buildConfig = true
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = "17"
    }
}

dependencies {
    val composeBom = platform("androidx.compose:compose-bom:2024.12.01")
    implementation(composeBom)
    implementation("androidx.compose.ui:ui")
    implementation("androidx.compose.material3:material3")
    implementation("androidx.compose.material:material-icons-extended")
    implementation("androidx.activity:activity-compose:1.9.3")
    implementation("androidx.lifecycle:lifecycle-runtime-compose:2.8.7")
    implementation("androidx.core:core-ktx:1.15.0")
    implementation("com.squareup.okhttp3:okhttp:4.12.0")
    implementation("org.jetbrains.kotlinx:kotlinx-serialization-json:1.7.3")
    implementation(platform("com.google.firebase:firebase-bom:33.7.0"))
    implementation("com.google.firebase:firebase-messaging")
    implementation("androidx.glance:glance-appwidget:1.1.1")
    // "Nová verze" in the Google Play build (Updates.kt).
    implementation("com.google.android.play:app-update-ktx:2.1.0")
    // The payment QR code of a camp.
    implementation("com.google.zxing:core:3.5.3")
    // Google's libraries bring fragment 1.1.0, which Google Play reports as
    // outdated; the app itself does not use it.
    constraints {
        implementation("androidx.fragment:fragment:1.8.9")
    }
}
