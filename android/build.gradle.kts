plugins {
    // Brings Kotlin with it (2.2.10); from version 9 R8 shrinks the resources
    // together with the code.
    id("com.android.application") version "9.3.3" apply false
    id("org.jetbrains.kotlin.plugin.compose") version "2.2.10" apply false
    id("org.jetbrains.kotlin.plugin.serialization") version "2.2.10" apply false
    id("com.google.gms.google-services") version "4.4.4" apply false
}
