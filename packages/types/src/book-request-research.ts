import type { BookRequestMediaKind, BookRequestStatus } from "./book-request";
import { MIN_AUTO_GRAB_SCORE_FLOOR } from "./book-request-automation";

/**
 * Searching again on demand: a person asks for the automatic release search to run once more for
 * a request, optionally with a lower score floor or without the release profile, for that one pass.
 *
 * `searching` is left out on purpose: a pass is already running for that request.
 */
export const RESEARCHABLE_BOOK_REQUEST_STATUSES: readonly BookRequestStatus[] = ["approved", "failed"];

export function isResearchableBookRequestStatus(status: BookRequestStatus): boolean {
  return RESEARCHABLE_BOOK_REQUEST_STATUSES.includes(status);
}

/** Below the instance's own lower bound a person picks the release by hand instead. */
export const MIN_REQUEST_RESEARCH_SCORE = MIN_AUTO_GRAB_SCORE_FLOOR;
export const MAX_REQUEST_RESEARCH_SCORE = 100;

/** What the search-again form needs before it is submitted. */
export interface RequestResearchOptions {
  /** The instance floor, which a pass uses when it names none of its own. */
  autoGrabMinScore: number;
  lowestMinScore: number;
  /** Whether a medium has a release profile at all, so ignoring it is only offered where it does something. */
  profileActive: Record<BookRequestMediaKind, boolean>;
}

export interface RequestResearchPayload {
  /** Omitted means the instance floor. */
  minScore?: number;
  /** Lets a release outside every tier be grabbed, for this pass only. */
  ignoreProfile?: boolean;
}

export interface BulkRequestResearchPayload extends RequestResearchPayload {
  ids: number[];
}
