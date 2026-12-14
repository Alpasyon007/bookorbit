<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { BookOpen } from '@lucide/vue'
import type { YearReviewBook } from '@bookorbit/types'
import { useCoverVersions } from '@/features/book/composables/useCoverVersions'

const props = defineProps<{
  book: YearReviewBook
}>()

const { coverUrl } = useCoverVersions()
const failed = ref(false)
const src = computed(() =>
  props.book.bookId != null && props.book.hasCover ? coverUrl(props.book.bookId, 'thumbnail', props.book.coverVersion) : null,
)

watch(src, () => {
  failed.value = false
})

function handleError(): void {
  failed.value = true
}
</script>

<template>
  <span
    class="relative flex aspect-[2/3] shrink-0 items-center justify-center overflow-hidden rounded-md border border-border/60 bg-muted shadow-sm"
    aria-hidden="true"
  >
    <img v-if="src && !failed" :src alt="" loading="lazy" decoding="async" draggable="false" class="size-full object-cover" @error="handleError" />
    <BookOpen v-else class="size-1/3 text-muted-foreground" />
  </span>
</template>
