import java.util.Properties

plugins { id("com.android.application") }

// The signing key is never in this repository. See docs/driver-app.md.
val keys = Properties().apply { System.getenv("BES_SIGNING")?.let { file(it) }?.takeIf { it.exists() }?.inputStream()?.use { load(it) } }

android {
    namespace = "na.bes.driver"
    compileSdk = 36
    defaultConfig {
        applicationId = "na.bes.driver"
        minSdk = 24
        targetSdk = 36
        versionCode = 1
        versionName = "1.0.0"
        buildConfigField("String", "SITE", "\"https://bes-namibia.web.app/\"")
    }
    signingConfigs { if (keys.isNotEmpty()) create("bes") { storeFile = file(keys.getProperty("file")); storePassword = keys.getProperty("password"); keyAlias = keys.getProperty("alias"); keyPassword = keys.getProperty("password") } }
    buildTypes {
        release { isMinifyEnabled = false /* the same code that the tests ran */; signingConfig = signingConfigs.findByName("bes") }
        debug { applicationIdSuffix = ".test"; buildConfigField("String", "SITE", "\"${System.getenv("BES_TEST_SITE") ?: "http://10.0.2.2:8080/"}\"") }
    }
    buildFeatures { buildConfig = true }
    compileOptions { sourceCompatibility = JavaVersion.VERSION_17; targetCompatibility = JavaVersion.VERSION_17 }
    dependenciesInfo { includeInApk = false }
    testOptions { unitTests { isIncludeAndroidResources = true; all { it.maxHeapSize = "1400m" } } }
}

dependencies {
    implementation("androidx.activity:activity:1.10.1")
    implementation("com.journeyapps:zxing-android-embedded:4.3.0") // reads QR codes on the phone itself. Apache 2.0
    testImplementation("junit:junit:4.13.2")
    testImplementation("org.robolectric:robolectric:4.16")
}
