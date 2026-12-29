import { Controller, Get, Header, Headers, Query, Res } from '@nestjs/common';
import type { AppUpdateResponse } from '@bookorbit/types';
import type { FastifyReply } from 'fastify';

import { InteractiveOnly } from '../../common/decorators/api-key-policy.decorator';
import { contentDispositionHeader } from '../../common/utils/content-disposition.utils';
import { sendFileResponse } from '../../common/utils/file-range-response.utils';
import { AppUpdateService } from '../app-update/app-update.service';
import { AppPackageQueryDto } from './dto/app-package-query.dto';

/**
 * Updates for the Android app, from the server it is signed in to. Both routes need a session: the
 * version would tell a stranger which release this server runs, which `server-identity` and
 * `app-info` keep back too, and the package is tens of megabytes. No permission is asked beyond
 * that, since everyone updates only their own phone.
 */
@Controller('bookorbitpp/app-update')
@InteractiveOnly()
export class BookOrbitPpAppUpdateController {
  constructor(private readonly updates: AppUpdateService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  getUpdate(): Promise<AppUpdateResponse> {
    return this.updates.getUpdate();
  }

  @Get('package')
  async downloadPackage(
    @Query() query: AppPackageQueryDto,
    @Res() reply: FastifyReply,
    @Headers('range') range?: string,
    @Headers('if-range') ifRange?: string,
    @Headers('if-none-match') ifNoneMatch?: string,
  ): Promise<void> {
    const { release, path, mtimeMs } = await this.updates.getPackage(query.sha256);
    const filename = `BookOrbitPP-${release.versionName}.apk`;
    reply.type('application/vnd.android.package-archive');
    reply.header('Content-Disposition', contentDispositionHeader('attachment', filename, filename));
    sendFileResponse(reply, { id: release.versionCode, path, size: release.size, mtimeMs }, { range, ifRange, ifNoneMatch });
  }
}
