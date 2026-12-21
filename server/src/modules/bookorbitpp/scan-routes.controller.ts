import { Body, Controller, HttpCode, HttpStatus, Param, ParseIntPipe, Post, Res } from '@nestjs/common';
import { RouteConfig } from '@nestjs/platform-fastify';
import { Throttle } from '@nestjs/throttler';
import type { FastifyReply } from 'fastify';
import type { LocateTextResponse, VisionScanResponse, VisualMatchResponse } from '@bookorbit/types';

import { InteractiveOnly } from '../../common/decorators/api-key-policy.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { RequestUser } from '../../common/types/request-user';
import { LocateTextDto } from '../page-locator/dto/locate-text.dto';
import { PageLocatorService } from '../page-locator/page-locator.service';
import { VISION_SCAN_BODY_LIMIT_BYTES, VisionScanDto } from '../vision-scan/dto/vision-scan.dto';
import { VisionScanController } from '../vision-scan/vision-scan.controller';
import { VisionScanService } from '../vision-scan/vision-scan.service';
import { VisualMatchDto } from '../visual-match/dto/visual-match.dto';
import { VisualMatchService } from '../visual-match/visual-match.service';

/** Photo scans of covers, shelves and pages. Nothing is stored; each match reads only books the caller may see. */
@Controller('bookorbitpp/scan')
@InteractiveOnly()
export class BookOrbitPpScanController {
  private readonly vision: VisionScanController;

  constructor(
    visionScan: VisionScanService,
    private readonly visualMatch: VisualMatchService,
    private readonly pageLocator: PageLocatorService,
  ) {
    this.vision = new VisionScanController(visionScan);
  }

  @Post('vision')
  @HttpCode(HttpStatus.OK)
  @RouteConfig({ bodyLimit: VISION_SCAN_BODY_LIMIT_BYTES })
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  scan(@Body() dto: VisionScanDto, @CurrentUser() user: RequestUser, @Res({ passthrough: true }) reply: FastifyReply): Promise<VisionScanResponse> {
    return this.vision.scan(dto, user, reply);
  }

  @Post('match')
  @HttpCode(HttpStatus.OK)
  match(@Body() dto: VisualMatchDto, @CurrentUser() user: RequestUser): Promise<VisualMatchResponse> {
    return this.visualMatch.match(user, dto);
  }

  @Post('files/:fileId/locate-text')
  @HttpCode(HttpStatus.OK)
  locateText(
    @Param('fileId', ParseIntPipe) fileId: number,
    @Body() dto: LocateTextDto,
    @CurrentUser() user: RequestUser,
  ): Promise<LocateTextResponse> {
    return this.pageLocator.locateText(fileId, dto.text, user);
  }
}
