<script setup lang="ts">
const route = useRoute()
// Perguntar é o produto; o resto serve para alimentar e cuidar da base
const isActive = (to: string) => to === '/' ? route.path === '/' : route.path.startsWith(to)
const spring = { type: 'spring', stiffness: 420, damping: 34 } as const
// pendências nos ícones do menu
const { data: counts, refresh: refreshCounts } = useFetch<{ review: number, irrelevant: number, drafts: number }>('/api/counts', { server: false, default: () => ({ review: 0, irrelevant: 0, drafts: 0 }) })
onAppEvent(['item.updated', 'job.done', 'wiki.changed', 'wiki.done', 'classify.done', 'correction.reviewed'], debounce(() => refreshCounts(), 600))
const badge = (to: string) => to === '/review' ? counts.value.review : to === '/wiki' ? counts.value.drafts : to === '/corrections' ? (counts.value as any).proposals ?? 0 : 0
const manage = [
  { label: 'Capturar', to: '/capture', icon: 'i-lucide-inbox' },
  { label: 'Revisar', to: '/review', icon: 'i-lucide-list-checks' },
  { label: 'Wiki', to: '/wiki', icon: 'i-lucide-book-open' },
  { label: 'Correções', to: '/corrections', icon: 'i-lucide-spell-check' },
  { label: 'Pessoas', to: '/people', icon: 'i-lucide-users' },
  { label: 'IA', to: '/ai', icon: 'i-lucide-gauge' },
]
</script>

<template>
  <UApp :toaster="{ position: 'bottom-right' }">
    <MotionConfig reduced-motion="user">
    <UHeader title="Vision" to="/" :toggle="false">
      <template #title>
        <span class="flex items-center gap-2 font-semibold">
          <UIcon name="i-lucide-scan-eye" class="size-5 text-primary" /> Vision
        </span>
      </template>
      <NuxtLink to="/" class="group relative flex items-center gap-2 rounded-full px-4 py-1.5 text-sm font-medium transition-colors duration-300"
        :class="isActive('/') ? 'text-primary' : 'text-muted hover:text-highlighted'">
        <Motion v-if="isActive('/')" layout-id="nav-pill" :transition="spring" class="absolute inset-0 rounded-full bg-primary/10 ring-1 ring-primary/30" />
        <UIcon name="i-lucide-message-circle-question" class="relative size-4 transition-transform duration-300 group-hover:-rotate-12" /><span class="relative">Perguntar</span>
      </NuxtLink>
      <template #right>
        <nav class="hidden md:flex items-center gap-0.5 me-2 pe-3 border-e border-default" aria-label="Gerenciar a base">
          <UTooltip v-for="l in manage" :key="l.to" :text="l.label" :content="{ side: 'bottom' }">
            <NuxtLink :to="l.to" class="relative flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm transition-colors"
              :class="isActive(l.to) ? 'text-highlighted' : 'text-dimmed hover:text-default'">
              <Motion v-if="isActive(l.to)" layout-id="nav-pill" :transition="spring" class="absolute inset-0 rounded-lg bg-elevated ring-1 ring-default" />
              <UIcon :name="l.icon" class="relative size-4" /><span class="relative hidden xl:inline">{{ l.label }}</span>
              <Transition enter-from-class="scale-0" leave-to-class="scale-0" enter-active-class="transition duration-300 ease-[var(--ease-spring)]" leave-active-class="transition duration-200">
                <span v-if="badge(l.to)" :key="badge(l.to)" class="absolute -top-0.5 start-5 xl:relative xl:top-0 xl:start-0 xl:ms-0.5 grid min-w-4 h-4 ring-2 ring-[var(--ui-bg)] xl:ring-0 place-items-center rounded-full bg-primary px-1 text-[10px] font-semibold tabular-nums text-inverted">{{ badge(l.to) > 99 ? '99+' : badge(l.to) }}</span>
              </Transition>
            </NuxtLink>
          </UTooltip>
        </nav>
        <UDropdownMenu class="md:hidden" :items="manage.map(l => ({ label: l.label, icon: l.icon, to: l.to }))">
          <UButton color="neutral" variant="ghost" icon="i-lucide-layout-grid" aria-label="Gerenciar" />
        </UDropdownMenu>
        <ClientOnly><ActivityButton /></ClientOnly>
        <UColorModeButton />
      </template>
    </UHeader>
    <UMain>
      <UContainer class="py-6 transition-[max-width] duration-500" :class="route.path === '/' || route.path.startsWith('/e/') || route.path === '/review' ? 'max-w-6xl' : route.path.startsWith('/wiki') && route.path !== '/wiki/review' ? 'max-w-7xl' : 'max-w-4xl'">
        <NuxtPage />
      </UContainer>
    </UMain>
    <SourcePanel />
    <CorrectModal />
    </MotionConfig>
  </UApp>
</template>
