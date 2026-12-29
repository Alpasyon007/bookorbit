import { pathToFileURL } from "node:url";

import { parseCustomVersion } from "./release-version.mjs";

/** Android's own upper limit for a version code. */
const MAX_VERSION_CODE = 2_100_000_000;

/**
 * Android orders versions by one integer, so a release tag becomes MAJOR, then two digits each for
 * minor, patch and custom revision: v3.14.0-custom.2 is 3140002. A branch build gets 1, which no
 * installed app would take for an update.
 */
export function androidVersion(version) {
  if (typeof version === "string" && /^sha-[0-9a-f]{40}$/.test(version)) return { versionCode: 1, versionName: version };
  const { upstreamVersion, revision } = parseCustomVersion(version);
  const [major, minor, patch] = upstreamVersion.slice(1).split(".").map(Number);
  if ([minor, patch, revision].some((part) => part > 99)) {
    throw new Error("Android version codes keep two digits each for minor, patch and custom revision; review the scheme before going past 99");
  }
  const versionCode = major * 1_000_000 + minor * 10_000 + patch * 100 + revision;
  if (versionCode > MAX_VERSION_CODE) throw new Error("Android does not accept a version code this high");
  return { versionCode, versionName: version.slice(1) };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    if (process.argv.length !== 3) throw new Error("Pass exactly one custom release tag");
    const { versionCode, versionName } = androidVersion(process.argv[2]);
    console.log(`-PappVersionCode=${versionCode}\n-PappVersionName=${versionName}`);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
