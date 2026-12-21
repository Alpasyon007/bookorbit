import { Body, Controller, Post, Res } from '@nestjs/common';
import { RouteConfig } from '@nestjs/platform-fastify';
import { Throttle } from '@nestjs/throttler';
import type { FastifyReply } from 'fastify';

import { InteractiveOnly } from '../../common/decorators/api-key-policy.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { RequestUser } from '../../common/types/request-user';
import { READING_HELP_BODY_LIMIT_BYTES, ReadingHelpDto } from '../reading-help/dto/reading-help.dto';
import { ReadingHelpController } from '../reading-help/reading-help.controller';
import { ReadingHelpService } from '../reading-help/reading-help.service';

/** The reading companion's answers. The AI feature switch and monthly budget apply as on upstream's route. */
@Controller('bookorbitpp/reading-help')
@InteractiveOnly()
export class BookOrbitPpReadingHelpController {
  private readonly upstream: ReadingHelpController;

  constructor(readingHelp: ReadingHelpService) {
    this.upstream = new ReadingHelpController(readingHelp);
  }

  @Post()
  @RouteConfig({ bodyLimit: READING_HELP_BODY_LIMIT_BYTES })
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  answer(@Body() dto: ReadingHelpDto, @CurrentUser() user: RequestUser, @Res() reply: FastifyReply): Promise<void> {
    return this.upstream.answer(dto, user, reply);
  }
}
