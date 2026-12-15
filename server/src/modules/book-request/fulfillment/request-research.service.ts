import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleDestroy,
} from '@nestjs/common';
import {
  BOOK_REQUEST_MEDIA_KINDS,
  emptyReleaseProfiles,
  isBookRequestMediaKind,
  isResearchableBookRequestStatus,
  MIN_REQUEST_RESEARCH_SCORE,
  releaseProfileIsActive,
} from '@bookorbit/types';
import type {
  BookRequestBulkFailure,
  BookRequestBulkResult,
  BookRequestItem,
  BookRequestMediaKind,
  BookRequestStatus,
  RequestResearchOptions,
} from '@bookorbit/types';

import type { RequestUser } from '../../../common/types/request-user';
import { isUniqueViolation } from '../../../common/utils/db-error.utils';
import { sanitizeLogValue } from '../../../common/utils/log-sanitize.utils';
import { BookRequestRepository } from '../book-request.repository';
import { BookRequestService } from '../book-request.service';
import type { BulkRequestResearchDto, RequestResearchDto } from '../dto/request-research.dto';
import { RETIRED_MEDIUM_REFUSAL } from '../retired-media';
import { RequestAutomationSearchDelay } from './request-automation-search-delay.service';
import { RequestAutomationService } from './request-automation.service';
import { RequestAutomationSettingsService } from './request-automation-settings.service';
import { RequestFulfillmentService } from './request-fulfillment.service';

/**
 * How many requests may be claimed by this service at once, the one being searched included. Two
 * full selections; past that a person is queueing searches faster than a tracker can be asked.
 */
const MAX_OUTSTANDING_SEARCHES = 200;

const CLAIMED_BY_THIS_SERVICE: readonly BookRequestStatus[] = ['searching'];

/**
 * How often the claims still waiting for their turn are re-stamped. The watchdog returns any
 * request that has sat at `searching` for half an hour to `approved`, and a long selection can
 * keep its last entries waiting longer than that.
 */
const CLAIM_HEARTBEAT_MS = 5 * 60 * 1000;

const QUEUE_FULL_REFUSAL = 'Too many searches are already waiting. Try again once some of them have finished.';

interface QueuedSearch {
  requestId: number;
  /** Where the request was when the person asked, and so where it returns if nothing is grabbed. */
  handBackTo: 'approved' | 'failed';
  minScore: number;
  ignoreProfile: boolean;
  userId: number;
}

/**
 * Runs the automatic release search again because a person asked, for one request or a selection,
 * optionally with a lower score floor or without the release profile for that pass alone.
 *
 * The request is claimed as `searching` inside the HTTP request, so the page says what is happening
 * and a second click is refused. The pass itself is queued and run here one at a time, with the
 * same pause between passes the periodic sweep takes: a selection of fifty must not become fifty
 * simultaneous searches against one tracker.
 *
 * The queue lives in memory. A restart loses it, and the watchdog returns whatever it had claimed
 * to `approved`, the same way it does for any other search nothing is running any more.
 */
@Injectable()
export class RequestResearchService implements OnModuleDestroy {
  private readonly logger = new Logger(RequestResearchService.name);
  private readonly waiting: QueuedSearch[] = [];
  /** Every request this service holds a claim on: reserved, waiting, or being searched right now. */
  private readonly outstanding = new Set<number>();
  private draining = false;
  private heartbeat: NodeJS.Timeout | null = null;

  constructor(
    private readonly bookRequests: BookRequestService,
    private readonly requests: BookRequestRepository,
    private readonly automation: RequestAutomationService,
    private readonly settings: RequestAutomationSettingsService,
    private readonly fulfillment: RequestFulfillmentService,
    private readonly searchDelay: RequestAutomationSearchDelay,
  ) {}

  async getOptions(): Promise<RequestResearchOptions> {
    const settings = await this.settings.get();
    return {
      autoGrabMinScore: settings.autoGrabMinScore,
      lowestMinScore: MIN_REQUEST_RESEARCH_SCORE,
      profileActive: Object.fromEntries(BOOK_REQUEST_MEDIA_KINDS.map((kind) => [kind, releaseProfileIsActive(settings.profiles[kind])])) as Record<
        BookRequestMediaKind,
        boolean
      >,
    };
  }

  async search(id: number, dto: RequestResearchDto, user: RequestUser): Promise<BookRequestItem> {
    const { request } = await this.bookRequests.assertCanFulfil(id, user);
    const status = request.status as BookRequestStatus;

    if (status === 'searching' || this.outstanding.has(id)) throw new ConflictException('A search is already running for this request');
    if (!isResearchableBookRequestStatus(status)) throw new BadRequestException('Only an approved or failed request can be searched for again');
    // The pass leaves a retired medium untouched, which would strand the claim taken below.
    if (!isBookRequestMediaKind(request.mediaKind)) throw new BadRequestException(RETIRED_MEDIUM_REFUSAL);
    if (this.queueIsFull()) throw new HttpException(QUEUE_FULL_REFUSAL, HttpStatus.TOO_MANY_REQUESTS);

    // Reserved before the first await, so two calls for one request cannot both go on to claim it.
    this.outstanding.add(id);
    const handBackTo = status === 'failed' ? 'failed' : 'approved';
    let entry: QueuedSearch;
    try {
      const minScore = dto.minScore ?? (await this.settings.get()).autoGrabMinScore;
      if (!(await this.fulfillment.setRequestStatus(id, 'searching', null, null, [status]))) {
        throw new ConflictException('The request changed before the search could start');
      }
      entry = { requestId: id, handBackTo, minScore, ignoreProfile: dto.ignoreProfile === true, userId: user.id };
    } catch (error) {
      this.outstanding.delete(id);
      // A failed request holds no claim on its work, so the same book may have been requested
      // again since. Claiming it back then collides with that newer request.
      if (isUniqueViolation(error)) {
        throw new ConflictException(
          'Somebody has already requested this book again, and that request now holds the claim on it. Work from that one instead.',
        );
      }
      throw error;
    }

    this.waiting.push(entry);
    this.logger.log(
      `[book_request.research] [start] requestId=${id} userId=${user.id} from=${status} minScore=${entry.minScore} ignoreProfile=${entry.ignoreProfile} waiting=${this.waiting.length} - manual search queued`,
    );
    this.startDrain();

    return this.bookRequests.getOne(id, user);
  }

  /**
   * One at a time, like every other bulk action on requests, and never rolled back: a request
   * whose search is already queued stays queued when a later one in the selection is refused.
   */
  async searchMany(dto: BulkRequestResearchDto, user: RequestUser): Promise<BookRequestBulkResult> {
    // Refused as a whole, so a caller sending a large selection in slices stops at the first one
    // nothing could be queued from instead of posting every remaining slice.
    if (this.queueIsFull()) throw new HttpException(QUEUE_FULL_REFUSAL, HttpStatus.TOO_MANY_REQUESTS);

    const ids = [...new Set(dto.ids)];
    const startedAt = Date.now();
    this.logger.log(`[book_request.research_many] [start] userId=${user.id} count=${ids.length} - searching again for a selection of book requests`);

    // Read once for the whole selection rather than once per request.
    const pass: RequestResearchDto = {
      minScore: dto.minScore ?? (await this.settings.get()).autoGrabMinScore,
      ignoreProfile: dto.ignoreProfile,
    };
    const updated: BookRequestItem[] = [];
    const failed: BookRequestBulkFailure[] = [];

    for (const id of ids) {
      if (this.queueIsFull()) {
        failed.push({ id, title: '', reason: QUEUE_FULL_REFUSAL, errorCode: null, errorMeta: null });
        continue;
      }
      const itemStartedAt = Date.now();
      try {
        updated.push(await this.search(id, pass, user));
      } catch (error) {
        if (!(error instanceof HttpException)) {
          this.logger.error(
            `[book_request.research_many] [fail] userId=${user.id} requestId=${id} durationMs=${Date.now() - itemStartedAt} errorClass=${error instanceof Error ? error.constructor.name : typeof error} error="${sanitizeLogValue(error instanceof Error ? error.message : String(error))}" - a request in the selection failed unexpectedly`,
          );
        }
        const reason = error instanceof HttpException ? error.message : 'Could not start a search for that request';
        // Only a request the caller got past the access check for is named. The page fills in the
        // title of a row it selected itself.
        const hidden = error instanceof ForbiddenException || error instanceof NotFoundException;
        const joined = hidden ? undefined : await this.requests.findById(id).catch(() => undefined);
        failed.push({ id, title: joined?.request.title ?? '', reason, errorCode: null, errorMeta: null });
      }
    }

    this.logger.log(
      `[book_request.research_many] [end] userId=${user.id} updated=${updated.length} failed=${failed.length} durationMs=${Date.now() - startedAt} - selection queued`,
    );

    return { updated, failed };
  }

  private queueIsFull(): boolean {
    return this.outstanding.size >= MAX_OUTSTANDING_SEARCHES;
  }

  private startDrain(): void {
    if (this.draining) return;
    this.draining = true;
    const startedAt = Date.now();
    this.heartbeat = setInterval(() => void this.keepClaimsAlive(), CLAIM_HEARTBEAT_MS);
    this.heartbeat.unref();
    void this.drain().catch((error: unknown) => {
      this.logger.error(
        `[book_request.research] [fail] waiting=${this.waiting.length} durationMs=${Date.now() - startedAt} errorClass=${error instanceof Error ? error.constructor.name : typeof error} error="${sanitizeLogValue(error instanceof Error ? error.message : String(error))}" - the manual search queue stopped and resumes with the next search`,
      );
    });
  }

  private async drain(): Promise<void> {
    try {
      let first = true;
      while (this.waiting.length > 0) {
        if (!first) await this.searchDelay.wait();
        first = false;
        const entry = this.waiting.shift();
        if (entry) await this.runPass(entry);
      }
    } finally {
      this.draining = false;
      this.stopHeartbeat();
    }
  }

  private stopHeartbeat(): void {
    if (this.heartbeat) clearInterval(this.heartbeat);
    this.heartbeat = null;
  }

  /**
   * Straight through the repository rather than `setRequestStatus`: nothing about the request
   * changed, so there is nothing to broadcast. Writing the row is what moves `updatedAt`.
   */
  private async keepClaimsAlive(): Promise<void> {
    for (const entry of [...this.waiting]) {
      try {
        await this.requests.updateIf(entry.requestId, CLAIMED_BY_THIS_SERVICE, { status: 'searching' });
      } catch (error) {
        this.logger.warn(
          `[book_request.research] [fail] requestId=${entry.requestId} userId=${entry.userId} errorClass=${error instanceof Error ? error.constructor.name : typeof error} error="${sanitizeLogValue(error instanceof Error ? error.message : String(error))}" - could not keep a waiting search claimed`,
        );
      }
    }
  }

  /**
   * A stop that is announced gives the searches still waiting back to where they came from. Left
   * to the watchdog, every one of them returns to `approved` on the next start, the failed ones
   * included.
   */
  async onModuleDestroy(): Promise<void> {
    this.stopHeartbeat();
    for (const entry of this.waiting.splice(0)) {
      await this.releaseClaim(entry, 'the server stopped before this search ran', Date.now());
      this.outstanding.delete(entry.requestId);
    }
  }

  private async runPass(entry: QueuedSearch): Promise<void> {
    const startedAt = Date.now();
    try {
      // Read per pass: an operator who changes the settings mid-queue means the rest of it too.
      const stored = await this.settings.get();
      await this.automation.runManualPass(entry.requestId, entry.handBackTo, {
        ...stored,
        autoGrabMinScore: entry.minScore,
        ...(entry.ignoreProfile ? { profiles: emptyReleaseProfiles() } : {}),
      });
      this.logger.log(
        `[book_request.research] [end] requestId=${entry.requestId} userId=${entry.userId} durationMs=${Date.now() - startedAt} handBackTo=${entry.handBackTo} minScore=${entry.minScore} ignoreProfile=${entry.ignoreProfile} - manual search finished`,
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.error(
        `[book_request.research] [fail] requestId=${entry.requestId} userId=${entry.userId} durationMs=${Date.now() - startedAt} errorClass=${error instanceof Error ? error.constructor.name : typeof error} error="${sanitizeLogValue(message)}" - manual search failed`,
      );
      await this.releaseClaim(entry, message, startedAt);
    } finally {
      this.outstanding.delete(entry.requestId);
    }
  }

  /**
   * A pass that threw wrote no result of its own, so the request would sit at `searching` until
   * the watchdog found it half an hour later. Only from `searching`: a request somebody settled or
   * grabbed a release for in the meantime is theirs.
   */
  private async releaseClaim(entry: QueuedSearch, message: string, startedAt: number): Promise<void> {
    try {
      await this.fulfillment.setRequestStatus(
        entry.requestId,
        entry.handBackTo,
        `Could not search for a release: ${message}`,
        { code: 'SEARCH_FAILED', meta: { detail: message } },
        CLAIMED_BY_THIS_SERVICE,
      );
    } catch (error) {
      this.logger.error(
        `[book_request.research] [fail] requestId=${entry.requestId} userId=${entry.userId} durationMs=${Date.now() - startedAt} errorClass=${error instanceof Error ? error.constructor.name : typeof error} error="${sanitizeLogValue(error instanceof Error ? error.message : String(error))}" - could not hand the request back after a failed manual search`,
      );
    }
  }
}
