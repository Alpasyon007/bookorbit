import type { CapacitorConfig } from "@capacitor/cli";

// The web client is bundled into www/ and served from http://localhost; its /api requests are answered natively.
const config: CapacitorConfig = {
  appId: "app.bookorbitpp.android",
  appName: "BookOrbit++",
  webDir: "www",
  appendUserAgent: "BookOrbitPP-Android",
  server: {
    androidScheme: "http",
    hostname: "localhost",
  },
  plugins: {
    // The app draws under the status and navigation bars and pads itself with the --safe-area-inset-*
    // values this publishes. The app build's viewport-fit=cover is what lets the WebView go edge to edge.
    SystemBars: {
      insetsHandling: "css",
      initialViewportFitValueHint: "cover",
      style: "DEFAULT",
    },
  },
};

export default config;
