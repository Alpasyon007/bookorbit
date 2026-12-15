import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseIntPipe, Post } from '@nestjs/common';
import { AuditAction, AuditResource, Permission } from '@bookorbit/types';

import { Auditable } from '../../common/decorators/auditable.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermission } from '../../common/decorators/require-permission.decorator';
import type { RequestUser } from '../../common/types/request-user';
import { BulkRequestResearchDto, RequestResearchDto } from './dto/request-research.dto';
import { RequestResearchService } from './fulfillment/request-research.service';

/**
 * Behind `BookRequestAccess` rather than `ManageBookRequests`, because a self-fulfiller may search
 * again for a request that is theirs to drive. Who may act on which request is decided per request
 * by the service, with the same rule a grab uses.
 */
/** The choices a pass ran under, which the automated grab it may end in does not record. */
function passOverrides(body: unknown): Record<string, unknown> {
  const dto = (body ?? {}) as { minScore?: unknown; ignoreProfile?: unknown };
  return { minScore: dto.minScore ?? null, ignoreProfile: dto.ignoreProfile === true };
}

@Controller('book-request-research')
@RequirePermission(Permission.BookRequestAccess)
export class RequestResearchController {
  constructor(private readonly research: RequestResearchService) {}

  @Get('options')
  getOptions() {
    return this.research.getOptions();
  }

  @Post('search')
  @HttpCode(HttpStatus.OK)
  @Auditable({
    action: AuditAction.BookRequestGrab,
    resource: AuditResource.BookRequest,
    getMeta: (req, body) => {
      const result = body as { updated?: unknown[]; failed?: unknown[] } | null;
      return { ...passOverrides(req.body), queued: result?.updated?.length ?? 0, failed: result?.failed?.length ?? 0 };
    },
    description: 'Searched again for a selection of book requests',
  })
  searchMany(@Body() dto: BulkRequestResearchDto, @CurrentUser() user: RequestUser) {
    return this.research.searchMany(dto, user);
  }

  @Post(':id/search')
  @HttpCode(HttpStatus.OK)
  @Auditable({
    action: AuditAction.BookRequestGrab,
    resource: AuditResource.BookRequest,
    getResourceId: (req) => Number(req.params.id),
    getMeta: (req) => passOverrides(req.body),
    description: 'Searched again for a book request',
  })
  search(@Param('id', ParseIntPipe) id: number, @Body() dto: RequestResearchDto, @CurrentUser() user: RequestUser) {
    return this.research.search(id, dto, user);
  }
}
