<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { toast } from 'vue-sonner'
import { FileText, FileX } from '@lucide/vue'
import { Permission } from '@bookorbit/types'
import ConfirmDialog from '@/components/ui/ConfirmDialog.vue'
import { usePermissions } from '@/features/auth/composables/usePermissions'
import { useBookDockUpload } from '@/features/book-dock/composables/useBookDockUpload'
import { useAppInfo } from '@/features/settings/composables/useAppInfo'
import { formatBytes } from '@/lib/formatting'
import { sharedFileProblem, useSharedFiles, type SharedFile } from './useSharedFiles'

const { t } = useI18n()
const router = useRouter()
const { hasPermission } = usePermissions()
const { addFiles } = useBookDockUpload()
const { maxUploadSizeMb, ensureAppInfo } = useAppInfo()
const { files, start, stop, readAll, release } = useSharedFiles()

const busy = ref(false)
const open = computed(() => files.value.length > 0)
const canUpload = computed(() => hasPermission(Permission.BookDockAccess))
const limitBytes = computed(() => maxUploadSizeMb.value * 1024 * 1024)

const rows = computed(() =>
  files.value.map((file) => {
    const problem = sharedFileProblem(file, limitBytes.value)
    return { file, problem, detail: rowDetail(file, problem) }
  }),
)
const uploadable = computed(() => rows.value.filter((row) => row.problem === null).map((row) => row.file))
const confirmDisabled = computed(() => !canUpload.value || uploadable.value.length === 0)

function rowDetail(file: SharedFile, problem: string | null): string {
  if (problem === 'unsupported') return t('bookorbitpp.native.sharedFiles.unsupported')
  if (problem === 'tooLarge') return t('bookorbitpp.native.sharedFiles.tooLarge', { limit: formatBytes(limitBytes.value) })
  return file.size === undefined ? '' : formatBytes(file.size)
}

onMounted(() => {
  void ensureAppInfo().catch(() => undefined)
  void start()
})

onBeforeUnmount(stop)

async function handleConfirm() {
  if (busy.value || confirmDisabled.value) return
  busy.value = true
  try {
    const { ready, failed } = await readAll(uploadable.value)
    if (ready.length) {
      addFiles(ready, null)
      toast.success(t('bookorbitpp.native.sharedFiles.queued', { count: ready.length }))
    }
    if (failed.length) toast.error(t('bookorbitpp.native.sharedFiles.readFailed', { count: failed.length }))
    await release()
    if (ready.length) void router.push({ name: 'book-dock' })
  } finally {
    busy.value = false
  }
}

function handleCancel() {
  if (!busy.value) void release()
}
</script>

<template>
  <ConfirmDialog
    :open="open"
    :title="t('bookorbitpp.native.sharedFiles.title')"
    :description="t('bookorbitpp.native.sharedFiles.description', { count: files.length })"
    :confirm-label="t('bookorbitpp.native.sharedFiles.upload', { count: uploadable.length })"
    :cancel-label="t('bookorbitpp.native.sharedFiles.discard')"
    :destructive="false"
    :busy="busy"
    :confirm-disabled="confirmDisabled"
    @confirm="handleConfirm"
    @cancel="handleCancel"
  >
    <p v-if="!canUpload" class="mt-3 text-sm text-destructive" data-testid="shared-files-no-permission">
      {{ t('bookorbitpp.native.sharedFiles.noPermission') }}
    </p>
    <ul class="mt-3 max-h-64 space-y-2 overflow-y-auto" data-testid="shared-files">
      <li v-for="row in rows" :key="row.file.id" class="flex items-start gap-2 rounded-md border border-border px-3 py-2">
        <FileX v-if="row.problem" class="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden="true" />
        <FileText v-else class="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        <div class="min-w-0 flex-1">
          <p class="truncate text-sm font-medium text-foreground">{{ row.file.name }}</p>
          <p v-if="row.detail" class="text-xs" :class="row.problem ? 'text-destructive' : 'text-muted-foreground'">{{ row.detail }}</p>
        </div>
      </li>
    </ul>
  </ConfirmDialog>
</template>
