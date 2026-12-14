<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { VisionScanBook } from '@bookorbit/types'

const props = defineProps<{ src: string; books: VisionScanBook[] }>()

const { t } = useI18n()

/** Numbered as the lists below number them, so a marker on the photo and a row can be matched up. */
const markers = computed(() =>
  props.books.flatMap((book, index) =>
    book.box
      ? [
          {
            id: book.id,
            number: index + 1,
            owned: book.matches.length > 0,
            style: {
              left: `${book.box.x * 100}%`,
              top: `${book.box.y * 100}%`,
              width: `${book.box.width * 100}%`,
              height: `${book.box.height * 100}%`,
            },
          },
        ]
      : [],
  ),
)
</script>

<template>
  <figure class="relative mx-auto w-fit max-w-full overflow-hidden rounded-xl border border-border bg-muted">
    <img :src="src" :alt="t('bookorbitpp.cameraScan.photo.alt')" class="block max-h-[60vh] w-auto max-w-full" />
    <div
      v-for="marker in markers"
      :key="marker.id"
      class="absolute rounded-sm border-2"
      :class="marker.owned ? 'border-success' : 'border-warning'"
      :style="marker.style"
      aria-hidden="true"
    >
      <span
        class="absolute top-0 left-0 grid min-w-5 place-items-center rounded-br-sm px-1 text-[11px] leading-5 font-bold"
        :class="marker.owned ? 'bg-success text-success-foreground' : 'bg-warning text-warning-foreground'"
      >
        {{ marker.number }}
      </span>
    </div>
  </figure>
</template>
