<script setup lang="ts">
import { ref } from 'vue'
import { User } from '@lucide/vue'
import type { YearReviewRankItem } from '../lib/year-review-content'
import { accentCss } from '../lib/accent-color'
import YearReviewCover from './YearReviewCover.vue'

const props = defineProps<{
  items: YearReviewRankItem[]
  media: 'book' | 'author' | 'none'
  hue: number
}>()

const failedPhotos = ref(new Set<number>())

function barStyle(item: YearReviewRankItem): Record<string, string> {
  return {
    width: `${Math.max(8, Math.round(item.share * 100))}%`,
    backgroundColor: `color-mix(in oklch, ${accentCss(props.hue)} 28%, transparent)`,
  }
}

function photoUrl(id: number): string {
  return `/api/v1/authors/${id}/thumbnail`
}

function showPhoto(item: YearReviewRankItem): boolean {
  return !!item.author?.hasPhoto && !failedPhotos.value.has(item.author.id)
}

function handlePhotoError(id: number): void {
  failedPhotos.value = new Set(failedPhotos.value).add(id)
}
</script>

<template>
  <ol class="flex flex-col gap-2">
    <li
      v-for="(item, index) in items"
      :key="item.key"
      class="relative flex items-center gap-3 overflow-hidden rounded-xl border border-border/50 bg-background/40 px-3 py-2"
    >
      <span class="absolute inset-y-0 left-0 rounded-xl" :style="barStyle(item)" aria-hidden="true" />
      <span class="relative w-4 shrink-0 text-sm font-semibold tabular-nums text-muted-foreground">{{ index + 1 }}</span>
      <YearReviewCover v-if="media === 'book' && item.book" :book="item.book" class="relative w-7" />
      <span
        v-else-if="media === 'author' && item.author"
        class="relative flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-full border border-border/60 bg-muted"
        aria-hidden="true"
      >
        <img
          v-if="showPhoto(item)"
          :src="photoUrl(item.author.id)"
          alt=""
          loading="lazy"
          draggable="false"
          class="size-full object-cover"
          @error="handlePhotoError(item.author.id)"
        />
        <User v-else class="size-4 text-muted-foreground" />
      </span>
      <span class="relative min-w-0 flex-1 truncate text-sm font-semibold text-foreground">{{ item.label }}</span>
      <span class="relative shrink-0 text-xs font-medium tabular-nums text-muted-foreground">{{ item.detail }}</span>
    </li>
  </ol>
</template>
