<script setup lang="ts">
// Rota-pai da wiki: a lateral fica montada; só o documento troca (a fila de revisão ocupa a tela toda).
const route = useRoute()
const full = computed(() => route.path === '/wiki/review')
</script>

<template>
  <NuxtPage v-if="full" />
  <WikiShell v-else>
    <NuxtPage :transition="{ name: 'doc', mode: 'out-in' }" />
  </WikiShell>
</template>
