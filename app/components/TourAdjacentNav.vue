<script setup lang="ts">
import { tourPath, type TourAdjacentScope, type TourNeighbor } from '~~/shared/tours.ts'
import { useLocale } from '~/composables/useLocale.ts'

const props = defineProps<{
  previous: TourNeighbor | null
  next: TourNeighbor | null
  /** When `series`, neighbor links keep `?nav=series` so the scope persists. */
  scope?: TourAdjacentScope
}>()

const { t } = useLocale()

/** Builds a neighbor href that preserves series-nav when active. */
const neighborTo = (id: string): string =>
  tourPath(id, props.scope === 'series' ? { nav: 'series' } : undefined)
</script>

<template>
  <nav
    v-if="props.previous || props.next"
    class="tour-adjacent-nav grid gap-3 border-t border-default pt-6 sm:grid-cols-2 sm:gap-4"
    :aria-label="`${t('tour.previous')} / ${t('tour.next')}`"
  >
    <NuxtLink
      v-if="props.previous"
      :to="neighborTo(props.previous.id)"
      class="tour-adjacent-nav__link group flex min-w-0 items-start gap-3 rounded-md border border-default bg-elevated/40 px-3 py-3 transition-colors hover:border-muted hover:bg-elevated focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary sm:px-4"
    >
      <UIcon
        name="i-lucide-chevron-left"
        class="mt-0.5 size-5 shrink-0 text-muted transition-transform group-hover:-translate-x-0.5"
      />
      <span class="min-w-0 space-y-1">
        <span class="block text-xs text-muted">{{ t('tour.previous') }}</span>
        <span class="block text-sm font-medium text-highlighted break-words">{{ props.previous.name }}</span>
      </span>
    </NuxtLink>
    <div v-else class="hidden sm:block" aria-hidden="true" />

    <NuxtLink
      v-if="props.next"
      :to="neighborTo(props.next.id)"
      class="tour-adjacent-nav__link group flex min-w-0 items-start justify-end gap-3 rounded-md border border-default bg-elevated/40 px-3 py-3 text-end transition-colors hover:border-muted hover:bg-elevated focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary sm:px-4"
    >
      <span class="min-w-0 space-y-1">
        <span class="block text-xs text-muted">{{ t('tour.next') }}</span>
        <span class="block text-sm font-medium text-highlighted break-words">{{ props.next.name }}</span>
      </span>
      <UIcon
        name="i-lucide-chevron-right"
        class="mt-0.5 size-5 shrink-0 text-muted transition-transform group-hover:translate-x-0.5"
      />
    </NuxtLink>
  </nav>
</template>
