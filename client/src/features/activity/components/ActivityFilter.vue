<script setup lang="ts">
import { computed, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { Check, ListFilter } from '@lucide/vue'
import type { ReadingYearResponse } from '@bookorbit/types'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { useLibraries } from '@/features/library/composables/useLibraries'
import { useMyReadingPeriod, useMyReadingQuery } from '@/features/statistics/my-reading/composables/useMyReadingQuery'
import { useStatisticsConfig } from '@/features/statistics/composables/useStatisticsConfig'

/** Which year the dial and shelf show, and which libraries count. The libraries are the ones Statistics uses. */
const { t } = useI18n()
const { period, setPeriod } = useMyReadingPeriod()
const { filters, setLibraryFilter } = useStatisticsConfig()
const { libraries, fetchLibraries } = useLibraries()
const { data } = useMyReadingQuery<ReadingYearResponse>('reading-year')

onMounted(fetchLibraries)

const currentYear = computed(() => Number(data.value?.period.today.slice(0, 4) ?? new Date().getFullYear()))
const years = computed(() => [...new Set([currentYear.value, ...(data.value?.availableYears ?? [])])].sort((a, b) => b - a))
const activeYear = computed(() => Number(period.value) || currentYear.value)
const isFiltered = computed(() => activeYear.value !== currentYear.value || filters.value.libraryIds.length > 0)

function chooseYear(year: number) {
  setPeriod(year === currentYear.value ? null : String(year))
}

function isLibraryOn(id: number): boolean {
  return filters.value.libraryIds.length === 0 || filters.value.libraryIds.includes(id)
}

function toggleLibrary(id: number) {
  const all = libraries.value.map((library) => library.id)
  const on = all.filter((candidate) => (candidate === id ? !isLibraryOn(id) : isLibraryOn(candidate)))
  // None and all both mean every library, as on Statistics.
  setLibraryFilter(on.length === 0 || on.length === all.length ? [] : on)
}
</script>

<template>
  <Popover>
    <PopoverTrigger as-child>
      <button
        type="button"
        class="relative flex size-10 items-center justify-center rounded-full text-foreground hover:bg-accent"
        :aria-label="t('bookorbitpp.activity.filter.open')"
      >
        <ListFilter :size="19" aria-hidden="true" />
        <span v-if="isFiltered" class="absolute end-2 top-2 size-2 rounded-full bg-primary" aria-hidden="true" />
      </button>
    </PopoverTrigger>
    <PopoverContent align="end" class="max-h-[70dvh] w-64 space-y-4 overflow-y-auto p-3">
      <fieldset>
        <legend class="px-1 text-xs font-semibold text-muted-foreground">{{ t('bookorbitpp.activity.year') }}</legend>
        <div class="mt-2 grid grid-cols-3 gap-1.5">
          <button
            v-for="year in years"
            :key="year"
            type="button"
            class="h-10 rounded-md border text-sm font-medium tabular-nums"
            :class="year === activeYear ? 'border-primary bg-primary text-primary-foreground' : 'border-border text-foreground'"
            :aria-pressed="year === activeYear"
            @click="chooseYear(year)"
          >
            {{ year }}
          </button>
        </div>
      </fieldset>
      <fieldset v-if="libraries.length > 1">
        <legend class="px-1 text-xs font-semibold text-muted-foreground">{{ t('bookorbitpp.activity.filter.libraries') }}</legend>
        <button
          v-for="library in libraries"
          :key="library.id"
          type="button"
          role="checkbox"
          class="mt-1 flex h-10 w-full items-center gap-2.5 rounded-md px-1 text-start text-sm text-foreground"
          :aria-checked="isLibraryOn(library.id)"
          @click="toggleLibrary(library.id)"
        >
          <span
            class="flex size-5 shrink-0 items-center justify-center rounded border"
            :class="isLibraryOn(library.id) ? 'border-primary bg-primary text-primary-foreground' : 'border-input'"
            aria-hidden="true"
          >
            <Check v-if="isLibraryOn(library.id)" :size="13" />
          </span>
          <span class="truncate">{{ library.name }}</span>
        </button>
      </fieldset>
    </PopoverContent>
  </Popover>
</template>
