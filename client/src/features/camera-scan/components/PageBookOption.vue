<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import BookCoverImage from '@/features/book/components/BookCoverImage.vue'
import { formatList } from '@/i18n/formatters'

/** One book the page could come from. Not `selectable` when it has no EPUB for the locator to search. */
const props = defineProps<{
  bookId: number
  title: string | null
  authors: string[]
  hasCover: boolean
  coverVersion: string | null
  selectable: boolean
}>()
const emit = defineEmits<{ select: [] }>()

const { t } = useI18n()
const authorLine = computed(() => formatList(props.authors))

function handleSelect(): void {
  if (props.selectable) emit('select')
}
</script>

<template>
  <li>
    <button
      type="button"
      class="flex w-full items-center gap-3 rounded-xl border border-border bg-card p-2.5 text-start transition-colors enabled:hover:border-primary/40 enabled:hover:bg-accent disabled:cursor-not-allowed disabled:opacity-60"
      :disabled="!selectable"
      @click="handleSelect"
    >
      <span class="h-14 w-10 shrink-0 overflow-hidden rounded-md bg-muted">
        <BookCoverImage v-if="hasCover" :book-id="bookId" :version="coverVersion" class="size-full object-cover" />
      </span>
      <span class="min-w-0 flex-1">
        <span class="block truncate text-sm font-semibold text-foreground">{{ title ?? t('bookorbitpp.cameraScan.match.untitled') }}</span>
        <span v-if="authorLine" class="block truncate text-xs text-muted-foreground">{{ authorLine }}</span>
      </span>
      <span v-if="!selectable" class="shrink-0 text-xs text-muted-foreground">{{ t('bookorbitpp.cameraScan.page.noEpub') }}</span>
    </button>
  </li>
</template>
