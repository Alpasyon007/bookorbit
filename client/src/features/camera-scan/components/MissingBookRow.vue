<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import RequestBookButton from './RequestBookButton.vue'

/** A book read on a shelf that the reader's libraries do not hold. */
defineProps<{ title: string; author: string | null; number?: number }>()

const { t } = useI18n()
</script>

<template>
  <li class="flex items-center gap-3 rounded-xl border border-border bg-card p-3">
    <span
      v-if="number !== undefined"
      class="grid size-6 shrink-0 place-items-center rounded-full bg-warning text-xs font-bold text-warning-foreground tabular-nums"
      aria-hidden="true"
    >
      {{ number }}
    </span>
    <div class="min-w-0 flex-1">
      <p class="truncate text-sm font-semibold text-foreground">{{ title }}</p>
      <p v-if="author" class="truncate text-xs text-muted-foreground">{{ t('bookorbitpp.cameraScan.shelf.byAuthor', { author }) }}</p>
    </div>
    <RequestBookButton :title="title" :author="author" />
  </li>
</template>
