import { NotFoundException } from '@nestjs/common';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { APP_PACKAGE_FILE, APP_RELEASE_FILE, AppUpdateService } from './app-update.service';

const PACKAGE = Buffer.from('not really an apk');
const RELEASE = {
  packageName: 'app.bookorbitpp.android',
  versionCode: 3140002,
  versionName: '3.14.0-custom.2',
  minSdk: 26,
  size: PACKAGE.length,
  sha256: 'a'.repeat(64),
  signerSha256: 'b'.repeat(64),
};

describe('AppUpdateService', () => {
  let dir: string;
  let warn: ReturnType<typeof vi.spyOn>;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'app-update-'));
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await rm(dir, { recursive: true, force: true });
  });

  function create(packageDir: string | undefined = dir) {
    const service = new AppUpdateService({ packageDir });
    warn = vi.spyOn(service['logger'], 'warn').mockImplementation(() => undefined);
    return service;
  }

  async function put(release: unknown, file: Buffer | null = PACKAGE) {
    await writeFile(join(dir, APP_RELEASE_FILE), typeof release === 'string' ? release : JSON.stringify(release));
    if (file) await writeFile(join(dir, APP_PACKAGE_FILE), file);
  }

  it('describes the package beside its release file', async () => {
    await put(RELEASE);
    const service = create();
    expect(await service.getUpdate()).toEqual({ release: RELEASE });
    expect(await service.getPackage(RELEASE.sha256)).toMatchObject({ release: RELEASE, path: join(dir, APP_PACKAGE_FILE) });
    expect(warn).not.toHaveBeenCalled();
  });

  it('offers nothing, quietly, where no package was built in', async () => {
    const unset = new AppUpdateService({ packageDir: undefined });
    expect(await unset.getUpdate()).toEqual({ release: null });
    const empty = create();
    expect(await empty.getUpdate()).toEqual({ release: null });
    expect(warn).not.toHaveBeenCalled();
    await expect(empty.getPackage()).rejects.toBeInstanceOf(NotFoundException);
  });

  it('refuses a package other than the one the app was told about', async () => {
    await put(RELEASE);
    await expect(create().getPackage('c'.repeat(64))).rejects.toThrow('no longer offered');
  });

  it('sees a replaced package without a restart', async () => {
    await put(RELEASE);
    const service = create();
    await service.getUpdate();
    await put({ ...RELEASE, versionCode: 3140003, versionName: '3.14.0-custom.3' });
    expect((await service.getUpdate()).release?.versionCode).toBe(3140003);
  });

  it.each([
    ['is not JSON', '{'],
    ['has a version that is not a number', { ...RELEASE, versionCode: '3140002' }],
    ['has a malformed digest', { ...RELEASE, sha256: 'nope' }],
    ['has a version name unfit for a file name', { ...RELEASE, versionName: '../../etc' }],
    ['gives another size than the file has', { ...RELEASE, size: PACKAGE.length + 1 }],
  ])('offers nothing and logs why when the release file %s', async (_case, release) => {
    await put(release);
    const service = create();
    expect(await service.getUpdate()).toEqual({ release: null });
    expect(warn).toHaveBeenCalledWith(
      expect.stringMatching(/^\[app_update\.load\] \[fail\] durationMs=\d+ errorClass=\w+ error=".*" - app package not offered$/s),
    );
  });

  it('offers nothing when the package is missing or a folder', async () => {
    await put(RELEASE, null);
    expect(await create().getUpdate()).toEqual({ release: null });
    await mkdir(join(dir, APP_PACKAGE_FILE));
    expect(await create().getUpdate()).toEqual({ release: null });
    expect(warn).toHaveBeenCalled();
  });
});
