<script setup lang="ts">
import { computed } from 'vue'
import { splitCharacterChips } from '~~/shared/character-chips.ts'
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
}>(), { limit: 3, fold: 'tablet', size: 'xs', empty: '—', leadLabel: undefined, items: undefined, names: undefined })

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

/** Lead names used for tablet fold; the 和声 group stays intact beside them. */
const split = computed(() => splitCharacterChips(leadChips.value.map((item) => item.name), props.limit))

/** Lead names hidden on tablet only. */
const folded = computed(() => new Set(props.fold === 'never' ? [] : split.value.hidden))

/** `+N` count for folded lead chips only. */
const hiddenCount = computed(() => props.fold === 'never' ? 0 : split.value.hidden.length)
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
      v-for="item in leadChips"
      :key="`lead:${item.name}`"
      :name="item.name"
      :label="localizeCharacter(item.name)"
      :size="size"
      :class="folded.has(item.name) ? 'md:hidden lg:inline' : ''"
    />
    <UTooltip
      v-if="hiddenCount > 0"
      :content="{ side: 'top' }"
    >
      <UButton
        color="neutral"
        variant="subtle"
        size="xs"
        class="shrink-0 rounded border px-1 py-0.5 text-[11px] font-normal max-md:hidden lg:hidden"
        :label="`+${hiddenCount}`"
      />
      <template #content>
        <div class="flex max-w-60 flex-wrap items-center gap-1">
          <CharacterChip
            v-for="name in split.hidden"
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
