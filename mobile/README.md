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

- **Downloads into the app**: a foreground service downloads books and audio into app storage with a progress notification and Cancel all. Transfers resume after interruptions and wait for the server instead of failing. The Downloads tab shows storage used, reading and listening sections, search and sorting. Only the app keeps books offline; the web client has no Downloads page.
- **App navigation**: bottom tabs for Home, Library, Search, Downloads and More, with full-screen readers.
- **Audiobooks** play natively (ExoPlayer in a Media3 library service): with the screen off or the app closed, from downloaded files without the server, with notification, lock-screen, headset and car controls, a native sleep timer (duration or end of chapter) and speeds up to 4x. The player sends your place to the server once a minute and at once on pause or seek, and keeps it while offline until the server is back.
- **Android Auto** lists Continue listening and Downloaded audiobooks, plays them with chapter and speed controls, and accepts voice requests.
- **Home-screen widget** shows the book in progress with its cover and progress. Tapping it opens the book where you left off; Listen starts audio without opening the app.
- **Edge to edge**: the app draws under the status and navigation bars, the status bar icons follow the theme, and readers hide the system bars while reading (swipe from the edge to see them).
- **Back button** closes what is open on top (a menu, sheet, dialog or reader panel), then goes to the previous page. It leaves the app only from Home or the sign-in page.
- **Reader text selection**: selecting book text shows only the reader's own menu (highlight, note, dictionary and the rest) without the system Copy/Share bar over it. Text fields in the reader and every other page keep the system bar, so Paste still works.
- **Activity, Constellations and phone-sized Requests**: a year dial and achievement orbit under More > Activity, a map of who is tied to whom from the story guide, and a request form with a barcode scan.
- **Text recognition** (ML Kit, bundled Latin model) reads photographed pages for the page scan.
- **Save file to device**: the book page's secondary action saves the original file to the Downloads folder; images from Year in Review open the share sheet.
- **Share or "Open with"** ebooks, comics and audiobooks from other apps to upload them to the Library Dock.
- **OIDC** sign-in runs inside the app; Google sign-in opens a Custom Tab and returns with "Continue in BookOrbit++".

## Requirements

- Android SDK (Android Studio installs it under `%LOCALAPPDATA%\Android\Sdk`) and JDK 21.
- The BookOrbit++ server built from the same branch. The app does not provide upstream's app attestation. The story guide, notebook, reading companion, Year in Review and photo scans use the fork's own `/api/v1/bookorbitpp` routes, so an official BookOrbit server, or an older BookOrbit++ one, does not offer them to this app.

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

Use `.\gradlew.bat assembleRelease` for a release build (`android/app/build/outputs/apk/release/app-release.apk`): it is shrunk with R8. To sign it with your own key, create one with `keytool -genkeypair -v -keystore bookorbitpp-release.jks -alias bookorbitpp -keyalg RSA -keysize 4096 -validity 10000` in `mobile/android/` and describe it in `mobile/android/keystore.properties` (`storeFile`, `storePassword`, `keyAlias`, `keyPassword`); both are kept out of git. Without that file the release build is signed with the debug key, so it installs over a debug build. Switching to your own key later needs one uninstall, because Android only updates an app signed with the same key.

The debug APK is written to `android/app/build/outputs/apk/debug/app-debug.apk`. Install it with `adb install -r` or copy it to the phone. Rebuild the client and run `npx cap sync android` again after changing anything in `client/`.
