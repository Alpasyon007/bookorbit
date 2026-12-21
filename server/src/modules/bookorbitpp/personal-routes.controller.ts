import { Body, Controller, Get, Header, HttpCode, HttpStatus, Param, ParseIntPipe, ParseUUIDPipe, Post, Put, Query } from '@nestjs/common';
import type {
  AchievementCelebrationClaim,
  Locale,
  NotebookBooksResponse,
  NotebookEntriesResponse,
  NotebookOnThisDayResponse,
  NotebookOverview,
  NotebookReviewResponse,
  YearReviewResponse,
} from '@bookorbit/types';

import { InteractiveOnly } from '../../common/decorators/api-key-policy.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequestLocale } from '../../common/decorators/request-locale.decorator';
import type { RequestUser } from '../../common/types/request-user';
import { AchievementService } from '../achievement/achievement.service';
import {
  NotebookBooksQueryDto,
  NotebookEntriesQueryDto,
  NotebookOnThisDayQueryDto,
  NotebookOverviewQueryDto,
  NotebookReviewQueryDto,
} from '../notebook/dto/notebook-query.dto';
import { NotebookService } from '../notebook/notebook.service';
import { UpsertUserPreferenceDto } from '../user-preferences/dto/upsert-user-preference.dto';
import { UserPreferencesService } from '../user-preferences/user-preferences.service';
import { YearReviewService } from '../year-review/year-review.service';

/** The caller's own notebook, Year in Review, highlight colour names and achievement celebrations. */
@Controller('bookorbitpp')
@InteractiveOnly()
export class BookOrbitPpPersonalController {
  constructor(
    private readonly notebook: NotebookService,
    private readonly yearReview: YearReviewService,
    private readonly preferences: UserPreferencesService,
    private readonly achievements: AchievementService,
  ) {}

  @Get('notebook/entries')
  notebookEntries(@CurrentUser() user: RequestUser, @Query() query: NotebookEntriesQueryDto): Promise<NotebookEntriesResponse> {
    return this.notebook.entries(user, query);
  }

  @Get('notebook/overview')
  notebookOverview(@CurrentUser() user: RequestUser, @Query() query: NotebookOverviewQueryDto): Promise<NotebookOverview> {
    return this.notebook.overview(user, query);
  }

  @Get('notebook/books')
  notebookBooks(@CurrentUser() user: RequestUser, @Query() query: NotebookBooksQueryDto): Promise<NotebookBooksResponse> {
    return this.notebook.books(user, query);
  }

  @Get('notebook/review')
  notebookReview(@CurrentUser() user: RequestUser, @Query() query: NotebookReviewQueryDto): Promise<NotebookReviewResponse> {
    return this.notebook.review(user, query);
  }

  @Get('notebook/on-this-day')
  notebookOnThisDay(@CurrentUser() user: RequestUser, @Query() query: NotebookOnThisDayQueryDto): Promise<NotebookOnThisDayResponse> {
    return this.notebook.onThisDay(user, query);
  }

  @Get('year-review/:year')
  yearInReview(@Param('year', ParseIntPipe) year: number, @CurrentUser() user: RequestUser): Promise<YearReviewResponse> {
    return this.yearReview.getYear(user, year);
  }

  @Get('annotation-colors')
  async annotationColors(@CurrentUser() user: RequestUser) {
    return { settings: await this.preferences.getAnnotationColorNamePreferences(user.id) };
  }

  @Put('annotation-colors')
  @HttpCode(HttpStatus.NO_CONTENT)
  async saveAnnotationColors(@Body() dto: UpsertUserPreferenceDto, @CurrentUser() user: RequestUser): Promise<void> {
    await this.preferences.upsertAnnotationColorNamePreferences(user.id, dto.settings);
  }

  @Post('celebrations/claim')
  @Header('Vary', 'Accept-Language')
  claimCelebration(@CurrentUser() user: RequestUser, @RequestLocale() locale: Locale): Promise<AchievementCelebrationClaim | null> {
    return this.achievements.claimCelebration(user, locale);
  }

  @Post('celebrations/:claimId/acknowledge')
  @HttpCode(HttpStatus.NO_CONTENT)
  async acknowledgeCelebration(@CurrentUser() user: RequestUser, @Param('claimId', new ParseUUIDPipe()) claimId: string): Promise<void> {
    await this.achievements.acknowledgeCelebration(user, claimId);
  }
}
