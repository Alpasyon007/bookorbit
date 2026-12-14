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
};

export default config;
