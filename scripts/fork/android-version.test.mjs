import assert from "node:assert/strict";
import { test } from "node:test";

import { androidVersion } from "./android-version.mjs";
import { compareCustomVersions } from "./release-version.mjs";

/** The version code of every app installed by hand before releases carried one. */
const LAST_MANUAL_VERSION_CODE = 31300;

test("turns a release tag into an Android version", () => {
  assert.deepEqual(androidVersion("v3.14.0-custom.2"), { versionCode: 3140002, versionName: "3.14.0-custom.2" });
});

test("every release is newer than the apps installed by hand", () => {
  assert.ok(androidVersion("v3.14.0-custom.1").versionCode > LAST_MANUAL_VERSION_CODE);
});

test("orders releases the way the image publisher does", () => {
  const tags = [
    "v3.9.99-custom.99",
    "v3.14.0-custom.1",
    "v3.14.0-custom.2",
    "v3.14.0-custom.10",
    "v3.14.1-custom.1",
    "v3.15.0-custom.1",
    "v4.0.0-custom.1",
  ];
  for (let index = 1; index < tags.length; index++) {
    assert.equal(compareCustomVersions(tags[index], tags[index - 1]), 1);
    assert.ok(androidVersion(tags[index]).versionCode > androidVersion(tags[index - 1]).versionCode, `${tags[index]} must be newer`);
  }
});

test("a branch build is never an update", () => {
  const name = `sha-${"a".repeat(40)}`;
  assert.deepEqual(androidVersion(name), { versionCode: 1, versionName: name });
});

for (const value of ["v3.100.0-custom.1", "v3.14.100-custom.1", "v3.14.0-custom.100", "v2101.0.0-custom.1", "v3.14.0", "sha-abc", "", undefined]) {
  test(`refuses ${String(value)}`, () => assert.throws(() => androidVersion(value)));
}
