plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

// Built by .github/workflows/android.yml; every run gets a higher versionCode so
// a new APK installs over the old one (same signing key) and keeps settings.
val runNumber = (System.getenv("GITHUB_RUN_NUMBER") ?: "1").toInt()

android {
    namespace = "com.linkcodeash.lingolock"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.linkcodeash.lingolock"
        minSdk = 26
        targetSdk = 34
        versionCode = runNumber
        versionName = "1.$runNumber"
    }

    signingConfigs {
        create("release") {
            // Personal sideloaded app: the key lives in the repo so CI can sign
            // every build the same way (updates install over the old app).
            storeFile = file("lingo-lock.keystore")
            storePassword = "lingo-lock-hub"
            keyAlias = "lingo"
            keyPassword = "lingo-lock-hub"
        }
    }

    buildTypes {
        getByName("release") {
            isMinifyEnabled = false
            signingConfig = signingConfigs.getByName("release")
        }
        getByName("debug") {
            signingConfig = signingConfigs.getByName("release")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }

    // The same built-in dictionary HUB ships (src/lingo/dict/words.json).
    sourceSets {
        getByName("main") { assets.srcDirs("src/main/assets", "../../src/lingo/dict") }
    }

    lint {
        checkReleaseBuilds = false
        abortOnError = false
    }
}
