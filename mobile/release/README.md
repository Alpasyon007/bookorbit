# App package for the server image

The image build copies this folder to `/app/app-release`, where the server looks for the Android app it offers as an update.

The release workflow fills it: `scripts/fork/package-android.mjs` writes `bookorbitpp.apk` and the `release.json` that describes it. Both are kept out of git. Without them the image builds as usual and the server says it has no app update.
