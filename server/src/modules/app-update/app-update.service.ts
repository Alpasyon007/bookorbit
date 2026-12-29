import { Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import type { AppPackageRelease, AppUpdateResponse } from '@bookorbit/types';
import { readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';

import { sanitizeLogValue } from '../../common/utils/log-sanitize.utils';
import { appReleaseSchema } from './app-release.schema';
import { appUpdateConfig } from './app-update.config';

export const APP_RELEASE_FILE = 'release.json';
export const APP_PACKAGE_FILE = 'bookorbitpp.apk';

export interface AppPackageFile {
  release: AppPackageRelease;
  path: string;
  mtimeMs: number;
}

/** The Android package this server hands to its own app. */
@Injectable()
export class AppUpdateService {
  private readonly logger = new Logger(AppUpdateService.name);

  constructor(@Inject(appUpdateConfig.KEY) private readonly config: ConfigType<typeof appUpdateConfig>) {}

  async getUpdate(): Promise<AppUpdateResponse> {
    return { release: (await this.load())?.release ?? null };
  }

  /** @param sha256 the package the app was told about, so a server that moved on meanwhile says so instead of sending another file */
  async getPackage(sha256?: string): Promise<AppPackageFile> {
    const offered = await this.load();
    if (!offered) throw new NotFoundException('This server does not carry an app package');
    if (sha256 !== undefined && sha256 !== offered.release.sha256) throw new NotFoundException('This app package is no longer offered');
    return offered;
  }

  /** A package that does not match its description is treated as absent: no phone could install it. */
  private async load(): Promise<AppPackageFile | null> {
    const dir = this.config.packageDir;
    if (!dir) return null;
    const startedAt = Date.now();
    try {
      const described = await this.readDescription(join(dir, APP_RELEASE_FILE));
      if (described === null) return null;
      const release = appReleaseSchema.parse(JSON.parse(described));
      const path = join(dir, APP_PACKAGE_FILE);
      const file = await stat(path);
      if (!file.isFile() || file.size !== release.size) throw new Error('package size does not match release.json');
      return { release, path, mtimeMs: file.mtimeMs };
    } catch (error) {
      const failure = error instanceof Error ? error : new Error(String(error));
      this.logger.warn(
        `[app_update.load] [fail] durationMs=${Date.now() - startedAt} errorClass=${failure.name} error="${sanitizeLogValue(failure.message)}" - app package not offered`,
      );
      return null;
    }
  }

  private async readDescription(path: string): Promise<string | null> {
    try {
      return await readFile(path, 'utf8');
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
      throw error;
    }
  }
}
