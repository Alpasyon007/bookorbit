import { BadRequestException } from '@nestjs/common';
import { DEFAULT_BOOK_REQUEST_AUTOMATION_SETTINGS, emptyReleaseProfiles } from '@bookorbit/types';
import type { BookRequestAutomationSettings, ReleaseCandidateItem, ReleaseTier } from '@bookorbit/types';

import type { BookRequestRow } from '../../../db/schema';
import { RequestAutomationService } from './request-automation.service';

/**
 * The pass a person asks for by hand. Kept apart from the main automation tests because every case
 * here starts where the caller leaves the request: already claimed as `searching`, and run under
 * settings that person chose for this one pass.
 */

function release(overrides: Partial<ReleaseCandidateItem> = {}): ReleaseCandidateItem {
  return {
    indexerId: 9,
    indexerName: 'tracker',
    guid: 'release-1',
    title: 'Dune [epub]',
    infoUrl: null,
    sizeBytes: 2_000_000,
    seeders: 40,
    leechers: 1,
    format: 'epub',
    formats: ['epub'],
    language: 'en',
    narrators: [],
    series: [],
    abridged: null,
    dramatized: false,
    grabs: null,
    hasCover: false,
    fileCount: 1,
    freeleech: false,
    vipOnly: false,
    alreadyGrabbed: false,
    publishedAt: null,
    audio: null,
    score: 92,
    tier: null,
    tierName: null,
    profileMismatch: null,
    reasons: [],
    ...overrides,
  };
}

function joined(overrides: Partial<BookRequestRow> = {}) {
  return {
    request: {
      id: 7,
      title: 'Dune',
      status: 'searching',
      targetLibraryId: 2,
      mediaKind: 'ebook',
      authors: ['Frank Herbert'],
      narrator: null,
      ...overrides,
    } as BookRequestRow,
    requesterUsername: 'bob',
    requesterName: 'Bob',
    decidedByUsername: null,
    decidedByName: null,
    targetLibraryName: 'Books',
  };
}

function settingsWith(overrides: Partial<BookRequestAutomationSettings> = {}): BookRequestAutomationSettings {
  return { ...DEFAULT_BOOK_REQUEST_AUTOMATION_SETTINGS, ...overrides };
}

function makeService(options: { request?: Partial<BookRequestRow>; releases?: ReleaseCandidateItem[]; attempts?: number } = {}) {
  // What the instance has stored. A manual pass is handed its settings, so reading these would be a bug.
  const settings = { get: vi.fn().mockResolvedValue(settingsWith({ autoGrabEnabled: true })) };
  const requests = { findById: vi.fn().mockResolvedValue(joined(options.request)), findDueForResearch: vi.fn().mockResolvedValue([]) };
  const downloads = {
    findById: vi.fn().mockResolvedValue(undefined),
    countAutomatedForRequest: vi.fn().mockResolvedValue(options.attempts ?? 0),
    findTriedReleaseKeys: vi.fn().mockResolvedValue(new Set<string>()),
  };
  const releases = {
    search: vi.fn().mockResolvedValue({
      releases: options.releases ?? [release()],
      indexers: [],
      enabledIndexerCount: 1,
      configuredIndexerCount: 1,
      uncoveredIndexerCount: 0,
      searchedAt: '',
      cached: false,
    }),
  };
  const fulfillment = { grab: vi.fn().mockResolvedValue(undefined), setRequestStatus: vi.fn().mockResolvedValue(true) };
  const events = { on: vi.fn() };
  const notifier = { notifyApprovers: vi.fn().mockResolvedValue(undefined) };
  const searchDelay = { wait: vi.fn().mockResolvedValue(undefined) };

  const service = new RequestAutomationService(
    settings as never,
    requests as never,
    downloads as never,
    releases as never,
    fulfillment as never,
    events as never,
    notifier as never,
    searchDelay as never,
  );

  return { service, settings, requests, downloads, releases, fulfillment, notifier };
}

const FROM_SEARCHING = ['searching'];

describe('RequestAutomationService.runManualPass', () => {
  /** The switch is about grabbing with nobody watching, and here somebody asked. */
  it('searches and grabs even though unattended grabbing is off', async () => {
    const { service, releases, fulfillment, settings } = makeService();

    await service.runManualPass(7, 'approved', settingsWith({ autoGrabEnabled: false }));

    expect(releases.search).toHaveBeenCalledTimes(1);
    expect(fulfillment.setRequestStatus).toHaveBeenCalledWith(7, 'searching', null, null, FROM_SEARCHING);
    expect(fulfillment.grab).toHaveBeenCalledWith(7, { indexerId: 9, releaseGuid: 'release-1' }, null);
    expect(settings.get).not.toHaveBeenCalled();
  });

  /** The lifetime budget is what stops automation looping on its own. A person asking is not a loop. */
  it('is not stopped by a lifetime budget that is already spent', async () => {
    const { service, fulfillment, downloads } = makeService({ attempts: 3 });

    await service.runManualPass(7, 'failed', settingsWith({ maxAutoGrabAttempts: 3 }));

    expect(downloads.countAutomatedForRequest).not.toHaveBeenCalled();
    expect(fulfillment.grab).toHaveBeenCalledTimes(1);
  });

  it('gets the full attempt budget for itself, and no more than that', async () => {
    const { service, fulfillment } = makeService({
      attempts: 5,
      releases: [
        release({ indexerId: 9, guid: 'one', score: 92 }),
        release({ indexerId: 5, indexerName: 'two', guid: 'two', score: 88 }),
        release({ indexerId: 3, indexerName: 'three', guid: 'three', score: 84 }),
      ],
    });
    fulfillment.grab.mockRejectedValue(new BadRequestException({ message: 'refused', errorCode: 'GRAB_SOURCE_REFUSED', statusCode: 400 }));

    await service.runManualPass(7, 'approved', settingsWith({ maxAutoGrabAttempts: 2 }));

    expect(fulfillment.grab).toHaveBeenCalledTimes(2);
  });

  it('grabs a release that clears the floor it was handed rather than the stored one', async () => {
    const { service, fulfillment } = makeService({ releases: [release({ score: 61 })] });

    await service.runManualPass(7, 'approved', settingsWith({ autoGrabMinScore: 55 }));

    expect(fulfillment.grab).toHaveBeenCalledWith(7, { indexerId: 9, releaseGuid: 'release-1' }, null);
  });

  it('names the floor it was handed when nothing clears it', async () => {
    const { service, fulfillment } = makeService({ releases: [release({ score: 52 })] });

    await service.runManualPass(7, 'approved', settingsWith({ autoGrabMinScore: 55 }));

    expect(fulfillment.grab).not.toHaveBeenCalled();
    expect(fulfillment.setRequestStatus).toHaveBeenLastCalledWith(
      7,
      'approved',
      expect.stringContaining('55'),
      { code: 'BELOW_SCORE_FLOOR', meta: { floor: 55 } },
      FROM_SEARCHING,
    );
  });

  /** A request that had failed and still finds nothing has still failed. */
  it('returns a request that had failed to failed when it finds nothing', async () => {
    const { service, fulfillment } = makeService({ releases: [] });

    await service.runManualPass(7, 'failed', settingsWith());

    expect(fulfillment.setRequestStatus).toHaveBeenLastCalledWith(7, 'failed', expect.any(String), expect.any(Object), FROM_SEARCHING);
  });

  it('returns a request that was approved to approved when it finds nothing', async () => {
    const { service, fulfillment } = makeService({ releases: [] });

    await service.runManualPass(7, 'approved', settingsWith());

    expect(fulfillment.setRequestStatus).toHaveBeenLastCalledWith(7, 'approved', expect.any(String), expect.any(Object), FROM_SEARCHING);
  });

  /** The person who asked is looking at the request, so there is nobody else to tell. */
  it('announces nothing to the approvers', async () => {
    const { service, notifier } = makeService({ releases: [] });

    await service.runManualPass(7, 'approved', settingsWith());

    expect(notifier.notifyApprovers).not.toHaveBeenCalled();
  });

  /**
   * `approved` and `failed` included: a request an approver grabbed for by hand while its search
   * waited, and whose download then failed or was cancelled, is theirs and not this pass's.
   */
  it.each(['cancelled', 'rejected', 'grabbed', 'downloading', 'available', 'approved', 'failed'] as const)(
    'leaves alone a request that became %s while its search was waiting',
    async (status) => {
      const { service, releases, fulfillment } = makeService({ request: { status } });

      await service.runManualPass(7, 'approved', settingsWith());

      expect(releases.search).not.toHaveBeenCalled();
      expect(fulfillment.setRequestStatus).not.toHaveBeenCalled();
      expect(fulfillment.grab).not.toHaveBeenCalled();
    },
  );

  /** The queue parks a request at searching for minutes, long enough for the hourly sweep to reach it. */
  it.each(['approval', 'auto_approval', 'periodic'] as const)('keeps a %s pass off a request the manual queue has claimed', async (trigger) => {
    const { service, releases, fulfillment } = makeService();

    service.considerRequest(7, trigger);
    await new Promise((resolve) => setImmediate(resolve));

    expect(releases.search).not.toHaveBeenCalled();
    expect(fulfillment.setRequestStatus).not.toHaveBeenCalled();
    expect(fulfillment.grab).not.toHaveBeenCalled();
  });

  /** The compare-and-set is the last word: a request settled after the read is not searched for. */
  it('searches nothing when the request moved on between the read and the claim', async () => {
    const { service, releases, fulfillment } = makeService();
    fulfillment.setRequestStatus.mockResolvedValue(false);

    await service.runManualPass(7, 'approved', settingsWith());

    expect(releases.search).not.toHaveBeenCalled();
    expect(fulfillment.grab).not.toHaveBeenCalled();
  });

  /** Asking by hand does not conjure a library to file the book into. */
  it.each([
    ['approved', 'approved'],
    ['failed', 'failed'],
  ] as const)('still hands back a request with no destination, to %s', async (handBackTo, expected) => {
    const { service, releases, fulfillment } = makeService({ request: { targetLibraryId: null } });

    await service.runManualPass(7, handBackTo, settingsWith());

    expect(releases.search).not.toHaveBeenCalled();
    expect(fulfillment.setRequestStatus).toHaveBeenCalledWith(
      7,
      expected,
      expect.stringContaining('destination library'),
      { code: 'NO_DESTINATION', meta: undefined },
      FROM_SEARCHING,
    );
  });

  describe('a release outside every tier', () => {
    const tier: ReleaseTier = { id: 'epub', name: 'EPUB', conditions: { formats: ['epub'] } };
    const untiered = [release({ tier: null })];

    it('is refused while the profile applies', async () => {
      const { service, fulfillment } = makeService({ releases: untiered });

      await service.runManualPass(7, 'approved', settingsWith({ profiles: { ebook: [tier], audiobook: [] } }));

      expect(fulfillment.grab).not.toHaveBeenCalled();
      expect(fulfillment.setRequestStatus).toHaveBeenLastCalledWith(
        7,
        'approved',
        expect.any(String),
        { code: 'PROFILE_EXCLUDED_ALL', meta: undefined },
        FROM_SEARCHING,
      );
    });

    it('is grabbed when the pass was handed no profile', async () => {
      const { service, fulfillment } = makeService({ releases: untiered });

      await service.runManualPass(7, 'approved', settingsWith({ profiles: emptyReleaseProfiles() }));

      expect(fulfillment.grab).toHaveBeenCalledTimes(1);
    });
  });

  /** Asking again does not change whose recording was asked for, and the claim is never left behind. */
  describe('an audiobook and who reads it', () => {
    const recordings = [
      release({ guid: 'brick', title: 'Dune [m4b]', narrators: ['Scott Brick'], score: 95 }),
      release({ guid: 'vance', title: 'Dune [m4b]', narrators: ['Simon Vance'], score: 85 }),
    ];

    it('grabs the recording that names the narrator over a better scored one', async () => {
      const { service, fulfillment } = makeService({ request: { mediaKind: 'audiobook', narrator: 'Simon Vance' }, releases: recordings });

      await service.runManualPass(7, 'approved', settingsWith());

      expect(fulfillment.grab).toHaveBeenCalledExactlyOnceWith(7, { indexerId: 9, releaseGuid: 'vance' }, null);
    });

    it.each(['approved', 'failed'] as const)('hands it back to %s when no release names the narrator', async (handBackTo) => {
      const { service, fulfillment } = makeService({ request: { mediaKind: 'audiobook', narrator: 'Ray Porter' }, releases: recordings });

      await service.runManualPass(7, handBackTo, settingsWith());

      expect(fulfillment.grab).not.toHaveBeenCalled();
      expect(fulfillment.setRequestStatus).toHaveBeenLastCalledWith(
        7,
        handBackTo,
        expect.stringContaining('Ray Porter'),
        { code: 'NARRATOR_NOT_FOUND', meta: { narrator: 'Ray Porter' } },
        FROM_SEARCHING,
      );
    });

    it.each(['approved', 'failed'] as const)('hands it back to %s when the instance holds several recordings for a person', async (handBackTo) => {
      const { service, fulfillment } = makeService({ request: { mediaKind: 'audiobook' }, releases: recordings });

      await service.runManualPass(7, handBackTo, settingsWith({ holdForNarrator: true }));

      expect(fulfillment.grab).not.toHaveBeenCalled();
      expect(fulfillment.setRequestStatus).toHaveBeenLastCalledWith(
        7,
        handBackTo,
        expect.any(String),
        { code: 'NARRATOR_UNDECIDED', meta: { count: 2 } },
        FROM_SEARCHING,
      );
    });
  });

  /** The caller queues passes and has to know one failed, so nothing is swallowed here. */
  it('lets an unexpected failure reach the caller', async () => {
    const { service, requests } = makeService();
    requests.findById.mockRejectedValue(new Error('the database went away'));

    await expect(service.runManualPass(7, 'approved', settingsWith())).rejects.toThrow('the database went away');
  });
});
