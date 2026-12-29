import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

import { checkAppPackage } from "./smoke-app-package.mjs";

const BYTES = Buffer.from("0123456789");
const RELEASE = { versionName: "3.14.0-custom.2", size: BYTES.length, sha256: createHash("sha256").update(BYTES).digest("hex") };

async function fixture(t, { release = RELEASE, bytes = BYTES, open = false, ranges = true, carried = RELEASE } = {}) {
  const server = createServer((req, res) => {
    if (!open && req.headers.authorization !== "Bearer token") return res.writeHead(401).end("{}");
    if (!req.url.includes("/package")) return res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ release }));
    const start = ranges && req.headers["if-range"] === '"v1"' ? Number(/bytes=(\d+)-/.exec(req.headers.range)[1]) : 0;
    return res.writeHead(start ? 206 : 200, { etag: '"v1"' }).end(bytes.subarray(start));
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const dir = mkdtempSync(join(tmpdir(), "app-package-"));
  const releasePath = join(dir, "release.json");
  if (carried) writeFileSync(releasePath, JSON.stringify(carried));
  t.after(async () => {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    rmSync(dir, { recursive: true, force: true });
  });
  return { baseUrl: `http://127.0.0.1:${server.address().port}`, token: "token", releasePath, timeoutMs: 2_000 };
}

test("accepts an image that serves the package it was built with", async (t) => {
  assert.equal(await checkAppPackage(await fixture(t)), "app package 3.14.0-custom.2");
});

test("accepts an image built without a package that says so", async (t) => {
  assert.equal(await checkAppPackage(await fixture(t, { release: null, carried: null })), "no app package");
});

for (const [name, options, message] of [
  ["open to anyone", { open: true }, /need a session/],
  ["silent about its package", { release: null }, /describe the package/],
  ["offering a package nobody built", { carried: null }, /describe the package/],
  ["sending a short file", { bytes: BYTES.subarray(1) }, /complete/],
  ["sending other bytes", { bytes: Buffer.from("9876543210") }, /digest/],
  ["unable to continue a download", { ranges: false }, /continue/],
]) {
  test(`blocks an image ${name}`, async (t) => {
    await assert.rejects(checkAppPackage(await fixture(t, options)), message);
  });
}
