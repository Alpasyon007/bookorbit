import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";

const ROUTE = "/api/v1/bookorbitpp/app-update";

/**
 * Checks that the image offers exactly the app package it was built with, or none, and only to a
 * signed-in session. `releasePath` is the `release.json` the image build was given.
 */
export async function checkAppPackage({ baseUrl, token, releasePath, timeoutMs = 60_000 }) {
  const get = (path, headers = {}) => fetch(new URL(path, baseUrl), { headers, redirect: "error", signal: AbortSignal.timeout(timeoutMs) });
  const session = { authorization: `Bearer ${token}` };
  const expected = releasePath && existsSync(releasePath) ? JSON.parse(readFileSync(releasePath, "utf8")) : null;

  for (const path of [ROUTE, `${ROUTE}/package`]) {
    const refused = await get(path);
    await refused.body?.cancel();
    assert.equal(refused.status, 401, `${path} must need a session`);
  }

  const described = await get(ROUTE, session);
  assert.equal(described.status, 200, "The app package must be described");
  assert.deepEqual(await described.json(), { release: expected }, "The image must describe the package it was built with");
  if (!expected) return "no app package";

  const whole = await get(`${ROUTE}/package?sha256=${expected.sha256}`, session);
  assert.equal(whole.status, 200, "The app package must download");
  const bytes = Buffer.from(await whole.arrayBuffer());
  assert.equal(bytes.length, expected.size, "The downloaded app package must be complete");
  assert.equal(createHash("sha256").update(bytes).digest("hex"), expected.sha256, "The downloaded app package must match its digest");

  const rest = await get(`${ROUTE}/package`, { ...session, range: `bytes=${expected.size - 4}-`, "if-range": whole.headers.get("etag") });
  assert.equal(rest.status, 206, "An interrupted app download must be able to continue");
  assert.ok(Buffer.from(await rest.arrayBuffer()).equals(bytes.subarray(-4)), "A continued download must bring the missing bytes");
  return `app package ${expected.versionName}`;
}
