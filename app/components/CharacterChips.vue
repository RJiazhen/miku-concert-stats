<script setup lang="ts">
import { computed } from 'vue'
import { splitCharacterChips, splitCharacterChipsWithCounter } from '~~/shared/character-chips.ts'
import type { SongCharacterItem } from '~~/shared/characters.ts'
import { useCharacterNames } from '~/composables/useCharacterNames.ts'

const props = withDefaults(defineProps<{
  /**
   * Character chips with optional lead / 和声 roles. Prefer this over `names` when harmony
   * credits should render specially.
   */
  items?: readonly SongCharacterItem[]
  /** Base character names treated as lead when `items` is omitted. */
  names?: readonly string[]
  /** Chips kept inline while folded, i.e. on tablet widths. */
  limit?: number
  /**
   * Desktop width (`lg`+) cap on visible lead-chip slots including the `+N` counter button.
   * Up to this many lead chips show in full; when more exist, one slot is reserved for `+N`
   * and the rest fold into it. Leave undefined to keep the tablet-only fold.
   */
  desktopLimit?: number
  /**
   * `tablet` collapses the names past `limit` into `+N` only on tablet widths (`md`..`lg`), so
   * cramped tables stay readable; `never` prints them all and drops the counter, for page headers
   * and cards that have room to wrap at every width.
   */
  fold?: 'tablet' | 'never'
  /** `xs` for table cells, `sm` for page headers. */
  size?: 'xs' | 'sm'
  /** Text shown when no character matched, e.g. an em dash. */
  empty?: string
  /** Optional credit label before the lead chips, styled like the harmony group. */
  leadLabel?: string
}>(), { limit: 3, desktopLimit: undefined, fold: 'tablet', size: 'xs', empty: '—', leadLabel: undefined, items: undefined, names: undefined })

const { t } = useI18n()
const { localizeCharacter } = useCharacterNames()

/** Resolved chip list: structured items win; bare names become lead chips. */
const chips = computed<SongCharacterItem[]>(() => {
  if (props.items !== undefined) return [...props.items]
  return (props.names ?? []).map((name) => ({ name, role: 'lead' as const }))
})

/** Lead singers shown as ordinary chips. */
const leadChips = computed(() => chips.value.filter((item) => item.role === 'lead'))

/** Harmony singers after a vertical rule as `和声： …`. */
const harmonyChips = computed(() => chips.value.filter((item) => item.role === 'harmony'))

/** Lead names used for tablet and desktop folding. */
const leadNames = computed(() => leadChips.value.map((item) => item.name))

/** Tablet fold (`md`..`lg`): names past `limit` collapse into the tablet `+N`. */
const tabletSplit = computed(() => props.fold === 'never'
  ? { visible: [...leadNames.value], hidden: [] }
  : splitCharacterChips(leadNames.value, props.limit))

/** Desktop fold (`lg`+): names past `desktopLimit` stay inline while `desktopLimit - 1` fit. */
const desktopSplit = computed(() => {
  if (props.fold === 'never' || props.desktopLimit === undefined) return null
  return splitCharacterChipsWithCounter(leadNames.value, props.desktopLimit)
})

/** Tablet `+N` count for folded lead chips only. */
const tabletHiddenCount = computed(() => tabletSplit.value.hidden.length)

/** Desktop `+N` count for folded lead chips only. */
const desktopHidden = computed(() => desktopSplit.value?.hidden ?? [])
const desktopHiddenCount = computed(() => desktopHidden.value.length)

/** Responsive visibility class for one lead chip across phone, tablet, and desktop widths. */
const chipVisibilityClass = (index: number): string => {
  const hiddenTablet = index >= tabletSplit.value.visible.length
  const hiddenDesktop = desktopSplit.value !== null && index >= desktopSplit.value.visible.length
  if (hiddenTablet && hiddenDesktop) return 'md:hidden'
  if (hiddenTablet) return 'md:hidden lg:inline'
  if (hiddenDesktop) return 'lg:hidden'
  return ''
}

const creditClass = computed(() => props.size === 'sm' ? 'text-xs text-muted' : 'text-[11px] text-muted')
</script>

<template>
  <span v-if="chips.length === 0 && empty" class="text-muted">{{ empty }}</span>
  <div
    v-else-if="chips.length > 0"
    class="flex flex-wrap items-center gap-1"
  >
    <span v-if="leadLabel && leadChips.length" :class="creditClass">{{ leadLabel }}</span>
    <CharacterChip
      v-for="(item, index) in leadChips"
      :key="`lead:${item.name}`"
      :name="item.name"
      :label="localizeCharacter(item.name)"
      :size="size"
      :class="chipVisibilityClass(index)"
    />
    <UTooltip
      v-if="tabletHiddenCount > 0"
      :content="{ side: 'top' }"
    >
      <UButton
        color="neutral"
        variant="subtle"
        size="xs"
        class="shrink-0 rounded border px-1 py-0.5 text-[11px] font-normal max-md:hidden lg:hidden"
        :label="`+${tabletHiddenCount}`"
      />
      <template #content>
        <div class="flex max-w-60 flex-wrap items-center gap-1">
          <CharacterChip
            v-for="name in tabletSplit.hidden"
            :key="name"
            :name="name"
            :label="localizeCharacter(name)"
            :size="size"
          />
        </div>
      </template>
    </UTooltip>
    <UTooltip
      v-if="desktopHiddenCount > 0"
      :content="{ side: 'top' }"
    >
      <UButton
        color="neutral"
        variant="subtle"
        size="xs"
        class="shrink-0 rounded border px-1 py-0.5 text-[11px] font-normal max-lg:hidden"
        :label="`+${desktopHiddenCount}`"
      />
      <template #content>
        <div class="flex max-w-60 flex-wrap items-center gap-1">
          <CharacterChip
            v-for="name in desktopHidden"
            :key="name"
            :name="name"
            :label="localizeCharacter(name)"
            :size="size"
          />
        </div>
      </template>
    </UTooltip>
    <template v-if="harmonyChips.length > 0">
      <span
        aria-hidden="true"
        class="mx-0.5 inline-block w-px shrink-0 self-stretch bg-default opacity-50"
        :class="size === 'sm' ? 'min-h-4' : 'min-h-3.5'"
      />
      <span
        class="inline-flex flex-wrap items-center gap-1"
        :class="creditClass"
      >
        <span>{{ t('characters.harmonyLabel') }}</span>
        <CharacterChip
          v-for="item in harmonyChips"
          :key="`harmony:${item.name}`"
          :name="item.name"
          :label="localizeCharacter(item.name)"
          :size="size"
        />
      </span>
    </template>
  </div>
</template>
