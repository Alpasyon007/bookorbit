<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { ArchiveRestore, Trash2 } from '@lucide/vue'
import { toast } from 'vue-sonner'
import ConfirmDialog from '@/components/ui/ConfirmDialog.vue'
import { Button } from '@/components/ui/button'
import { errorMessage } from '@/lib/api-json'
import { relativeTimestamp } from '@/lib/relative-time'
import { useNotebookTrash, type NotebookTrashItem } from '../composables/useNotebookTrash'
import { notebookEntryKey } from '../lib/notebook-entry'
import { isNotebookUnavailable } from '../lib/notebook-errors'
import NotebookEntryCard from './NotebookEntryCard.vue'
import NotebookState from './NotebookState.vue'
import NotebookVirtualList from './NotebookVirtualList.vue'

const emit = defineEmits<{ changed: [] }>()

const { t } = useI18n()
const trash = useNotebookTrash()

const confirmTarget = ref<NotebookTrashItem | null>(null)
const purging = ref(false)

const unavailable = computed(() => isNotebookUnavailable(trash.error.value))
const showInitialLoading = computed(() => trash.loading.value && trash.items.value.length === 0)

function deletedLabel(item: NotebookTrashItem): string | null {
  return item.deletedAt ? t('bookorbitpp.notebook.trash.deletedAt', { when: relativeTimestamp(item.deletedAt) }) : null
}

async function handleRestore(item: NotebookTrashItem) {
  const result = await trash.restore(item)
  if (result.ok) {
    toast.success(t('bookorbitpp.notebook.trash.restored'))
    emit('changed')
  } else {
    toast.error(errorMessage(result.reason, 'bookorbitpp.notebook.trash.errors.restore'))
  }
}

function handleAskPurge(item: NotebookTrashItem) {
  confirmTarget.value = item
}

function handleCancelPurge() {
  if (!purging.value) confirmTarget.value = null
}

async function handleConfirmPurge() {
  const item = confirmTarget.value
  if (!item) return
  purging.value = true
  const result = await trash.purge(item)
  purging.value = false
  confirmTarget.value = null
  if (result.ok) {
    toast.success(t('bookorbitpp.notebook.trash.deleted'))
    emit('changed')
  } else if (result.pendingDeviceSync) {
    toast.error(t('bookorbitpp.notebook.trash.pendingDeviceSync'))
  } else {
    toast.error(errorMessage(result.reason, 'bookorbitpp.notebook.trash.errors.purge'))
  }
}

function handleRetry() {
  void trash.reload()
}

function handleLoadMore() {
  void trash.loadMore()
}
</script>

<template>
  <section class="flex min-w-0 flex-col gap-3">
    <p class="text-xs text-muted-foreground">{{ t('bookorbitpp.notebook.trash.hint') }}</p>

    <NotebookState v-if="showInitialLoading" state="loading" />
    <NotebookState v-else-if="unavailable" state="unavailable" />
    <NotebookState v-else-if="trash.error.value && trash.items.value.length === 0" state="error" @retry="handleRetry" />
    <NotebookState
      v-else-if="trash.loaded.value && trash.items.value.length === 0"
      state="empty"
      :icon="Trash2"
      :title="t('bookorbitpp.notebook.empty.trashTitle')"
      :body="t('bookorbitpp.notebook.empty.trashBody')"
    />
    <div v-else class="rounded-xl border border-border bg-card px-3 sm:px-4">
      <NotebookVirtualList
        :items="trash.items.value"
        :key-of="notebookEntryKey"
        :has-more="trash.hasMore.value"
        :loading-more="trash.loadingMore.value"
        :estimate-size="170"
        @load-more="handleLoadMore"
      >
        <template #default="{ item, index }">
          <div :class="index === 0 ? '' : 'border-t border-border/50'" data-testid="trash-row">
            <NotebookEntryCard :entry="item" :book="trash.books.value[String(item.bookId)]" first />
            <div class="-mt-1 flex flex-wrap items-center gap-2 pb-3 ps-10 sm:ps-11">
              <span class="me-auto text-[11px] text-muted-foreground">{{ deletedLabel(item) }}</span>
              <Button
                variant="outline"
                size="sm"
                class="gap-1.5"
                :disabled="trash.isBusy(item)"
                data-testid="trash-restore"
                @click="handleRestore(item)"
              >
                <ArchiveRestore :size="13" />
                {{ t('bookorbitpp.notebook.trash.restore') }}
              </Button>
              <Button
                variant="destructive-outline"
                size="sm"
                class="gap-1.5"
                :disabled="trash.isBusy(item)"
                data-testid="trash-purge"
                @click="handleAskPurge(item)"
              >
                <Trash2 :size="13" />
                {{ t('bookorbitpp.notebook.trash.deleteForever') }}
              </Button>
            </div>
          </div>
        </template>
      </NotebookVirtualList>
    </div>

    <ConfirmDialog
      :open="confirmTarget !== null"
      :title="t('bookorbitpp.notebook.trash.confirmTitle')"
      :description="t('bookorbitpp.notebook.trash.confirmBody')"
      :confirm-label="t('bookorbitpp.notebook.trash.deleteForever')"
      :busy="purging"
      @confirm="handleConfirmPurge"
      @cancel="handleCancelPurge"
    />
  </section>
</template>
