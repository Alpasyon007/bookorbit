import { BadRequestException, ConflictException, ForbiddenException, HttpException, NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { DEFAULT_BOOK_REQUEST_AUTOMATION_SETTINGS, emptyReleaseProfiles } from '@bookorbit/types';
import type { BookRequestAutomationSettings, ReleaseTier } from '@bookorbit/types';

import type { RequestUser } from '../../../common/types/request-user';
import type { BookRequestRow } from '../../../db/schema';
import { BookRequestRepository } from '../book-request.repository';
import { BookRequestService } from '../book-request.service';
import { RequestAutomationSearchDelay } from './request-automation-search-delay.service';
import { RequestAutomationService } from './request-automation.service';
import { RequestAutomationSettingsService } from './request-automation-settings.service';
import { RequestFulfillmentService } from './request-fulfillment.service';
import { RequestResearchService } from './request-research.service';

const user = { id: 42 } as RequestUser;
const FROM_SEARCHING = ['searching'];
const tier: ReleaseTier = { id: 'epub', name: 'EPUB', conditions: { formats: ['epub'] } };

function joined(overrides: Partial<BookRequestRow> = {}) {
  return { request: { id: 7, title: 'Dune', status: 'approved', mediaKind: 'ebook', ...overrides } as BookRequestRow };
}

function deferred() {
  let resolve!: () => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<void>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

/** The drain is fire and forget by design, so a test has to let it run. */
async function settle(): Promise<void> {
  await new Promise((resolve) => setImmediate(resolve));
}

function makeService(
  options: {
    settings?: Partial<BookRequestAutomationSettings>;
    /** Per-request overrides. A request not named here is an approved ebook. */
    rows?: Record<number, Partial<BookRequestRow>>;
  } = {},
) {
  const stored: BookRequestAutomationSettings = { ...DEFAULT_BOOK_REQUEST_AUTOMATION_SETTINGS, ...options.settings };
  const row = (id: number) => joined({ id, title: `Book ${id}`, ...options.rows?.[id] });

  const bookRequests = {
    assertCanFulfil: vi.fn((id: number) => Promise.resolve(row(id))),
    getOne: vi.fn((id: number) => Promise.resolve({ id, status: 'searching' })),
  };
  const requests = { findById: vi.fn((id: number) => Promise.resolve(row(id))), updateIf: vi.fn().mockResolvedValue(undefined) };
  const automation = { runManualPass: vi.fn().mockResolvedValue(undefined) };
  const settings = { get: vi.fn().mockResolvedValue(stored) };
  const fulfillment = { setRequestStatus: vi.fn().mockResolvedValue(true) };
  const searchDelay = { wait: vi.fn().mockResolvedValue(undefined) };

  const service = new RequestResearchService(
    bookRequests as never,
    requests as never,
    automation as never,
    settings as never,
    fulfillment as never,
    searchDelay as never,
  );

  return { service, stored, bookRequests, requests, automation, settings, fulfillment, searchDelay };
}

/** The settings one pass ran under, which is where every per-pass override ends up. */
function passSettings(automation: { runManualPass: ReturnType<typeof vi.fn> }, call = 0): BookRequestAutomationSettings {
  return (automation.runManualPass.mock.calls[call] as [number, string, BookRequestAutomationSettings])[2];
}

describe('RequestResearchService wiring', () => {
  /** Everything else here builds the service by hand, which would not notice a dependency the container cannot see. */
  it('is built by the container from the providers of its own module', async () => {
    const moduleRef = await Test.createTestingModule({
      providers: [
        RequestResearchService,
        { provide: BookRequestService, useValue: {} },
        { provide: BookRequestRepository, useValue: {} },
        { provide: RequestAutomationService, useValue: {} },
        { provide: RequestAutomationSettingsService, useValue: {} },
        { provide: RequestFulfillmentService, useValue: {} },
        { provide: RequestAutomationSearchDelay, useValue: {} },
      ],
    }).compile();

    expect(moduleRef.get(RequestResearchService)).toBeInstanceOf(RequestResearchService);
    await moduleRef.close();
  });
});

describe('RequestResearchService.getOptions', () => {
  it('reports the instance floor, the lowest floor a pass may ask for and which media have a profile', async () => {
    const { service } = makeService({ settings: { autoGrabMinScore: 85, profiles: { ebook: [tier], audiobook: [] } } });

    await expect(service.getOptions()).resolves.toEqual({
      autoGrabMinScore: 85,
      lowestMinScore: 50,
      profileActive: { ebook: true, audiobook: false },
    });
  });
});

describe('RequestResearchService.search', () => {
  it('claims the request as searching from the status it was read in, and returns it', async () => {
    const { service, fulfillment, bookRequests } = makeService();

    await expect(service.search(7, {}, user)).resolves.toEqual({ id: 7, status: 'searching' });

    expect(bookRequests.assertCanFulfil).toHaveBeenCalledWith(7, user);
    expect(fulfillment.setRequestStatus).toHaveBeenCalledWith(7, 'searching', null, null, ['approved']);
    expect(bookRequests.getOne).toHaveBeenCalledWith(7, user);
  });

  it('claims a failed request from failed', async () => {
    const { service, fulfillment } = makeService({ rows: { 7: { status: 'failed' } } });

    await service.search(7, {}, user);

    expect(fulfillment.setRequestStatus).toHaveBeenCalledWith(7, 'searching', null, null, ['failed']);
  });

  /** A search can take a tracker twenty seconds to answer, and nobody should hold a request open for it. */
  it('answers before the pass has finished', async () => {
    const { service, automation } = makeService();
    const pass = deferred();
    automation.runManualPass.mockReturnValue(pass.promise);

    await expect(service.search(7, {}, user)).resolves.toEqual({ id: 7, status: 'searching' });

    pass.resolve();
    await settle();
  });

  it('refuses a request a pass is already running for', async () => {
    const { service, fulfillment, automation } = makeService({ rows: { 7: { status: 'searching' } } });

    await expect(service.search(7, {}, user)).rejects.toThrow(new ConflictException('A search is already running for this request'));

    expect(fulfillment.setRequestStatus).not.toHaveBeenCalled();
    expect(automation.runManualPass).not.toHaveBeenCalled();
  });

  /**
   * The watchdog can return a long-queued request to `approved` before its pass is reached, so the
   * row's own status is not enough to tell that a search for it is still waiting here.
   */
  it('refuses a request whose search is still waiting here, whatever its row says', async () => {
    const { service, automation, fulfillment } = makeService();
    const pass = deferred();
    automation.runManualPass.mockReturnValue(pass.promise);

    await service.search(7, {}, user);
    await expect(service.search(7, {}, user)).rejects.toThrow(new ConflictException('A search is already running for this request'));

    expect(fulfillment.setRequestStatus).toHaveBeenCalledTimes(1);
    pass.resolve();
    await settle();
  });

  it('lets a request be searched again once its pass has finished', async () => {
    const { service, automation } = makeService();

    await service.search(7, {}, user);
    await settle();
    await service.search(7, {}, user);
    await settle();

    expect(automation.runManualPass).toHaveBeenCalledTimes(2);
  });

  it.each(['pending', 'grabbed', 'downloading', 'available', 'cancelled', 'rejected'] as const)('refuses a request that is %s', async (status) => {
    const { service, fulfillment } = makeService({ rows: { 7: { status } } });

    await expect(service.search(7, {}, user)).rejects.toThrow(
      new BadRequestException('Only an approved or failed request can be searched for again'),
    );

    expect(fulfillment.setRequestStatus).not.toHaveBeenCalled();
  });

  /** The pass leaves a retired medium untouched, so claiming one would strand it at searching. */
  it('refuses a request for the retired comic medium without claiming it', async () => {
    const { service, fulfillment } = makeService({ rows: { 7: { mediaKind: 'comic' as never } } });

    await expect(service.search(7, {}, user)).rejects.toBeInstanceOf(BadRequestException);

    expect(fulfillment.setRequestStatus).not.toHaveBeenCalled();
  });

  it.each([new ForbiddenException('You cannot fulfil this book request'), new NotFoundException('Book request not found')])(
    'leaves the request alone when fulfilling it is refused: %s',
    async (refusal) => {
      const { service, bookRequests, fulfillment, automation } = makeService();
      bookRequests.assertCanFulfil.mockRejectedValue(refusal);

      await expect(service.search(7, {}, user)).rejects.toBe(refusal);

      expect(fulfillment.setRequestStatus).not.toHaveBeenCalled();
      expect(automation.runManualPass).not.toHaveBeenCalled();
    },
  );

  it('says the request changed when the claim does not land, and queues nothing', async () => {
    const { service, fulfillment, automation } = makeService();
    fulfillment.setRequestStatus.mockResolvedValueOnce(false);

    await expect(service.search(7, {}, user)).rejects.toThrow(new ConflictException('The request changed before the search could start'));
    await settle();
    expect(automation.runManualPass).not.toHaveBeenCalled();

    // Not left reserved either: the next attempt is judged on the row as it is then.
    await expect(service.search(7, {}, user)).resolves.toBeDefined();
  });

  it('uses the instance floor when the person named none', async () => {
    const { service, automation } = makeService({ settings: { autoGrabMinScore: 85 } });

    await service.search(7, {}, user);
    await settle();

    expect(passSettings(automation).autoGrabMinScore).toBe(85);
  });

  it('uses the floor the person asked for, for that pass and nowhere else', async () => {
    const { service, automation, stored } = makeService({ settings: { autoGrabMinScore: 85 } });

    await service.search(7, { minScore: 55 }, user);
    await settle();

    expect(passSettings(automation).autoGrabMinScore).toBe(55);
    expect(stored.autoGrabMinScore).toBe(85);
  });

  it('empties the profiles for a pass that ignores them, and only for that pass', async () => {
    const profiles = { ebook: [tier], audiobook: [] };
    const { service, automation, stored } = makeService({ settings: { profiles } });

    await service.search(7, { ignoreProfile: true }, user);
    await service.search(8, {}, user);
    await service.search(9, { ignoreProfile: false }, user);
    await settle();

    expect(passSettings(automation, 0).profiles).toEqual(emptyReleaseProfiles());
    expect(passSettings(automation, 1).profiles).toEqual(profiles);
    expect(passSettings(automation, 2).profiles).toEqual(profiles);
    expect(stored.profiles).toEqual(profiles);
  });

  /** Whatever the stored switch says travels untouched: the pass itself decides a person asked. */
  it('changes nothing else about the stored settings', async () => {
    const { service, automation, stored } = makeService({ settings: { autoGrabEnabled: false, maxAutoGrabAttempts: 5 } });

    await service.search(7, { minScore: 60, ignoreProfile: true }, user);
    await settle();

    expect(passSettings(automation)).toEqual({ ...stored, autoGrabMinScore: 60, profiles: emptyReleaseProfiles() });
  });

  it('hands an approved request back to approved and a failed one back to failed', async () => {
    const { service, automation } = makeService({ rows: { 8: { status: 'failed' } } });

    await service.search(7, {}, user);
    await service.search(8, {}, user);
    await settle();

    expect(automation.runManualPass).toHaveBeenNthCalledWith(1, 7, 'approved', expect.any(Object));
    expect(automation.runManualPass).toHaveBeenNthCalledWith(2, 8, 'failed', expect.any(Object));
  });
});

describe('RequestResearchService queue', () => {
  /** A selection must not become simultaneous searches against one tracker. */
  it('runs one pass at a time in the order asked, pausing between passes but not before the first', async () => {
    const { service, automation, searchDelay } = makeService();
    const order: string[] = [];
    const passes = [deferred(), deferred(), deferred()];
    automation.runManualPass.mockImplementation((id: number) => {
      order.push(`pass:${id}`);
      return passes[order.filter((step) => step.startsWith('pass')).length - 1]!.promise;
    });
    searchDelay.wait.mockImplementation(() => {
      order.push('wait');
      return Promise.resolve();
    });

    await service.search(1, {}, user);
    await service.search(2, {}, user);
    await service.search(3, {}, user);
    await settle();
    expect(order).toEqual(['pass:1']);

    passes[0]!.resolve();
    await settle();
    expect(order).toEqual(['pass:1', 'wait', 'pass:2']);

    passes[1]!.resolve();
    await settle();
    passes[2]!.resolve();
    await settle();
    expect(order).toEqual(['pass:1', 'wait', 'pass:2', 'wait', 'pass:3']);
  });

  it('does not pause before a search queued after the queue ran dry', async () => {
    const { service, automation, searchDelay } = makeService();

    await service.search(1, {}, user);
    await settle();
    await service.search(2, {}, user);
    await settle();

    expect(automation.runManualPass).toHaveBeenCalledTimes(2);
    expect(searchDelay.wait).not.toHaveBeenCalled();
  });

  it('reads the settings again for each pass', async () => {
    const { service, automation, settings, stored } = makeService();
    const first = deferred();
    automation.runManualPass.mockReturnValueOnce(first.promise);

    await service.search(1, { minScore: 60 }, user);
    await service.search(2, { minScore: 60 }, user);
    await settle();
    settings.get.mockResolvedValue({ ...stored, maxAutoGrabAttempts: 9 });
    first.resolve();
    await settle();

    expect(passSettings(automation, 0).maxAutoGrabAttempts).toBe(stored.maxAutoGrabAttempts);
    expect(passSettings(automation, 1).maxAutoGrabAttempts).toBe(9);
  });

  /** A pass that threw wrote no result of its own, so nothing else would take the row off searching. */
  it('hands the request back when its pass throws, and still runs the next one', async () => {
    const { service, automation, fulfillment } = makeService({ rows: { 1: { status: 'failed' } } });
    automation.runManualPass.mockRejectedValueOnce(new Error('the database went away'));

    await service.search(1, {}, user);
    await service.search(2, {}, user);
    await settle();

    expect(fulfillment.setRequestStatus).toHaveBeenCalledWith(
      1,
      'failed',
      'Could not search for a release: the database went away',
      { code: 'SEARCH_FAILED', meta: { detail: 'the database went away' } },
      FROM_SEARCHING,
    );
    expect(automation.runManualPass).toHaveBeenCalledTimes(2);
    expect(automation.runManualPass).toHaveBeenLastCalledWith(2, 'approved', expect.any(Object));
  });

  it('hands an approved request back to approved when its pass throws', async () => {
    const { service, automation, fulfillment } = makeService();
    automation.runManualPass.mockRejectedValueOnce(new Error('boom'));

    await service.search(1, {}, user);
    await settle();

    expect(fulfillment.setRequestStatus).toHaveBeenLastCalledWith(1, 'approved', expect.any(String), expect.any(Object), FROM_SEARCHING);
  });

  it('keeps going when the request cannot be handed back either, and frees it for another try', async () => {
    const { service, automation, fulfillment } = makeService();
    automation.runManualPass.mockRejectedValueOnce(new Error('the database went away'));
    fulfillment.setRequestStatus.mockImplementation((_id: number, status: string) =>
      status === 'searching' ? Promise.resolve(true) : Promise.reject(new Error('still away')),
    );

    await service.search(1, {}, user);
    await service.search(2, {}, user);
    await settle();

    expect(automation.runManualPass).toHaveBeenCalledTimes(2);
    await expect(service.search(1, {}, user)).resolves.toBeDefined();
    await settle();
  });

  /** `failed` holds no claim on the work, so the same book may have been requested again since. */
  it('answers 409 when claiming a failed request collides with a newer request for the same book', async () => {
    const { service, fulfillment, automation } = makeService({ rows: { 7: { status: 'failed' } } });
    fulfillment.setRequestStatus.mockRejectedValueOnce(Object.assign(new Error('duplicate key value'), { code: '23505' }));

    const refusal = await service.search(7, {}, user).catch((error: unknown) => error);

    expect(refusal).toBeInstanceOf(ConflictException);
    expect((refusal as ConflictException).message).toMatch(/already requested this book again/);
    expect(automation.runManualPass).not.toHaveBeenCalled();
    await expect(service.search(7, {}, user)).resolves.toBeDefined();
    await settle();
  });

  describe('while searches wait', () => {
    beforeEach(() => {
      vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    /** The watchdog returns a request left at searching for half an hour to approved. */
    it('keeps the claims still waiting for their turn fresh, and stops once the queue is empty', async () => {
      const { service, automation, requests } = makeService();
      const first = deferred();
      automation.runManualPass.mockReturnValueOnce(first.promise);

      await service.search(1, {}, user);
      await service.search(2, {}, user);
      await service.search(3, {}, user);
      await settle();
      await vi.advanceTimersByTimeAsync(5 * 60 * 1000);

      expect(requests.updateIf.mock.calls).toEqual([
        [2, FROM_SEARCHING, { status: 'searching' }],
        [3, FROM_SEARCHING, { status: 'searching' }],
      ]);

      first.resolve();
      await settle();
      await settle();
      requests.updateIf.mockClear();
      await vi.advanceTimersByTimeAsync(15 * 60 * 1000);

      expect(requests.updateIf).not.toHaveBeenCalled();
    });

    it('carries on when one claim cannot be refreshed', async () => {
      const { service, automation, requests } = makeService();
      automation.runManualPass.mockReturnValueOnce(deferred().promise);
      requests.updateIf.mockRejectedValueOnce(new Error('connection terminated'));

      await service.search(1, {}, user);
      await service.search(2, {}, user);
      await service.search(3, {}, user);
      await settle();
      await vi.advanceTimersByTimeAsync(5 * 60 * 1000);

      expect(requests.updateIf).toHaveBeenCalledTimes(2);
    });
  });

  it('hands the searches still waiting back to where they came from when the server stops', async () => {
    const { service, automation, fulfillment } = makeService({ rows: { 2: { status: 'failed' } } });
    automation.runManualPass.mockReturnValueOnce(deferred().promise);

    await service.search(1, {}, user);
    await service.search(2, {}, user);
    await service.search(3, {}, user);
    await settle();
    fulfillment.setRequestStatus.mockClear();
    await service.onModuleDestroy();

    expect(fulfillment.setRequestStatus.mock.calls.map(([id, status, , , from]) => [id, status, from])).toEqual([
      [2, 'failed', FROM_SEARCHING],
      [3, 'approved', FROM_SEARCHING],
    ]);
    expect(automation.runManualPass).toHaveBeenCalledTimes(1);
  });

  it('refuses with 429 once two hundred searches are outstanding, without claiming the request', async () => {
    const { service, automation, fulfillment } = makeService();
    const first = deferred();
    automation.runManualPass.mockReturnValueOnce(first.promise);

    for (let id = 1; id <= 200; id++) await service.search(id, {}, user);
    const refusal = await service.search(201, {}, user).catch((error: unknown) => error);

    expect(refusal).toBeInstanceOf(HttpException);
    expect((refusal as HttpException).getStatus()).toBe(429);
    expect(fulfillment.setRequestStatus).toHaveBeenCalledTimes(200);

    first.resolve();
    await settle();
    await expect(service.search(201, {}, user)).resolves.toBeDefined();
  });
});

describe('RequestResearchService.searchMany', () => {
  it('searches each request once, reports the ones refused and keeps going past them', async () => {
    const { service, bookRequests } = makeService({ rows: { 2: { status: 'pending' }, 3: { status: 'searching' } } });

    const result = await service.searchMany({ ids: [1, 2, 2, 3, 4, 1] }, user);

    expect(bookRequests.assertCanFulfil.mock.calls.map(([id]) => id)).toEqual([1, 2, 3, 4]);
    expect(result).toEqual({
      updated: [
        { id: 1, status: 'searching' },
        { id: 4, status: 'searching' },
      ],
      failed: [
        { id: 2, title: 'Book 2', reason: 'Only an approved or failed request can be searched for again', errorCode: null, errorMeta: null },
        { id: 3, title: 'Book 3', reason: 'A search is already running for this request', errorCode: null, errorMeta: null },
      ],
    });
    await settle();
  });

  /** The route only asks for request access, so a title here would be readable by anybody who has it. */
  it.each([new ForbiddenException('You cannot fulfil this book request'), new NotFoundException('Book request not found')])(
    'reports a request the caller may not act on by its reason and never by its title: %s',
    async (refusal) => {
      const { service, bookRequests, requests } = makeService();
      bookRequests.assertCanFulfil.mockRejectedValueOnce(refusal);

      const result = await service.searchMany({ ids: [1, 2] }, user);

      expect(result.failed).toEqual([{ id: 1, title: '', reason: refusal.message, errorCode: null, errorMeta: null }]);
      expect(requests.findById).not.toHaveBeenCalled();
      expect(result.updated).toEqual([{ id: 2, status: 'searching' }]);
      await settle();
    },
  );

  /** Anything that is not a stated refusal is a defect, and its message is not one to show a person. */
  it('reports an unexpected failure with a fallback reason, even when the row cannot be read either', async () => {
    const { service, bookRequests, requests } = makeService();
    bookRequests.assertCanFulfil.mockRejectedValueOnce(new Error('connection terminated'));
    requests.findById.mockRejectedValueOnce(new Error('connection terminated'));

    const result = await service.searchMany({ ids: [1, 2] }, user);

    expect(result.failed).toEqual([{ id: 1, title: '', reason: 'Could not start a search for that request', errorCode: null, errorMeta: null }]);
    expect(result.updated).toHaveLength(1);
    await settle();
  });

  it('refuses the whole selection with 429 when nothing more can be queued', async () => {
    const { service, automation, bookRequests } = makeService();
    automation.runManualPass.mockReturnValueOnce(deferred().promise);
    for (let id = 1; id <= 200; id++) await service.search(id, {}, user);
    bookRequests.assertCanFulfil.mockClear();

    const refusal = await service.searchMany({ ids: [201, 202] }, user).catch((error: unknown) => error);

    expect(refusal).toBeInstanceOf(HttpException);
    expect((refusal as HttpException).getStatus()).toBe(429);
    expect(bookRequests.assertCanFulfil).not.toHaveBeenCalled();
  });

  it('stops reading requests once the queue fills part way through a selection', async () => {
    const { service, automation, bookRequests, requests } = makeService();
    automation.runManualPass.mockReturnValueOnce(deferred().promise);
    for (let id = 1; id <= 199; id++) await service.search(id, {}, user);
    bookRequests.assertCanFulfil.mockClear();

    const result = await service.searchMany({ ids: [200, 201, 202] }, user);

    expect(result.updated).toEqual([{ id: 200, status: 'searching' }]);
    expect(result.failed.map((failure) => [failure.id, failure.title])).toEqual([
      [201, ''],
      [202, ''],
    ]);
    expect(result.failed[0]!.reason).toMatch(/Too many searches/);
    expect(bookRequests.assertCanFulfil).toHaveBeenCalledTimes(1);
    expect(requests.findById).not.toHaveBeenCalled();
  });

  it('applies the same floor and profile choice to every request in the selection', async () => {
    const { service, automation } = makeService({ settings: { profiles: { ebook: [tier], audiobook: [] } } });

    await service.searchMany({ ids: [1, 2], minScore: 60, ignoreProfile: true }, user);
    await settle();

    expect(automation.runManualPass).toHaveBeenCalledTimes(2);
    for (const call of [0, 1]) {
      expect(passSettings(automation, call).autoGrabMinScore).toBe(60);
      expect(passSettings(automation, call).profiles).toEqual(emptyReleaseProfiles());
    }
  });

  it('reads the instance floor once for the whole selection', async () => {
    const { service, automation, settings } = makeService({ settings: { autoGrabMinScore: 85 } });
    const first = deferred();
    automation.runManualPass.mockReturnValueOnce(first.promise);

    await service.searchMany({ ids: [1, 2, 3] }, user);

    // Once for the selection and once by the single pass that has started so far.
    expect(settings.get).toHaveBeenCalledTimes(2);
    first.resolve();
    await settle();
    expect(automation.runManualPass).toHaveBeenCalledTimes(3);
    expect(passSettings(automation, 2).autoGrabMinScore).toBe(85);
  });
});
