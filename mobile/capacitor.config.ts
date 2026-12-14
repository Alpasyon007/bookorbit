import type { CapacitorConfig } from "@capacitor/cli";

// No server address here: the connect screen in www/ asks for it, and MainActivity opens the saved one.
const config: CapacitorConfig = {
  appId: "app.bookorbitpp.android",
  appName: "BookOrbit++",
  webDir: "www",
  appendUserAgent: "BookOrbitPP-Android",
};

export default config;
