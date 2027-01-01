<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { ArrowLeft, Bookmark, BookmarkCheck } from '@lucide/vue'

const props = defineProps<{
  bookTitle: string
  chapterTitle: string
  isBookmarked: boolean
  isPinned: boolean
  peekMode?: boolean
}>()

const emit = defineEmits<{
  back: []
  toggleBookmark: []
  startReading: []
}>()

const { t } = useI18n()

const title = computed(() => props.bookTitle || props.chapterTitle)
const subtitle = computed(() => (props.bookTitle ? props.chapterTitle : ''))

function goBack() {
  emit('back')
}

function toggleBookmark() {
  emit('toggleBookmark')
}

function startReading() {
  emit('startReading')
}
</script>

<template>
  <header
    class="app-chrome z-50 shrink-0 border-b border-border bg-card pt-(--app-safe-top) text-foreground"
    :class="isPinned ? 'relative' : 'absolute inset-x-0 top-0'"
  >
    <div class="flex h-14 items-center gap-1 px-1.5">
      <button type="button" class="app-reader-btn" :aria-label="t('reader.header.goBack')" @click="goBack">
        <ArrowLeft :size="20" aria-hidden="true" />
      </button>
      <div class="min-w-0 flex-1 px-1" data-testid="app-reader-title">
        <p class="truncate text-sm leading-5 font-semibold">{{ title }}</p>
        <p v-if="subtitle" class="truncate text-xs leading-4 text-muted-foreground">{{ subtitle }}</p>
      </div>
      <button
        v-if="peekMode"
        type="button"
        class="h-9 shrink-0 rounded-full bg-foreground px-4 text-[13px] font-semibold text-background"
        @click="startReading"
      >
        {{ t('reader.peek.startReading') }}
      </button>
      <button
        type="button"
        class="app-reader-btn"
        :class="isBookmarked ? 'text-primary' : ''"
        :aria-label="t('reader.header.toggleBookmark')"
        :aria-pressed="isBookmarked"
        @click="toggleBookmark"
      >
        <BookmarkCheck v-if="isBookmarked" :size="20" aria-hidden="true" />
        <Bookmark v-else :size="20" aria-hidden="true" />
      </button>
    </div>
  </header>
</template>

<style scoped>
.app-reader-btn {
  display: flex;
  width: 2.75rem;
  height: 2.75rem;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  border-radius: 999px;
}

.app-reader-btn:active {
  background: var(--muted);
}

.app-reader-btn:focus-visible {
  outline: 2px solid var(--primary);
}
</style>
