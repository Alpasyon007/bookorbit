import { Module } from '@nestjs/common';

import { AchievementModule } from '../achievement/achievement.module';
import { AppUpdateModule } from '../app-update/app-update.module';
import { NotebookModule } from '../notebook/notebook.module';
import { PageLocatorModule } from '../page-locator/page-locator.module';
import { ReadingHelpModule } from '../reading-help/reading-help.module';
import { StoryEditsModule } from '../story-edits/story-edits.module';
import { StoryGuidesModule } from '../story-guides/story-guides.module';
import { UserPreferencesModule } from '../user-preferences/user-preferences.module';
import { VisionScanModule } from '../vision-scan/vision-scan.module';
import { VisualMatchModule } from '../visual-match/visual-match.module';
import { YearReviewModule } from '../year-review/year-review.module';
import { BookOrbitPpAppUpdateController } from './app-update-routes.controller';
import { BookOrbitPpPersonalController } from './personal-routes.controller';
import { BookOrbitPpReadingHelpController } from './reading-help-routes.controller';
import { BookOrbitPpScanController } from './scan-routes.controller';
import { BookOrbitPpStoryGuideController } from './story-guide-routes.controller';

/**
 * The fork's own routes for its Android app, under `/bookorbitpp`. Upstream keeps its app-only routes
 * for clients that pass its attestation, and those stay as they are; upstream's docs/APP_ATTESTATION.md
 * asks a fork that wants the same features to add routes of its own. Any signed-in session may call
 * these, an API key may not, and the services behind them check permissions and library access.
 */
@Module({
  imports: [
    AchievementModule,
    AppUpdateModule,
    NotebookModule,
    PageLocatorModule,
    ReadingHelpModule,
    StoryEditsModule,
    StoryGuidesModule,
    UserPreferencesModule,
    VisionScanModule,
    VisualMatchModule,
    YearReviewModule,
  ],
  controllers: [
    BookOrbitPpAppUpdateController,
    BookOrbitPpPersonalController,
    BookOrbitPpReadingHelpController,
    BookOrbitPpScanController,
    BookOrbitPpStoryGuideController,
  ],
})
export class BookOrbitPpModule {}
