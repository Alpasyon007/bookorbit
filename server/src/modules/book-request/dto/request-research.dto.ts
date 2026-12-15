import { ArrayMaxSize, ArrayNotEmpty, IsArray, IsBoolean, IsInt, IsOptional, Max, Min } from 'class-validator';
import { BOOK_REQUEST_BULK_LIMIT, MAX_REQUEST_RESEARCH_SCORE, MIN_REQUEST_RESEARCH_SCORE } from '@bookorbit/types';
import type { BulkRequestResearchPayload, RequestResearchPayload } from '@bookorbit/types';

/** `book_requests.id` is a 32-bit serial, so a larger id is refused here rather than by the database. */
const MAX_BOOK_REQUEST_ID = 2147483647;

/** What one manual search pass may override. Neither value is stored: both last for that pass. */
export class RequestResearchDto implements RequestResearchPayload {
  @IsOptional()
  @IsInt()
  @Min(MIN_REQUEST_RESEARCH_SCORE)
  @Max(MAX_REQUEST_RESEARCH_SCORE)
  minScore?: number;

  @IsOptional()
  @IsBoolean()
  ignoreProfile?: boolean;
}

export class BulkRequestResearchDto extends RequestResearchDto implements BulkRequestResearchPayload {
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(BOOK_REQUEST_BULK_LIMIT)
  @IsInt({ each: true })
  @Min(1, { each: true })
  @Max(MAX_BOOK_REQUEST_ID, { each: true })
  ids!: number[];
}
