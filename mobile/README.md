# BookOrbit++ for Android

A personal Capacitor shell around the fork's web client. This is a modified version of BookOrbit and is not an official BookOrbit release. It is built for self use only: rename it before sharing it or hosting it for anyone else (ADDITIONAL_TERMS.md section 4).

## How it works

- First launch shows a bundled connect screen (`www/index.html`). Enter the server address; the app checks `GET /api/v1/server-identity` through native HTTP, saves the address and up to five recent ones, and restarts on that server.
- The server's own sign-in page then loads, so password, OIDC and setup flows behave as in a browser. Inside the app the sign-in page shows the current server with a **Change server** button, which returns to the connect screen.
- `MainActivity` builds the Capacitor config from the saved address at start-up, so the native bridge and plugins stay available on the server's pages.
- When the server cannot be reached, a local page offers **Try again** and **Change server**.
- Plain `http://` addresses are allowed (cleartext is enabled for LAN servers) and the connect screen warns about them. Offline downloads need `https://`, because service workers and Cache Storage need a secure origin.

## Native features

- **Audiobooks** keep playing in the background through a Media3 foreground service with notification, lock-screen and headset controls, audio focus and a sleep timer.
- **Offline**: books downloaded in the app open without a connection. A cold start with no network opens the Downloads page; the error page also links to it.
- **Text recognition** (ML Kit, bundled Latin model) reads photographed pages for the page scan.
- **Downloads and exports** are saved to the Downloads folder; images from Year in Review open the share sheet.
- **Share or "Open with"** ebooks, comics and audiobooks from other apps to upload them to the Library Dock.
- **OIDC** sign-in stays inside the app; Google sign-in opens a Custom Tab and returns with "Continue in BookOrbit++".

## Requirements

- Android SDK (Android Studio installs it under `%LOCALAPPDATA%\Android\Sdk`) and JDK 21.
- The BookOrbit++ server with `FORK_OPEN_APP_ROUTES=true` for the routes upstream reserves for its official apps.

## Build a debug APK

```powershell
cd mobile
npx --yes pnpm@12.23.0 install
npx cap sync android
$env:ANDROID_HOME = "$env:LOCALAPPDATA\Android\Sdk"
cd android; .\gradlew.bat assembleDebug
```

The APK is written to `android/app/build/outputs/apk/debug/app-debug.apk`. Install it with `adb install -r` or copy it to the phone. Run `npx cap sync android` again after changing anything in `www/`.
