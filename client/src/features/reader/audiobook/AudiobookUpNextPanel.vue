<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { Check, ChevronDown, ChevronUp, Loader2, Play, Plus, Search, X } from '@lucide/vue'
import { useUpNext, type UpNextItem } from './composables/useUpNext'
import { useUpNextSearch } from './composables/useUpNextSearch'

const props = defineProps<{ currentBookId: number }>()
const emit = defineEmits<{ play: [item: UpNextItem] }>()

const { t } = useI18n()
const upNext = useUpNext()
const { query, results, loading, failed, minQueryLength } = useUpNextSearch()

const searching = computed(() => query.value.trim().length >= minQueryLength)
const queue = computed(() => upNext.items.value)

function authorLine(item: Pick<UpNextItem, 'authors'>): string {
  return item.authors.join(', ')
}

function isUnavailable(item: UpNextItem): boolean {
  return item.bookId === props.currentBookId || upNext.has(item.bookId)
}

function addResult(item: UpNextItem) {
  upNext.add(item)
}

function playItem(item: UpNextItem) {
  emit('play', { ...item, authors: [...item.authors] })
}

function moveUp(item: UpNextItem) {
  upNext.move(item.bookId, -1)
}

function moveDown(item: UpNextItem) {
  upNext.move(item.bookId, 1)
}

function removeItem(item: UpNextItem) {
  upNext.remove(item.bookId)
}

function clearQueue() {
  upNext.clear()
}
</script>

<template>
  <div class="flex-1 overflow-y-auto pb-4" data-testid="up-next-panel">
    <div class="px-5 pb-3">
      <label class="relative block">
        <span class="sr-only">{{ t('bookorbitpp.audiobook.upNext.searchLabel') }}</span>
        <Search class="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-white/40 pointer-events-none" />
        <input
          v-model="query"
          type="search"
          data-testid="up-next-search"
          class="w-full h-9 rounded-full bg-white/10 pl-9 pr-3 text-sm text-white placeholder:text-white/40 outline-none focus:bg-white/15 transition-colors"
          :placeholder="t('bookorbitpp.audiobook.upNext.searchPlaceholder')"
        />
      </label>
    </div>

    <div v-if="searching" class="pb-2 border-b border-white/10 mb-2">
      <p v-if="loading" class="flex items-center gap-2 px-5 py-3 text-sm text-white/45">
        <Loader2 class="w-4 h-4 animate-spin" />
        {{ t('bookorbitpp.audiobook.upNext.searching') }}
      </p>
      <p v-else-if="failed" class="px-5 py-3 text-sm text-red-400">{{ t('bookorbitpp.audiobook.upNext.searchFailed') }}</p>
      <p v-else-if="!results.length" class="px-5 py-3 text-sm text-white/45">{{ t('bookorbitpp.audiobook.upNext.noResults') }}</p>
      <ul v-else>
        <li v-for="result in results" :key="result.bookId" class="flex items-center gap-3 px-5 py-2.5" data-testid="up-next-result">
          <div class="flex-1 min-w-0">
            <span class="block text-sm text-white truncate">{{ result.title }}</span>
            <span v-if="result.authors.length" class="block text-xs text-white/45 truncate">{{ authorLine(result) }}</span>
          </div>
          <button
            class="shrink-0 flex items-center gap-1 h-7 px-2.5 rounded-full text-xs font-medium transition-colors disabled:opacity-60"
            :class="isUnavailable(result) ? 'text-white/55' : 'bg-white/10 text-white hover:bg-white/20'"
            :disabled="isUnavailable(result)"
            :aria-label="t('bookorbitpp.audiobook.upNext.add')"
            @click="addResult(result)"
          >
            <Check v-if="isUnavailable(result)" class="w-3.5 h-3.5" />
            <Plus v-else class="w-3.5 h-3.5" />
            {{ isUnavailable(result) ? t('bookorbitpp.audiobook.upNext.queued') : t('bookorbitpp.audiobook.upNext.addShort') }}
          </button>
        </li>
      </ul>
    </div>

    <div class="flex items-center justify-between px-5 py-1.5">
      <p class="text-[10px] font-semibold text-white/45 uppercase tracking-widest">{{ t('bookorbitpp.audiobook.upNext.heading') }}</p>
      <button v-if="queue.length" class="text-xs text-white/50 hover:text-white transition-colors" @click="clearQueue">
        {{ t('bookorbitpp.audiobook.upNext.clear') }}
      </button>
    </div>

    <ol v-if="queue.length">
      <li
        v-for="(item, index) in queue"
        :key="item.bookId"
        class="flex items-center gap-2 pl-5 pr-3 py-2 hover:bg-white/5 transition-colors"
        data-testid="up-next-item"
      >
        <span class="w-5 shrink-0 text-xs text-white/35 tabular-nums">{{ index + 1 }}</span>
        <div class="flex-1 min-w-0">
          <span class="block text-sm text-white truncate">{{ item.title }}</span>
          <span v-if="item.authors.length" class="block text-xs text-white/45 truncate">{{ authorLine(item) }}</span>
        </div>
        <button
          class="p-1.5 rounded-full text-white/65 hover:bg-white/10 hover:text-white transition-colors"
          :aria-label="t('bookorbitpp.audiobook.upNext.playNow')"
          :title="t('bookorbitpp.audiobook.upNext.playNow')"
          @click="playItem(item)"
        >
          <Play class="w-4 h-4" />
        </button>
        <button
          class="p-1.5 rounded-full text-white/50 hover:bg-white/10 hover:text-white transition-colors disabled:opacity-25"
          :disabled="index === 0"
          :aria-label="t('bookorbitpp.audiobook.upNext.moveUp')"
          @click="moveUp(item)"
        >
          <ChevronUp class="w-4 h-4" />
        </button>
        <button
          class="p-1.5 rounded-full text-white/50 hover:bg-white/10 hover:text-white transition-colors disabled:opacity-25"
          :disabled="index === queue.length - 1"
          :aria-label="t('bookorbitpp.audiobook.upNext.moveDown')"
          @click="moveDown(item)"
        >
          <ChevronDown class="w-4 h-4" />
        </button>
        <button
          class="p-1.5 rounded-full text-white/50 hover:bg-white/10 hover:text-red-400 transition-colors"
          :aria-label="t('bookorbitpp.audiobook.upNext.remove')"
          @click="removeItem(item)"
        >
          <X class="w-4 h-4" />
        </button>
      </li>
    </ol>
    <div v-else class="px-5 py-6 text-center">
      <p class="text-sm text-white/45 mb-2">{{ t('bookorbitpp.audiobook.upNext.empty') }}</p>
      <p class="text-xs text-white/30">{{ t('bookorbitpp.audiobook.upNext.emptyHint') }}</p>
    </div>
  </div>
</template>
