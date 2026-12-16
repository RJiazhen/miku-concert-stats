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
      class="tour-adjacent-nav__link group flex min-w-0 items-center gap-3 rounded-xl border border-default/70 bg-elevated/30 px-4 py-3.5 transition-all hover:border-primary/50 hover:bg-elevated focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary sm:gap-4"
    >
      <span
        class="flex size-9 shrink-0 items-center justify-center rounded-full bg-default/60 text-muted transition-colors group-hover:bg-primary/10 group-hover:text-primary"
      >
        <UIcon
          name="i-lucide-chevron-left"
          class="size-4 transition-transform group-hover:-translate-x-0.5"
        />
      </span>
      <span class="min-w-0 flex-1">
        <span
          v-if="props.previous.dates"
          class="block text-xs font-medium tracking-wide text-primary tabular-nums"
        >
          {{ props.previous.dates }}
        </span>
        <span class="mt-0.5 block text-sm font-medium text-highlighted break-words">
          {{ props.previous.name }}
        </span>
      </span>
    </NuxtLink>
    <div v-else class="hidden sm:block" aria-hidden="true" />

    <NuxtLink
      v-if="props.next"
      :to="neighborTo(props.next.id)"
      class="tour-adjacent-nav__link group flex min-w-0 items-center justify-end gap-3 rounded-xl border border-default/70 bg-elevated/30 px-4 py-3.5 text-end transition-all hover:border-primary/50 hover:bg-elevated focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary sm:gap-4"
    >
      <span class="min-w-0 flex-1">
        <span
          v-if="props.next.dates"
          class="block text-xs font-medium tracking-wide text-primary tabular-nums"
        >
          {{ props.next.dates }}
        </span>
        <span class="mt-0.5 block text-sm font-medium text-highlighted break-words">
          {{ props.next.name }}
        </span>
      </span>
      <span
        class="flex size-9 shrink-0 items-center justify-center rounded-full bg-default/60 text-muted transition-colors group-hover:bg-primary/10 group-hover:text-primary"
      >
        <UIcon
          name="i-lucide-chevron-right"
          class="size-4 transition-transform group-hover:translate-x-0.5"
        />
      </span>
    </NuxtLink>
  </nav>
</template>
