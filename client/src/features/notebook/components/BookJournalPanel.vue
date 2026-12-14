<script setup lang="ts">
import { computed, ref, toRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { ArrowLeft, NotebookPen, Trash2 } from '@lucide/vue'
import { toast } from 'vue-sonner'
import ConfirmDialog from '@/components/ui/ConfirmDialog.vue'
import { Button } from '@/components/ui/button'
import { errorMessage } from '@/lib/api-json'
import { useBookJournal, type JournalDraft } from '../composables/useBookJournal'
import { readerLocationAt, type ReadableFile } from '../lib/notebook-entry'
import { isNotebookUnavailable } from '../lib/notebook-errors'
import JournalComposer from './JournalComposer.vue'
import JournalEntryItem from './JournalEntryItem.vue'
import NotebookState from './NotebookState.vue'

const props = defineProps<{ bookId: number; readableFile?: ReadableFile }>()
const emit = defineEmits<{ changed: [] }>()

/** Rows drawn at first; a journal is one book's notes, so "show more" is enough to bound the DOM. */
const PAGE = 50

const { t } = useI18n()
const journal = useBookJournal(toRef(props, 'bookId'))

const showTrash = ref(false)
const visible = ref(PAGE)
const composer = ref<InstanceType<typeof JournalComposer> | null>(null)
const purgeTarget = ref<string | null>(null)
const purging = ref(false)

const shown = computed(() => journal.entries.value.slice(0, visible.value))
const hiddenCount = computed(() => Math.max(0, journal.entries.value.length - visible.value))
const unavailable = computed(() => isNotebookUnavailable(journal.error.value))

function readerFor(cfi: string | null) {
  return cfi ? readerLocationAt(props.bookId, props.readableFile, cfi) : null
}

async function handleCreate(draft: JournalDraft) {
  const pending = journal.create(draft)
  composer.value?.reset()
  const result = await pending
  if (result.ok) {
    toast.success(t('bookorbitpp.notebook.journal.created'))
    emit('changed')
  } else if (result.reason) {
    toast.error(errorMessage(result.reason, 'bookorbitpp.notebook.journal.errors.create'))
  }
}

async function handleUpdate(clientId: string, draft: JournalDraft) {
  const result = await journal.update(clientId, draft)
  if (result.ok) toast.success(t('bookorbitpp.notebook.journal.updated'))
  else if (result.reason) toast.error(errorMessage(result.reason, 'bookorbitpp.notebook.journal.errors.update'))
}

async function handleUndoTrash(clientId: string) {
  if (!journal.trashedLoaded.value) await journal.loadTrashed()
  const result = await journal.restore(clientId)
  if (result.ok) {
    toast.success(t('bookorbitpp.notebook.journal.restored'))
    emit('changed')
  } else {
    toast.error(errorMessage(result.reason, 'bookorbitpp.notebook.journal.errors.restore'))
  }
}

async function handleTrash(clientId: string) {
  const result = await journal.trash(clientId)
  if (result.ok) {
    toast.success(t('bookorbitpp.notebook.journal.trashed'), {
      action: { label: t('bookorbitpp.notebook.entry.undo'), onClick: () => void handleUndoTrash(clientId) },
    })
    emit('changed')
  } else if (result.reason) {
    toast.error(errorMessage(result.reason, 'bookorbitpp.notebook.journal.errors.trash'))
  }
}

async function handleRetry(clientId: string) {
  const result = await journal.retry(clientId)
  if (result.ok) {
    toast.success(t('bookorbitpp.notebook.journal.created'))
    emit('changed')
  } else if (result.reason) {
    toast.error(errorMessage(result.reason, 'bookorbitpp.notebook.journal.errors.create'))
  }
}

function handleDiscard(clientId: string) {
  journal.discard(clientId)
}

async function handleRestore(clientId: string) {
  const result = await journal.restore(clientId)
  if (result.ok) {
    toast.success(t('bookorbitpp.notebook.journal.restored'))
    emit('changed')
  } else {
    toast.error(errorMessage(result.reason, 'bookorbitpp.notebook.journal.errors.restore'))
  }
}

function handleAskPurge(clientId: string) {
  purgeTarget.value = clientId
}

function handleCancelPurge() {
  if (!purging.value) purgeTarget.value = null
}

async function handleConfirmPurge() {
  const clientId = purgeTarget.value
  if (!clientId) return
  purging.value = true
  const result = await journal.purge(clientId)
  purging.value = false
  purgeTarget.value = null
  if (result.ok) toast.success(t('bookorbitpp.notebook.journal.purged'))
  else toast.error(errorMessage(result.reason, 'bookorbitpp.notebook.journal.errors.purge'))
}

function handleOpenTrash() {
  showTrash.value = true
  if (!journal.trashedLoaded.value) void journal.loadTrashed()
}

function handleCloseTrash() {
  showTrash.value = false
}

function handleShowMore() {
  visible.value += PAGE
}

function handleRetryLoad() {
  void journal.load()
}

function handleRetryTrash() {
  void journal.loadTrashed()
}
</script>

<template>
  <section class="flex min-w-0 flex-col gap-3" data-testid="book-journal">
    <template v-if="!showTrash">
      <div class="rounded-xl border border-border bg-card p-3 sm:p-4">
        <h2 class="mb-2 flex items-center gap-2 text-sm font-semibold text-foreground">
          <NotebookPen :size="15" class="text-primary" aria-hidden="true" />
          {{ t('bookorbitpp.notebook.journal.newEntry') }}
        </h2>
        <JournalComposer ref="composer" :submit-label="t('bookorbitpp.notebook.journal.add')" id-prefix="journal-new" @submit="handleCreate" />
      </div>

      <div class="flex items-center gap-2">
        <h2 class="text-sm font-semibold text-foreground">{{ t('bookorbitpp.notebook.journal.heading', { count: journal.count.value }) }}</h2>
        <Button variant="ghost" size="sm" class="ml-auto gap-1.5 text-muted-foreground" data-testid="journal-open-trash" @click="handleOpenTrash">
          <Trash2 :size="13" />
          {{ t('bookorbitpp.notebook.journal.showTrash') }}
        </Button>
      </div>

      <NotebookState v-if="journal.loading.value && journal.entries.value.length === 0" state="loading" />
      <NotebookState v-else-if="unavailable" state="unavailable" />
      <NotebookState v-else-if="journal.error.value && journal.entries.value.length === 0" state="error" @retry="handleRetryLoad" />
      <NotebookState
        v-else-if="journal.loaded.value && journal.entries.value.length === 0"
        state="empty"
        :icon="NotebookPen"
        :title="t('bookorbitpp.notebook.journal.emptyTitle')"
        :body="t('bookorbitpp.notebook.journal.emptyBody')"
      />
      <div v-else class="rounded-xl border border-border bg-card px-3 sm:px-4">
        <JournalEntryItem
          v-for="(entry, index) in shown"
          :key="entry.clientId"
          :entry="entry"
          :first="index === 0"
          :busy="journal.isBusy(entry.clientId)"
          :reader-location="readerFor(entry.cfi)"
          @update="handleUpdate"
          @trash="handleTrash"
          @retry="handleRetry"
          @discard="handleDiscard"
        />
        <div v-if="hiddenCount > 0" class="flex justify-center border-t border-border/50 py-3">
          <Button variant="outline" size="sm" @click="handleShowMore">{{
            t('bookorbitpp.notebook.journal.showMore', { count: hiddenCount })
          }}</Button>
        </div>
      </div>
    </template>

    <template v-else>
      <div class="flex items-center gap-2">
        <Button variant="ghost" size="sm" class="gap-1.5" data-testid="journal-close-trash" @click="handleCloseTrash">
          <ArrowLeft :size="13" class="rtl:rotate-180" />
          {{ t('bookorbitpp.notebook.journal.hideTrash') }}
        </Button>
        <h2 class="text-sm font-semibold text-foreground">{{ t('bookorbitpp.notebook.journal.trashHeading') }}</h2>
      </div>
      <NotebookState v-if="journal.trashedLoading.value && journal.trashed.value.length === 0" state="loading" />
      <NotebookState v-else-if="journal.trashedError.value" state="error" @retry="handleRetryTrash" />
      <NotebookState
        v-else-if="journal.trashedLoaded.value && journal.trashed.value.length === 0"
        state="empty"
        :icon="Trash2"
        :title="t('bookorbitpp.notebook.journal.trashEmpty')"
      />
      <div v-else class="rounded-xl border border-border bg-card px-3 sm:px-4">
        <JournalEntryItem
          v-for="(entry, index) in journal.trashed.value"
          :key="entry.clientId"
          :entry="entry"
          :first="index === 0"
          trashed
          :busy="journal.isBusy(entry.clientId)"
          @restore="handleRestore"
          @purge="handleAskPurge"
        />
      </div>
    </template>

    <ConfirmDialog
      :open="purgeTarget !== null"
      :title="t('bookorbitpp.notebook.trash.confirmTitle')"
      :description="t('bookorbitpp.notebook.trash.confirmBody')"
      :confirm-label="t('bookorbitpp.notebook.trash.deleteForever')"
      :busy="purging"
      @confirm="handleConfirmPurge"
      @cancel="handleCancelPurge"
    />
  </section>
</template>
