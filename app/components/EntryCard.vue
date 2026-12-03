<script setup lang="ts">
defineProps<{ e: { id: string, type?: string, title?: string, source?: string, tags: string[], topics?: string[], created_at: string, preview?: string, headline?: string, extracted?: boolean } }>()
</script>

<template>
  <NuxtLink :to="`/e/${e.id.replace(/\.x$/, '')}`" class="block">
    <UCard variant="outline" class="hover:ring-primary/50 transition" :ui="{ body: 'p-4 sm:p-4' }">
      <div class="flex flex-wrap items-center gap-2 text-xs text-muted">
        <UIcon :name="sourceMeta[e.source ?? '']?.icon ?? 'i-lucide-file-text'" class="size-4" />
        <span>{{ fmtDate(e.created_at) }}</span>
        <UBadge v-if="e.type === 'extraction'" label="extração IA" color="primary" variant="soft" size="sm" icon="i-lucide-sparkles" />
        <UBadge v-else-if="e.extracted" color="primary" variant="soft" size="sm" icon="i-lucide-sparkles" />
        <UBadge v-for="t in new Set([...(e.tags ?? []), ...(e.topics ?? [])])" :key="t" :label="t" color="neutral" variant="subtle" size="sm" />
      </div>
      <p v-if="e.title" class="mt-1 font-medium text-highlighted">{{ e.title }}</p>
      <p v-if="e.headline" class="mt-1 text-sm whitespace-pre-wrap" v-html="highlight(e.headline)" />
      <p v-else class="mt-1 text-sm text-toned line-clamp-3 whitespace-pre-wrap">{{ e.preview }}</p>
    </UCard>
  </NuxtLink>
</template>
