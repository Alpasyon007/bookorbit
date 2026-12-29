import assert from "node:assert/strict";
import { test } from "node:test";

import { latestBuildTools, parseBadging, parseSigner, releaseDescription } from "./package-android.mjs";

const SIGNER = "4".repeat(64);
const BADGING = [
  "package: name='app.bookorbitpp.android' versionCode='3140002' versionName='3.14.0-custom.2' platformBuildVersionName='17'",
  "minSdkVersion:'26'",
  "targetSdkVersion:'37'",
  "application-label:'BookOrbit++'",
].join("\n");
const CERTIFICATES = [
  "V2 Signer: certificate DN: CN=BookOrbit++",
  `V2 Signer: certificate SHA-256 digest: ${SIGNER}`,
  `V3 Signer: certificate SHA-256 digest: ${SIGNER}`,
].join("\n");

const input = (overrides = {}) => ({
  badging: BADGING,
  signer: CERTIFICATES,
  bytes: Buffer.from("abc"),
  version: "v3.14.0-custom.2",
  ...overrides,
});

test("describes the package from what is in it", () => {
  assert.deepEqual(releaseDescription(input()), {
    packageName: "app.bookorbitpp.android",
    versionCode: 3140002,
    versionName: "3.14.0-custom.2",
    minSdk: 26,
    size: 3,
    sha256: "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    signerSha256: SIGNER,
  });
});

test("reads the minimum Android version from older build tools too", () => {
  assert.equal(parseBadging(BADGING.replace("minSdkVersion", "sdkVersion")).minSdk, 26);
});

test("stops a package built for another version or another app", () => {
  assert.throws(() => releaseDescription(input({ version: "v3.14.0-custom.3" })), /another version/);
  assert.throws(() => releaseDescription(input({ badging: BADGING.replace("app.bookorbitpp.android", "app.example.other") })), /another app/);
  assert.throws(() => releaseDescription(input({ badging: "" })), /could not be read/);
});

test("stops a package with no signer or with two", () => {
  assert.throws(() => parseSigner("DOES NOT VERIFY"), /exactly one key/);
  assert.throws(() => parseSigner(`${CERTIFICATES}\nSigner #2 certificate SHA-256 digest: ${"5".repeat(64)}`), /exactly one key/);
});

test("uses the newest numbered build tools", () => {
  assert.equal(latestBuildTools(["36.1.0", "9.0.0", "37.0.0", "38.0.0-rc1"]), "37.0.0");
  assert.throws(() => latestBuildTools([]), /No Android build tools/);
});
