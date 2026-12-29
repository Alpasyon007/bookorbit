import { ValidationPipe } from '@nestjs/common';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { Test } from '@nestjs/testing';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { appUpdateConfig } from '../app-update/app-update.config';
import { APP_PACKAGE_FILE, APP_RELEASE_FILE, AppUpdateService } from '../app-update/app-update.service';
import { BookOrbitPpAppUpdateController } from './app-update-routes.controller';

const PACKAGE = Buffer.from('0123456789');
const RELEASE = {
  packageName: 'app.bookorbitpp.android',
  versionCode: 3140002,
  versionName: '3.14.0-custom.2',
  minSdk: 26,
  size: PACKAGE.length,
  sha256: 'a'.repeat(64),
  signerSha256: 'b'.repeat(64),
};
const PACKAGE_URL = '/bookorbitpp/app-update/package';

describe('App update routes', () => {
  let app: NestFastifyApplication;
  let dir: string;

  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), 'app-update-routes-'));
    await writeFile(join(dir, APP_RELEASE_FILE), JSON.stringify(RELEASE));
    await writeFile(join(dir, APP_PACKAGE_FILE), PACKAGE);
    const module = await Test.createTestingModule({
      controllers: [BookOrbitPpAppUpdateController],
      providers: [AppUpdateService, { provide: appUpdateConfig.KEY, useValue: { packageDir: dir } }],
    }).compile();
    app = module.createNestApplication<NestFastifyApplication>(new FastifyAdapter());
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    await app.init();
    await app.getHttpAdapter().getInstance().ready();
  });

  afterAll(async () => {
    await app.close();
    await rm(dir, { recursive: true, force: true });
  });

  it('describes the package and keeps the answer out of caches', async () => {
    const response = await app.inject({ method: 'GET', url: '/bookorbitpp/app-update' });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ release: RELEASE });
    expect(response.headers['cache-control']).toBe('no-store');
  });

  it('sends the package as an Android package with a name a browser can save', async () => {
    const response = await app.inject({ method: 'GET', url: `${PACKAGE_URL}?sha256=${RELEASE.sha256}` });
    expect(response.statusCode).toBe(200);
    expect(response.rawPayload.equals(PACKAGE)).toBe(true);
    expect(response.headers['content-type']).toBe('application/vnd.android.package-archive');
    expect(response.headers['content-length']).toBe('10');
    expect(response.headers['content-disposition']).toContain('BookOrbitPP-3.14.0-custom.2.apk');
  });

  it('continues a download that was cut off, and starts over when the file changed', async () => {
    const first = await app.inject({ method: 'GET', url: PACKAGE_URL });
    const etag = String(first.headers.etag);
    const rest = await app.inject({ method: 'GET', url: PACKAGE_URL, headers: { range: 'bytes=4-', 'if-range': etag } });
    expect(rest.statusCode).toBe(206);
    expect(rest.payload).toBe('456789');
    expect(rest.headers['content-range']).toBe('bytes 4-9/10');

    const changed = await app.inject({ method: 'GET', url: PACKAGE_URL, headers: { range: 'bytes=4-', 'if-range': '"older"' } });
    expect(changed.statusCode).toBe(200);
    expect(changed.payload).toBe('0123456789');

    const past = await app.inject({ method: 'GET', url: PACKAGE_URL, headers: { range: 'bytes=10-', 'if-range': etag } });
    expect(past.statusCode).toBe(416);
    expect(past.headers['content-range']).toBe('bytes */10');
  });

  it('answers 404 for a package it no longer has and 400 for a malformed digest', async () => {
    expect((await app.inject({ method: 'GET', url: `${PACKAGE_URL}?sha256=${'c'.repeat(64)}` })).statusCode).toBe(404);
    expect((await app.inject({ method: 'GET', url: `${PACKAGE_URL}?sha256=latest` })).statusCode).toBe(400);
  });
});
