import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useChartTokens } from '@/composables/useChartTokens'
import { useCoverVersions } from '@/features/book/composables/useCoverVersions'
import { accentColor } from '../lib/accent-color'
import { renderShareCard, type ShareCardPalette } from '../lib/share-card-renderer'
import { shareImage, type ShareOutcome } from '../lib/share-image'
import type { YearReviewCardContent } from '../lib/year-review-content'

export function useYearReviewShare() {
  const { t } = useI18n()
  const tokens = useChartTokens()
  const { coverUrl } = useCoverVersions()
  const busy = ref(false)

  function palette(hue: number): ShareCardPalette {
    const color = tokens.value.color
    return {
      background: color('--background'),
      foreground: color('--foreground'),
      muted: color('--muted-foreground'),
      card: color('--card'),
      border: color('--border'),
      accent: accentColor(hue, color('--primary')),
    }
  }

  function imageUrls(content: YearReviewCardContent): string[] {
    if (content.visual?.kind !== 'covers') return []
    return content.visual.books
      .filter((book) => book.bookId != null && book.hasCover)
      .map((book) => coverUrl(book.bookId!, 'thumbnail', book.coverVersion))
  }

  async function share(content: YearReviewCardContent, year: number): Promise<ShareOutcome> {
    busy.value = true
    try {
      const blob = await renderShareCard(
        {
          content,
          header: t('bookorbitpp.yearReview.shareHeader', { year }),
          footer: t('bookorbitpp.yearReview.shareFooter', { year }),
          imageUrls: imageUrls(content),
          fontFamily: getComputedStyle(document.body).fontFamily || 'sans-serif',
        },
        palette(content.hue),
      )
      return await shareImage(blob, {
        filename: `year-in-review-${year}-${content.id}.png`,
        title: t('bookorbitpp.yearReview.titleWithYear', { year }),
      })
    } finally {
      busy.value = false
    }
  }

  return { busy, share }
}
