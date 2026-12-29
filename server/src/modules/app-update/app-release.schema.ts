import type { AppPackageRelease } from '@bookorbit/types';
import { z } from 'zod';

const sha256 = z.string().regex(/^[0-9a-f]{64}$/);
const positiveInteger = z.number().int().positive();

/** `release.json`, written beside the package by `scripts/fork/package-android.mjs`. */
export const appReleaseSchema: z.ZodType<AppPackageRelease> = z.object({
  packageName: z.string().regex(/^[A-Za-z]\w*(\.[A-Za-z]\w*)+$/),
  versionCode: positiveInteger,
  versionName: z.string().regex(/^[\w.-]{1,128}$/),
  minSdk: positiveInteger,
  size: positiveInteger,
  sha256,
  signerSha256: sha256,
});
