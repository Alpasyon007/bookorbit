<script setup lang="ts">
import { computed, onMounted, type Component } from 'vue'
import { useI18n } from 'vue-i18n'
import { BookImage, ChevronRight, LibraryBig, ScanBarcode, ScanLine, ScanText } from '@lucide/vue'
import PageTitleRow from '@/components/page-header/PageTitleRow.vue'
import { useScanCapabilities } from '../composables/useScanCapabilities'

interface ScanMode {
  route: string
  icon: Component
  title: string
  description: string
  /** Why the mode is limited here, when it is. */
  note: string | null
}

const { t } = useI18n()
const { photoScansOff, deviceReadsText, load } = useScanCapabilities()

const modes = computed<ScanMode[]>(() => [
  {
    route: 'camera-scan-page',
    icon: ScanText,
    title: t('bookorbitpp.cameraScan.hub.page.title'),
    description: t('bookorbitpp.cameraScan.hub.page.description'),
    note: deviceReadsText ? null : t('bookorbitpp.cameraScan.hub.page.typedNote'),
  },
  {
    route: 'camera-scan-cover',
    icon: BookImage,
    title: t('bookorbitpp.cameraScan.hub.cover.title'),
    description: t('bookorbitpp.cameraScan.hub.cover.description'),
    note: photoScansOff.value ? t('bookorbitpp.cameraScan.hub.cover.offNote') : null,
  },
  {
    route: 'camera-scan-shelf',
    icon: LibraryBig,
    title: t('bookorbitpp.cameraScan.hub.shelf.title'),
    description: t('bookorbitpp.cameraScan.hub.shelf.description'),
    note: photoScansOff.value ? t('bookorbitpp.cameraScan.hub.shelf.offNote') : null,
  },
  {
    route: 'camera-scan-barcode',
    icon: ScanBarcode,
    title: t('bookorbitpp.cameraScan.hub.barcode.title'),
    description: t('bookorbitpp.cameraScan.hub.barcode.description'),
    note: null,
  },
])

onMounted(load)
</script>

<template>
  <div class="w-full max-w-4xl pt-2 pb-6">
    <PageTitleRow class="mb-5" :title="t('bookorbitpp.cameraScan.hub.title')" :icon="ScanLine">
      <template #facts>
        <span class="truncate">{{ t('bookorbitpp.cameraScan.hub.subtitle') }}</span>
      </template>
    </PageTitleRow>

    <ul class="grid gap-3 sm:grid-cols-2">
      <li v-for="mode in modes" :key="mode.route">
        <RouterLink
          :to="{ name: mode.route }"
          class="group flex h-full items-start gap-4 rounded-2xl border border-border bg-card p-4 transition-colors hover:border-primary/40 hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
        >
          <span class="grid size-11 shrink-0 place-items-center rounded-xl bg-primary/12 text-primary" aria-hidden="true">
            <component :is="mode.icon" :size="22" />
          </span>
          <span class="min-w-0 flex-1 space-y-1">
            <span class="block text-base font-semibold text-foreground">{{ mode.title }}</span>
            <span class="block text-sm text-muted-foreground">{{ mode.description }}</span>
            <span v-if="mode.note" class="block pt-1 text-xs text-muted-foreground">{{ mode.note }}</span>
          </span>
          <ChevronRight class="mt-3 size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
        </RouterLink>
      </li>
    </ul>
  </div>
</template>
