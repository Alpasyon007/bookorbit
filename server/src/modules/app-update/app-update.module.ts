import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';

import { appUpdateConfig } from './app-update.config';
import { AppUpdateService } from './app-update.service';

@Module({
  imports: [ConfigModule.forFeature(appUpdateConfig)],
  providers: [AppUpdateService],
  exports: [AppUpdateService],
})
export class AppUpdateModule {}
