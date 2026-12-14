import type { ActivityCompletionSpeedBucket, ActivityPaceDurationBand, ActivitySessionDurationBucket } from '@bookorbit/types'
import { formatReadingTime } from '@/features/reading-history/lib/history-format'

type Translate = (key: string, values?: Record<string, unknown>) => string

export const A = 'bookorbitpp.activity.'

const SESSION_BUCKET_KEYS: Record<ActivitySessionDurationBucket, string> = {
  short: 'short',
  medium: 'medium',
  long: 'long',
  extended: 'extended',
}

const COMPLETION_BUCKET_KEYS: Record<ActivityCompletionSpeedBucket, string> = {
  up_to_7: 'upTo7',
  '8_to_30': 'days8To30',
  '31_to_90': 'days31To90',
  '91_to_180': 'days91To180',
  '181_to_365': 'days181To365',
  over_365: 'over365',
}

const PACE_BAND_KEYS: Record<ActivityPaceDurationBand, string> = {
  under_15: 'under15',
  '15_to_30': 'min15To30',
  '30_to_60': 'min30To60',
  '60_to_120': 'min60To120',
  '120_to_240': 'min120To240',
}

export function sessionBucketLabel(bucket: ActivitySessionDurationBucket, t: Translate): string {
  return t(`${A}sessionPatterns.buckets.${SESSION_BUCKET_KEYS[bucket] ?? bucket}`)
}

export function completionBucketLabel(bucket: ActivityCompletionSpeedBucket, t: Translate): string {
  return t(`${A}completionSpeed.buckets.${COMPLETION_BUCKET_KEYS[bucket] ?? bucket}`)
}

export function paceBandLabel(band: ActivityPaceDurationBand, t: Translate): string {
  return t(`${A}pace.bands.${PACE_BAND_KEYS[band] ?? band}`)
}

/** A duration for tiles and tooltips; zero reads as a dash rather than "0m". */
export function formatActivityDuration(seconds: number | null | undefined, t: Translate): string {
  if (seconds == null || seconds <= 0) return '-'
  return formatReadingTime(seconds, t) ?? '-'
}

export function windowLabel(days: number, t: Translate): string {
  if (days >= 365 && days % 365 === 0) return t(`${A}windowYears`, { count: days / 365 })
  return t(`${A}windowDays`, { count: days })
}
