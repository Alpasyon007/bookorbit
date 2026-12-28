import { BadRequestException, Inject, Injectable, Logger } from '@nestjs/common';
import {
  BUILT_IN_COVER_SEARCH_SOURCES,
  COVER_SEARCH_METADATA_PREFIX,
  GOOGLE_BOOKS_COVER_SEARCH_SOURCE,
  GOOGLE_BOOKS_METADATA_COVER_KEY,
  MIN_COVER_SHORT_SIDE_PX,
  coverShapeFromSize,
  isBuiltInMetadataProviderKey,
  type CoverSearchSource,
  type MetadataCandidate,
} from '@bookorbit/types';

import { MetadataCoverSearchService, type MetadataCoverSource } from '../metadata-fetch/metadata-cover-search.service';
import { COVER_PROVIDERS } from './constants';
import {
  COVER_PROVIDER_ALL_KEY,
  CoverProvider,
  CoverProviderKey,
  type CoverSearchOperation,
  DEFAULT_COVER_PROVIDER_KEY,
  GOOGLE_BOOKS_PROVIDER_KEY,
} from './providers/cover-provider';
import { parseCoverSearchUrl } from './providers/remote-cover-url';
import { CustomPatchSettingsService } from '../custom-patches/custom-patch-settings.service';

const COVER_SOURCES = [...BUILT_IN_COVER_SEARCH_SOURCES, GOOGLE_BOOKS_COVER_SEARCH_SOURCE];
const UNAVAILABLE_PROVIDER_MESSAGE = 'Cover provider is unavailable for this medium';

@Injectable()
export class CoverProviderRegistry {
  private readonly logger = new Logger(CoverProviderRegistry.name);
  constructor(
    @Inject(COVER_PROVIDERS)
    private readonly providers: CoverProvider[],
    private readonly metadataCoverSearch: MetadataCoverSearchService,
    private readonly patchSettings: CustomPatchSettingsService,
  ) {}

  async listAvailable(): Promise<CoverProviderKey[]> {
    const available = await Promise.all(this.providers.map((provider) => provider.isAvailable?.() ?? Promise.resolve(true)));
    return this.providers.filter((_, index) => available[index]).map((provider) => provider.key);
  }

  async list(userId: number): Promise<CoverSearchSource[]> {
    const { builtIn, metadata } = await this.availableSources(userId);
    return [...builtIn, ...metadata.map(({ key, label, media }) => ({ key, label, media }))];
  }

  async select(userId: number, provider?: string, isAudiobook?: boolean): Promise<CoverSearchOperation[]> {
    const selected = provider?.trim() || DEFAULT_COVER_PROVIDER_KEY;
    const builtin = await this.selectBuiltIn(selected);
    if (builtin) return [builtin];
    const all = selected === COVER_PROVIDER_ALL_KEY;
    if (!all && !selected.startsWith(COVER_SEARCH_METADATA_PREFIX)) throw new BadRequestException('Unknown cover provider');
    const medium = isAudiobook ? 'audio' : 'ebook';
    if (!all) {
      const external = !isBuiltInMetadataProviderKey(selected.slice(COVER_SEARCH_METADATA_PREFIX.length));
      const candidates = external ? await this.metadataCoverSearch.sources() : await this.availableMetadata(userId);
      const source = candidates.find(({ key, media }) => key === selected && media.includes(medium));
      if (!source) throw new BadRequestException(UNAVAILABLE_PROVIDER_MESSAGE);
      return [this.metadataOperation(source)];
    }
    const { builtIn, metadata } = await this.availableSources(userId);
    const operations = builtIn
      .filter((source) => source.media.includes(medium))
      .flatMap<CoverSearchOperation>(({ key }) => {
        const source = this.providers.find((entry) => entry.key === key);
        return source ? [source] : [];
      });
    return [...operations, ...metadata.filter((source) => source.media.includes(medium)).map((source) => this.metadataOperation(source))];
  }

  /** The metadata key for Google Books may still be saved from before its built-in source was switched on. */
  private async selectBuiltIn(selected: string): Promise<CoverProvider | undefined> {
    const isMetadataKey = selected === GOOGLE_BOOKS_METADATA_COVER_KEY;
    const provider = this.providers.find(({ key }) => key === (isMetadataKey ? GOOGLE_BOOKS_PROVIDER_KEY : selected));
    if (!provider?.isAvailable || (await provider.isAvailable())) return provider;
    if (isMetadataKey) return undefined;
    throw new BadRequestException(UNAVAILABLE_PROVIDER_MESSAGE);
  }

  private async availableSources(userId: number): Promise<{ builtIn: CoverSearchSource[]; metadata: MetadataCoverSource[] }> {
    const [available, metadata] = await Promise.all([this.listAvailable(), this.availableMetadata(userId)]);
    const keys = new Set<string>(available);
    return {
      builtIn: COVER_SOURCES.filter(({ key }) => keys.has(key)),
      metadata: keys.has(GOOGLE_BOOKS_PROVIDER_KEY) ? metadata.filter(({ key }) => key !== GOOGLE_BOOKS_METADATA_COVER_KEY) : metadata,
    };
  }

  private async availableMetadata(userId: number): Promise<MetadataCoverSource[]> {
    const metadata = await this.metadataCoverSearch.sources();
    const external = metadata.filter((source) => !isBuiltInMetadataProviderKey(source.provider));
    const startedAt = Date.now();
    try {
      const [policy, { coverSearch }] = await Promise.all([this.patchSettings.getPolicy(), this.patchSettings.getPreferences(userId)]);
      return policy.extendedCoverSearchEnabled && coverSearch.enabled ? metadata : external;
    } catch (error) {
      const errorClass = error instanceof Error ? error.constructor.name : 'UnknownError';
      this.logger.warn(
        `[cover.source_settings] [fail] userId=${userId} durationMs=${Date.now() - startedAt} errorClass=${errorClass} error="custom cover settings unavailable" - using native cover sources`,
      );
      return external;
    }
  }

  private metadataOperation(source: MetadataCoverSource): CoverSearchOperation {
    return {
      key: source.key,
      search: async (params) => {
        const { candidates, failed } = await this.metadataCoverSearch.search(source.provider, params);
        const results = candidates.flatMap((candidate) => metadataCoverResult(candidate, source.label, params.isAudiobook) ?? []);
        return { results, failed };
      },
    };
  }
}

function metadataCoverResult(candidate: MetadataCandidate, source: string, isAudiobook?: boolean) {
  const image = parseCoverSearchUrl(candidate.coverUrl);
  if (!image) return;
  if (candidate.mediaKind && (candidate.mediaKind === 'audiobook') !== Boolean(isAudiobook)) return;
  const { coverWidth: width = 0, coverHeight: height = 0 } = candidate;
  if (width && height && Math.min(width, height) < MIN_COVER_SHORT_SIDE_PX) return;
  const shape = width && height ? coverShapeFromSize(width, height) : candidate.coverShape;
  if (isAudiobook ? shape === 'portrait' : shape === 'square') return;

  let preview = image;
  if (image.hostname === 'covers.openlibrary.org') {
    image.searchParams.set('default', 'false');
    preview = new URL(image);
    preview.pathname = preview.pathname.replace(/-L\.jpg$/, '-M.jpg');
  }
  return { url: image.href, sourceUrl: image.href, previewUrl: preview.href, width, height, source };
}
