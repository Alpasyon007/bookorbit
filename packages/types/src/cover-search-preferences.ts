import { isMetadataProviderKeySyntax } from "./metadata-fetch";

export type CoverSearchDefaultProvider = string;

export const DEFAULT_COVER_SEARCH_PROVIDER: CoverSearchDefaultProvider = "duckduckgo";

export interface CoverSearchPreferences {
  defaultProvider: CoverSearchDefaultProvider;
}

export const COVER_SEARCH_FAILED_SOURCES_HEADER = "X-Cover-Search-Failed-Sources";
export const COVER_SEARCH_METADATA_PREFIX = "metadata:";

export interface CoverSearchSource {
  key: string;
  label: string;
  media: ("ebook" | "audio")[];
}

export const BUILT_IN_COVER_SEARCH_SOURCES: readonly CoverSearchSource[] = [
  { key: "duckduckgo", label: "DuckDuckGo", media: ["ebook", "audio"] },
  { key: "itunes", label: "iTunes", media: ["ebook", "audio"] },
  { key: "audiobookcovers", label: "AudiobookCovers", media: ["audio"] },
];

/** Offered only while the server has it switched on, so it is not one of the sources above that always work. */
export const GOOGLE_BOOKS_COVER_SEARCH_SOURCE: CoverSearchSource = { key: "google", label: "Google Books", media: ["ebook"] };
export const GOOGLE_BOOKS_METADATA_COVER_KEY = `${COVER_SEARCH_METADATA_PREFIX}${GOOGLE_BOOKS_COVER_SEARCH_SOURCE.key}`;

const GOOGLE_BOOKS_COVER_KEYS: readonly string[] = [GOOGLE_BOOKS_COVER_SEARCH_SOURCE.key, GOOGLE_BOOKS_METADATA_COVER_KEY];

export function isCoverSearchSourceKey(value: unknown): value is string {
  if (typeof value !== "string") return false;
  if (value === "all" || value === GOOGLE_BOOKS_COVER_SEARCH_SOURCE.key || BUILT_IN_COVER_SEARCH_SOURCES.some(({ key }) => key === value)) return true;
  return value.startsWith(COVER_SEARCH_METADATA_PREFIX) && isMetadataProviderKeySyntax(value.slice(COVER_SEARCH_METADATA_PREFIX.length));
}

/**
 * The listed source a saved key stands for, or the default when it is not on offer. The server lists Google Books
 * under one of two keys depending on its settings, so a key saved under either one finds the other.
 */
export function resolveCoverSearchSource(key: string, sources: readonly CoverSearchSource[]): string {
  if (key === "all") return key;
  const candidates = GOOGLE_BOOKS_COVER_KEYS.includes(key) ? [key, ...GOOGLE_BOOKS_COVER_KEYS] : [key];
  return candidates.find((candidate) => sources.some((source) => source.key === candidate)) ?? DEFAULT_COVER_SEARCH_PROVIDER;
}
