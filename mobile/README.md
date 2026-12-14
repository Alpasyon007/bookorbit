# BookOrbit++ for Android

A personal Android app for the fork, built with Capacitor around the fork's own Vue client. This is a modified version of BookOrbit and is not an official BookOrbit release. It is built for self use only: rename it before sharing it or hosting it for anyone else (ADDITIONAL_TERMS.md section 4).

## How it works

- The client is bundled inside the APK (`vite build --mode app` writes it to `www/`) and runs at `http://localhost`, so the app opens without a server.
- The sign-in page asks for the server address first. The app checks `GET /api/v1/server-identity` natively, saves the address with up to five recent ones and keeps downloads per server instance, so a new address for the same server keeps the account and downloads.
- The client still calls relative `/api/...` URLs. Native code answers them: GET requests come from downloaded copies when the app has them and from the server otherwise; requests with a body pass through a small native stash, because Android hides request bodies from WebView interception. Session cookies stay in Android's cookie store under the server's address.
- Live updates (socket.io) connect to the server directly.
- When the server cannot be reached, the app keeps working: Home and Library show downloaded books, downloaded books and audiobooks open, and reading positions, bookmarks and highlights are queued and synced when the server is back. Pages that need the server say so instead of failing.
- Plain `http://` addresses are allowed (cleartext is enabled for LAN servers) and the sign-in page warns about them.

## Native features

- **Downloads into the app**: a foreground service downloads books and audio into app storage with a progress notification and Cancel all. Transfers resume after interruptions and wait for the server instead of failing. The Downloads tab shows storage used, reading and listening sections, search and sorting.
- **App navigation**: bottom tabs for Home, Library, Search, Downloads and More, with full-screen readers.
- **Audiobooks** keep playing in the background through a Media3 foreground service with notification, lock-screen and headset controls, audio focus and a sleep timer.
- **Text recognition** (ML Kit, bundled Latin model) reads photographed pages for the page scan.
- **Save file to device**: the book page's secondary action saves the original file to the Downloads folder; images from Year in Review open the share sheet.
- **Share or "Open with"** ebooks, comics and audiobooks from other apps to upload them to the Library Dock.
- **OIDC** sign-in runs inside the app; Google sign-in opens a Custom Tab and returns with "Continue in BookOrbit++".

## Requirements

- Android SDK (Android Studio installs it under `%LOCALAPPDATA%\Android\Sdk`) and JDK 21.
- The BookOrbit++ server, built from the same branch, with `FORK_OPEN_APP_ROUTES=true` for the routes upstream reserves for its official apps.

## Build a debug APK

```powershell
cd client
npx vite build --mode app
cd ..\mobile
npx --yes pnpm@12.23.0 install
npx cap sync android
$env:ANDROID_HOME = "$env:LOCALAPPDATA\Android\Sdk"
cd android; .\gradlew.bat assembleDebug
```

The APK is written to `android/app/build/outputs/apk/debug/app-debug.apk`. Install it with `adb install -r` or copy it to the phone. Rebuild the client and run `npx cap sync android` again after changing anything in `client/`.
