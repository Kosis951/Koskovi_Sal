# TK Koškovi pro Android

Nativní aplikace (Kotlin, Jetpack Compose) se stejnými funkcemi jako iPhone:
kalendář sálu, lekce s trenéry, rozpis externího trenéra a účet.

## Sestavení

APK sestavuje GitHub (workflow **Android**) při každé změně ve složce `android/`
a zveřejní ho jako vydání `android-latest`. NAS ho nabízí na
<https://app.tkkoskovi.cz/app/koskovi-sal.apk> (relay si ho stáhne z vydání).

## Podpisový klíč

Aby šlo aplikaci aktualizovat bez přeinstalace, musí být každá verze podepsaná
stejným klíčem. Klíč patří do jedné GitHub secret `ANDROID_SIGNING`: heslo, dvojtečka a soubor s klíčem
(PKCS12, alias `koskovi`) v base64.

Klíč vytvoří a uložením provede `powershell -ExecutionPolicy Bypass -File androidytvor-klic.ps1`.
S klíčem se k APK zveřejní i `version.json`: podle něj si aplikace najde novou verzi a sama se
aktualizuje (`Updates.kt`; zkouška v emulátoru je `.github/workflows/android-update-test.yml`).

Bez nich se APK podepíše ladicím klíčem stroje, na kterém se sestavuje.

## Upozornění (Firebase Cloud Messaging)

Projekt ve Firebase: `tk-koskovi` (účet klubu, tarif Spark zdarma).

Upozornění chodí přes Google, stejně jako na iPhonu přes Apple; nic dalšího se
do telefonu instalovat nemusí.

1. V [konzoli Firebase](https://console.firebase.google.com) vytvoř projekt
   (Google Analytics není potřeba) a přidej do něj Android aplikaci s názvem
   balíčku `cz.tkkoskovi.sal`.
2. Stáhni `google-services.json` a celý jeho obsah vlož do GitHub secretu
   `GOOGLE_SERVICES_JSON`. Bez něj se aplikace sestaví, jen bez upozornění.
3. Nastavení projektu → Servisní účty → Vygenerovat nový soukromý klíč →
   soubor patří na NAS do `/docker/koskovi-push/secrets/fcm.json` (relay posílá
   upozornění jeho jménem).
