import { hueColor } from '@/features/statistics/shared/composables/useStatisticsColors'
import type { StoryGuideTab } from '../../reader/lib/story-guide-reveal'
import type { ConstellationLink } from './constellation'

export const TAB_COLORS: Record<StoryGuideTab, string> = {
  person: 'var(--primary)',
  place: hueColor(150),
  term: 'var(--muted-foreground)',
}

export const LINK_STYLES: Record<ConstellationLink, { color: string; dash?: string }> = {
  family: { color: 'var(--warning)' },
  bonds: { color: hueColor(-70) },
  friends: { color: 'var(--success)' },
  enemies: { color: 'var(--destructive)', dash: '5 4' },
  other: { color: 'var(--muted-foreground)' },
}
