<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { Quote } from '@lucide/vue'
import type { YearReviewCardContent } from '../lib/year-review-content'
import { accentCss } from '../lib/accent-color'
import YearReviewBars from './YearReviewBars.vue'
import YearReviewCover from './YearReviewCover.vue'
import YearReviewRanking from './YearReviewRanking.vue'

const props = defineProps<{
  content: YearReviewCardContent
  label: string
}>()

const { t } = useI18n()

const accent = computed(() => accentCss(props.content.hue))
const eyebrowStyle = computed(() => ({ color: accent.value }))
const progressStyle = computed(() => {
  const visual = props.content.visual
  const fraction = visual?.kind === 'progress' ? visual.fraction : 0
  return { width: `${Math.round(fraction * 100)}%`, backgroundColor: accent.value }
})
const isHeadlineLong = computed(() => (props.content.value?.length ?? 0) > 14)
</script>

<template>
  <article
    class="flex h-full flex-col gap-4 overflow-hidden px-6 pt-6 pb-[max(env(safe-area-inset-bottom),1.5rem)] sm:px-8"
    role="group"
    :aria-roledescription="t('bookorbitpp.yearReview.slide')"
    :aria-label="label"
  >
    <div class="flex flex-col gap-2">
      <p class="text-xs font-bold tracking-[0.14em] uppercase" :style="eyebrowStyle">{{ content.eyebrow }}</p>
      <p
        v-if="content.value"
        class="line-clamp-2 font-extrabold tracking-tight break-words text-foreground"
        :class="isHeadlineLong ? 'text-3xl leading-tight sm:text-4xl' : 'text-5xl leading-none sm:text-6xl'"
      >
        {{ content.value }}
      </p>
      <h2 class="text-xl leading-snug font-semibold text-balance text-foreground sm:text-2xl">{{ content.title }}</h2>
      <p v-if="content.caption" class="text-sm leading-relaxed text-muted-foreground sm:text-base">{{ content.caption }}</p>
    </div>

    <div v-if="content.visual" class="min-h-0">
      <div v-if="content.visual.kind === 'covers'" class="grid grid-cols-6 gap-1.5 sm:gap-2">
        <YearReviewCover v-for="(book, index) in content.visual.books" :key="`${book.bookId ?? 'gone'}-${index}`" :book="book" />
      </div>

      <div v-else-if="content.visual.kind === 'progress'" class="h-3 w-full overflow-hidden rounded-full bg-muted" aria-hidden="true">
        <div class="h-full rounded-full" :style="progressStyle" />
      </div>

      <YearReviewBars
        v-else-if="content.visual.kind === 'bars'"
        :values="content.visual.values"
        :labels="content.visual.labels"
        :highlight="content.visual.highlight"
        :unit="content.visual.unit"
        :hue="content.hue"
      />

      <YearReviewRanking
        v-else-if="content.visual.kind === 'ranking'"
        :items="content.visual.items"
        :media="content.visual.media"
        :hue="content.hue"
      />

      <figure v-else-if="content.visual.kind === 'quote'" class="flex flex-col gap-3 rounded-2xl border border-border/50 bg-background/40 p-4">
        <Quote class="size-5" :style="eyebrowStyle" aria-hidden="true" />
        <blockquote class="line-clamp-[9] font-serif text-lg leading-relaxed text-foreground italic">{{ content.visual.text }}</blockquote>
        <p v-if="content.visual.note" class="line-clamp-3 text-sm text-muted-foreground">{{ content.visual.note }}</p>
        <figcaption class="flex items-center gap-2 text-sm font-medium text-muted-foreground">
          <YearReviewCover :book="content.visual.book" class="w-6" />
          <span class="min-w-0 truncate">{{ content.visual.source }}</span>
        </figcaption>
      </figure>
    </div>

    <dl v-if="content.stats.length" class="mt-auto grid grid-cols-2 gap-2">
      <div v-for="item in content.stats" :key="item.label" class="min-w-0 rounded-xl border border-border/50 bg-background/40 px-3 py-2">
        <dt class="truncate text-xs text-muted-foreground">{{ item.label }}</dt>
        <dd class="truncate text-base font-bold text-foreground tabular-nums">{{ item.value }}</dd>
      </div>
    </dl>
  </article>
</template>
