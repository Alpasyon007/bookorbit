import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";

import { androidVersion } from "./android-version.mjs";

/**
 * Puts a built Android package where the image build picks it up: `bookorbitpp.apk` with the
 * `release.json` that `server/src/modules/app-update` reads. What it writes comes from the package
 * itself, and a package that is not the expected version of this app stops the release.
 */
const APPLICATION_ID = "app.bookorbitpp.android";
const PACKAGE_FILE = "bookorbitpp.apk";
const RELEASE_FILE = "release.json";

export function latestBuildTools(versions) {
  const numbered = versions.filter((version) => /^\d+\.\d+\.\d+$/.test(version));
  assert.ok(numbered.length, "No Android build tools are installed");
  return numbered.sort((left, right) => left.localeCompare(right, "en", { numeric: true })).at(-1);
}

/** `aapt2 dump badging` output. */
export function parseBadging(output) {
  const app = /^package: name='([^']+)' versionCode='(\d+)' versionName='([^']*)'/m.exec(output);
  const minSdk = /^(?:minSdkVersion|sdkVersion):'(\d+)'/m.exec(output);
  assert.ok(app && minSdk, "The package manifest could not be read");
  return { packageName: app[1], versionCode: Number(app[2]), versionName: app[3], minSdk: Number(minSdk[1]) };
}

/** `apksigner verify --print-certs` output. The app compares one certificate, so a second signer is a mistake. */
export function parseSigner(output) {
  const digests = new Set([...output.matchAll(/certificate SHA-256 digest: ([0-9a-f]{64})/g)].map((match) => match[1]));
  assert.equal(digests.size, 1, "The package must be signed by exactly one key");
  return [...digests][0];
}

export function releaseDescription({ badging, signer, bytes, version }) {
  const { packageName, versionCode, versionName, minSdk } = parseBadging(badging);
  const expected = androidVersion(version);
  assert.equal(packageName, APPLICATION_ID, "The package is for another app");
  assert.deepEqual({ versionCode, versionName }, expected, "The package was built for another version");
  return {
    packageName,
    versionCode,
    versionName,
    minSdk,
    size: bytes.length,
    sha256: createHash("sha256").update(bytes).digest("hex"),
    signerSha256: parseSigner(signer),
  };
}

function buildTools() {
  const home = process.env.ANDROID_HOME;
  assert.ok(home, "ANDROID_HOME is required");
  const versions = join(home, "build-tools");
  return join(versions, latestBuildTools(readdirSync(versions)));
}

function apksigner(tools, args) {
  const java = process.env.JAVA_HOME ? join(process.env.JAVA_HOME, "bin", "java") : "java";
  return execFileSync(java, ["-jar", join(tools, "lib", "apksigner.jar"), ...args], { encoding: "utf8" });
}

/** Signs a copy with the only key in the keystore. The password stays in the environment, out of process lists. */
function sign(tools, apk, keystore) {
  assert.ok(process.env.ANDROID_KEYSTORE_PASSWORD, "ANDROID_KEYSTORE_PASSWORD is required to sign");
  const signed = join(process.env.RUNNER_TEMP ?? tmpdir(), `bookorbitpp-signed-${process.pid}.apk`);
  const key = ["--ks", keystore, "--ks-pass", "env:ANDROID_KEYSTORE_PASSWORD"];
  apksigner(tools, ["sign", ...key, "--v4-signing-enabled", "false", "--out", signed, apk]);
  return signed;
}

export function packageAndroid({ apk, out, version, keystore }) {
  const tools = buildTools();
  const file = keystore ? sign(tools, apk, keystore) : apk;
  const release = releaseDescription({
    badging: execFileSync(join(tools, "aapt2"), ["dump", "badging", file], { encoding: "utf8", maxBuffer: 16 * 1024 * 1024 }),
    signer: apksigner(tools, ["verify", "--print-certs", file]),
    bytes: readFileSync(file),
    version,
  });
  mkdirSync(out, { recursive: true });
  copyFileSync(file, join(out, PACKAGE_FILE));
  writeFileSync(join(out, RELEASE_FILE), `${JSON.stringify(release, null, 2)}\n`);
  return release;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    const { values } = parseArgs({
      options: { apk: { type: "string" }, out: { type: "string" }, version: { type: "string" }, keystore: { type: "string" } },
    });
    assert.ok(values.apk && values.out && values.version, "Pass --apk, --out and --version, and --keystore to sign");
    const release = packageAndroid(values);
    console.log(`Packaged ${release.packageName} ${release.versionName} (${release.versionCode}), signed by ${release.signerSha256}`);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
