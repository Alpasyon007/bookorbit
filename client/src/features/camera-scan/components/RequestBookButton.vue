<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { BookPlus } from '@lucide/vue'
import { Permission } from '@bookorbit/types'
import { Button } from '@/components/ui/button'
import { usePermissions } from '@/features/auth/composables/usePermissions'
import { useBookRequestVisibility } from '@/features/book-requests/composables/useBookRequestVisibility'
import { requestPrefillRoute } from '../lib/scanRoutes'

const props = defineProps<{ title?: string | null; author?: string | null; isbn?: string | null; label?: string }>()

const { t } = useI18n()
const { hasPermission } = usePermissions()
const { showBookRequests } = useBookRequestVisibility()

// Hidden rather than refused: without the permission the Requests page would turn them away anyway.
const canRequest = computed(() => hasPermission(Permission.BookRequestAccess) && showBookRequests.value)
const to = computed(() => requestPrefillRoute({ title: props.title, author: props.author, isbn: props.isbn }))
</script>

<template>
  <Button v-if="canRequest" size="sm" as-child>
    <RouterLink :to="to">
      <BookPlus aria-hidden="true" />
      {{ label ?? t('bookorbitpp.cameraScan.request.button') }}
    </RouterLink>
  </Button>
</template>
