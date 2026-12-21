import { Body, Controller, Get, Headers, Param, ParseIntPipe, ParseUUIDPipe, Put, Query, Res } from '@nestjs/common';
import type { FastifyReply } from 'fastify';
import { Permission, type StoryEdit, type StoryEditsPage, type StoryGuideFix, type StoryGuideFixesPage } from '@bookorbit/types';

import { InteractiveOnly } from '../../common/decorators/api-key-policy.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermission } from '../../common/decorators/require-permission.decorator';
import { ResolvesMergedBook } from '../../common/decorators/resolves-merged-book.decorator';
import type { RequestUser } from '../../common/types/request-user';
import { PutStoryEditDto } from '../story-edits/dto/put-story-edit.dto';
import { StoryEditsQueryDto } from '../story-edits/dto/story-edits-query.dto';
import { StoryEditsService } from '../story-edits/story-edits.service';
import { PutStoryGuideFixDto, StoryGuideFixesQueryDto } from '../story-guides/dto/story-guide-fix.dto';
import { StoryGuideContentQueryDto } from '../story-guides/dto/story-guide.dto';
import { StoryGuideFixesService } from '../story-guides/fixes/story-guide-fixes.service';
import { StoryGuideContentController } from '../story-guides/story-guide-content.controller';
import { StoryGuidesService } from '../story-guides/story-guides.service';

/** A book file's story guide for the BookOrbit++ reader, with the caller's own edits and the shared fixes. */
@Controller('bookorbitpp/books')
@InteractiveOnly()
export class BookOrbitPpStoryGuideController {
  private readonly content: StoryGuideContentController;

  constructor(
    guides: StoryGuidesService,
    private readonly fixes: StoryGuideFixesService,
    private readonly storyEdits: StoryEditsService,
  ) {
    this.content = new StoryGuideContentController(guides);
  }

  @Get('files/:fileId/story-guide')
  read(
    @Param('fileId', ParseIntPipe) fileId: number,
    @Query() query: StoryGuideContentQueryDto,
    @CurrentUser() user: RequestUser,
    @Res() reply: FastifyReply,
    @Headers('if-none-match') ifNoneMatch?: string,
  ): Promise<void> {
    return this.content.read(fileId, query, user, reply, ifNoneMatch);
  }

  @Get('files/:fileId/story-guide/fixes')
  @RequirePermission(Permission.LibraryGenerateStoryGuide)
  listFixes(
    @Param('fileId', ParseIntPipe) fileId: number,
    @Query() query: StoryGuideFixesQueryDto,
    @CurrentUser() user: RequestUser,
  ): Promise<StoryGuideFixesPage> {
    return this.fixes.list(fileId, user, query);
  }

  @Put('files/:fileId/story-guide/fixes/:id')
  @RequirePermission(Permission.LibraryGenerateStoryGuide)
  putFix(
    @Param('fileId', ParseIntPipe) fileId: number,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: PutStoryGuideFixDto,
    @CurrentUser() user: RequestUser,
  ): Promise<StoryGuideFix> {
    return this.fixes.put(fileId, id, user, dto);
  }

  @Get(':bookId/story-edits')
  @ResolvesMergedBook({ params: ['bookId'] })
  listEdits(
    @Param('bookId', ParseIntPipe) bookId: number,
    @Query() query: StoryEditsQueryDto,
    @CurrentUser() user: RequestUser,
  ): Promise<StoryEditsPage> {
    return this.storyEdits.list(bookId, user, query);
  }

  @Put(':bookId/story-edits/:id')
  @ResolvesMergedBook({ params: ['bookId'] })
  putEdit(
    @Param('bookId', ParseIntPipe) bookId: number,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: PutStoryEditDto,
    @CurrentUser() user: RequestUser,
  ): Promise<StoryEdit> {
    return this.storyEdits.put(bookId, id, user, dto);
  }
}
