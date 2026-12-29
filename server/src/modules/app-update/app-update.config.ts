import { registerAs } from '@nestjs/config';

/** The folder the image build puts the Android package and its `release.json` in; unset where there is none. */
export const appUpdateConfig = registerAs('appUpdate', () => ({
  packageDir: process.env.BOOKORBITPP_APP_DIR?.trim() || undefined,
}));
