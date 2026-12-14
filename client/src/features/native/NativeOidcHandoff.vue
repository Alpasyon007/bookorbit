<script setup lang="ts">
import { onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { Smartphone } from '@lucide/vue'
import { buttonVariants } from '@/components/ui/button'
import { canResumeWithoutTap, oidcAppHandoffUrl } from './oidcHandoff'

const { t } = useI18n()
const href = oidcAppHandoffUrl()
const linkClass = buttonVariants({ variant: 'default', size: 'lg' })

onMounted(() => {
  if (href && canResumeWithoutTap()) window.location.replace(href)
})
</script>

<template>
  <div v-if="href" class="mt-[1.125rem] flex flex-col items-center gap-3 text-center" data-testid="oidc-app-handoff">
    <p class="text-sm text-muted-foreground">{{ t('bookorbitpp.native.oidcHandoff.body') }}</p>
    <a :href="href" :class="linkClass">
      <Smartphone aria-hidden="true" />
      {{ t('bookorbitpp.native.oidcHandoff.continue') }}
    </a>
  </div>
</template>
