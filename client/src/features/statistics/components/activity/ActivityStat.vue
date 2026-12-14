<script setup lang="ts">
defineProps<{
  label: string
  value: string
}>()
</script>

<template>
  <div class="min-w-0 rounded-md border px-3 py-2">
    <dt class="truncate text-xs text-muted-foreground">{{ label }}</dt>
    <dd class="truncate text-base font-semibold text-foreground tabular-nums">{{ value }}</dd>
  </div>
</template>
