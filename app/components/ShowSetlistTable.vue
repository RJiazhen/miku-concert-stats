<script setup lang="ts">
import type { SetlistShare } from '~/utils/setlist-image.ts'
import { buildSetlistExportTracks, outputSetlist } from '~/utils/setlist-image.ts'
import { computed, ref } from 'vue'
import type { TableColumn } from '@nuxt/ui'
import { describeSetlistProgrammes, encoreNodeRows, formatSetlistNumber, groupSlotCredits, medleyRemarkSpans, setlistRowKey, derivedItemSongIds, curatedMedleyTitle, type ShowSetlistPrintItem, type ShowSetlistPrintRow, type SetlistProgrammeRow } from '~~/shared/performance-setlists.ts'
import { performanceDateLabel, performanceStatusOf } from '~~/shared/performance-date-label.ts'
import type { Catalog, PerformanceShowSetlistItemRow, PerformanceShowSetlistRow } from '~~/shared/types.ts'
import { songCharacterItems } from '~/composables/useCharacters.ts'
import type { SongCharacterItem } from '~~/shared/characters.ts'
import { useSongLookup } from '~/composables/useSongLookup.ts'
import { alternateChoirs } from '~~/shared/ensemble-names.ts'
import { useLocale } from '~/composables/useLocale.ts'
import { isVocaloidSong, songCategoryLabel } from '~~/shared/repertoire.ts'
import { parseNoteSelectors } from '~~/shared/setlist-slots.ts'
import { setlistRemarkLines, splitMedleyRemark, localizeSetlistRemark, normalizeSetlistRemark, parseSetlistRemarks } from '~~/shared/setlist-remarks.ts'
import { producerNamesFor } from '~~/shared/producer-options.ts'
import { producerPath } from '~~/shared/producers.ts'
import rawRemarks from '~~/data/setlist-remarks.json'

const props = defineProps<{
  share: SetlistShare
  ensembles?: { id: number, city: string, orchestra?: string, choir?: string | null }[]
  catalog: Catalog
  /** Rows to print; a merged 演出 table passes every 场次 that played each row. */
  rows: ShowSetlistPrintRow[]
  /** Every 场次 of the 演出 in calendar order; only passed for a merged table. */
  shows?: PerformanceShowSetlistRow[]
  /** Section heading, e.g. `合并歌单` or one 场次 label. */
  title: string
  /** Small text right after the heading, e.g. `每场 22 首`. */
  count?: string | null
  /** One-line explanation under the heading. */
  note?: string | null
}>()

const { songById, songName, songHref } = useSongLookup()
const { locale, t } = useLocale()
const remarkTranslations = parseSetlistRemarks(rawRemarks)

/** One table row: a single song or a medley part of a printed 序号. */
type SetlistTableRow = {
  /** 序号 shared by every alternative at this slot. */
  position: number
  /** Plain numeric programme ordinal, printed once per group, e.g. `3`, `10`, `16`. */
  programmeNumber: string
  /** Display-only zero-padded programme number, e.g. `03`, `10`, `16`. */
  displayNumber: string
  /** Real programme metadata from this row's own medleyPart data. */
  programme: SetlistProgrammeRow
  replacement: boolean
  /** Whether this row owns the merged 序号 cell. */
  startsProgramme: boolean
  /** Whether this row is the first visual row of a medley part. */
  startsPart: boolean
  /** Whether this row is the last visual row of its programme group. */
  endsProgramme: boolean
  /** Whether the printed alternative itself carries medleyPart data. */
  medleyPart: boolean
  /** Group-internal order of this medley part, 1-based. */
  part: number
  /** Accessible label of the medley part, e.g. `第 2 首`. */
  partLabel: string | null
  /** Compact medley tag printed next to the spanning 序号, only on the group's first row. */
  medleyTag: string | null
  producers: string[]
  /** Displayed 备注 lines in the active locale. */
  remarks: string[]
  /** `rowspan` of this row's 备注 cell after merging repeated medley remarks. */
  remarkRowSpan: number
  /** Whether this row prints the 备注 cell; false when an earlier medley row's span covers it. */
  startsRemark: boolean
  /** The printed alternative, with the 場次 that played it. */
  entry: ShowSetlistPrintItem
  credits: ShowSetlistPrintItem[]
  choirGroup: ReturnType<typeof alternateChoirs>
  singers: ShowSetlistPrintItem[]
  /** Encore segment of the row: 0 in the main programme, 1 or 2 in an encore. */
  encore: number
  /** Whether this row starts an encore segment and therefore prints the encore node. */
  encoreNode: boolean
}

/** The part of a `UTable` cell the span callbacks read. */
type SetlistCell = { row: { original: SetlistTableRow } }

/** The part of a `UTable` row its own class callback reads. */
type SetlistRow = { original: SetlistTableRow }

/**
 * Flattens the printed rows into one table row per song or medley.
 * A slot of alternatives becomes several rows with the same `position`, so the 序号 cell can
 * span them and the numbering stays equal to the song count of one 場次.
 * Programme and medley metadata always come from each printed row's own `medleyPart` entries,
 * never from an assumed shared medley length across shows.
 */
const data = computed<SetlistTableRow[]>(() => {
  const programmes = describeSetlistProgrammes(props.rows)
  const rows = props.rows.flatMap((row, rowIndex) => {
    const groups = groupSlotCredits(row)
    const programme = programmes[rowIndex]!
    // The first medley alternative in the row owns the `#n` badge even when a non-medley
    // replacement alternative for another show occupies an earlier group on the same printed row.
    const firstMedleyIndex = groups.findIndex((credits) => credits[0]?.item.medleyPart !== undefined)
    return groups.map((credits, index) => {
      const entry = credits[0]!
      const sameVocals = credits.every(({ item }) => setlistRowKey(item) === setlistRowKey(entry.item))
      const startsProgramme = programme.startsGroup && index === 0
      const medleyPart = entry.item.medleyPart !== undefined
      // Only the first medley alternative of a medley part prints its `#n` badge.
      const startsPart = programme.startsPart && medleyPart && index === firstMedleyIndex
      return {
        position: row.position,
        programmeNumber: programme.number,
        displayNumber: formatSetlistNumber(programme.number),
        programme,
        replacement: row.items.some(({ item }) =>
          item.song_id !== entry.item.song_id || item.medley_id !== entry.item.medley_id),
        startsProgramme,
        startsPart,
        endsProgramme: programme.endsGroup && index === groups.length - 1,
        medleyPart,
        part: programme.part,
        partLabel: medleyPart ? t('setlist.medleyPartLabel', { n: programme.part }) : null,
        medleyTag: startsProgramme && programme.medley ? t('setlist.medleyTag') : null,
        producers: producersOf(entry.item),
        remarks: remarksOf(credits),
        remarkRowSpan: 1,
        startsRemark: true,
        entry,
        credits,
        choirGroup: alternateChoirs(credits.map(({ item }) => item.liveVocals)),
        singers: sameVocals ? [entry] : credits,
      }
    })
  })
  const spans = medleyRemarkSpans(rows.map((row) => ({
    medleyPart: row.entry.item.medleyPart !== undefined,
    programmeNumber: row.programme.number,
    medleyId: row.entry.item.medleyPart?.id ?? null,
    remarks: row.remarks,
  })))
  // The encore node sits on the first row of each encore segment, so the programme
  // reads as main part, encore, and a second encore when the source records one.
  const encore = rows.map((row) => Math.max(0, ...row.credits.map((credit) => credit.item.encore)))
  const encoreNodes = encoreNodeRows(encore)
  return rows.map((row, index) => ({
    ...row,
    remarkRowSpan: spans[index]!.rowSpan,
    startsRemark: spans[index]!.starts,
    encore: encore[index]!,
    encoreNode: encoreNodes[index]!,
  }))
})

/** `rowspan` of the 序号 cell: the whole printed group on its first row, 1 elsewhere. */
const positionRowSpan = (cell: SetlistCell): string =>
  cell.row.original.startsProgramme ? String(cell.row.original.programme.rowSpan) : '1'

/** Hides the 序号 cell of an absorbed row, whose space the slot's `rowspan` already covers. */
const positionCellClass = (cell: SetlistCell): string => {
  if (!cell.row.original.startsProgramme) return 'hidden'
  return 'align-top font-mono tabular-nums text-muted'
}

/** `rowspan` of the 备注 cell: consecutive medley rows with the same wording on the first, 1 elsewhere. */
const noteRowSpan = (cell: SetlistCell): string =>
  cell.row.original.startsRemark ? String(cell.row.original.remarkRowSpan) : '1'

/** Hides the 备注 cell of an absorbed medley row, whose space the first row's `rowspan` covers. */
const noteCellClass = (cell: SetlistCell): string => {
  if (!cell.row.original.startsRemark) return 'hidden'
  return 'w-56 min-w-56 max-w-56 align-top whitespace-normal break-words pe-5'
}

/**
 * Whether a printed row belongs to a medley programme group, including a one-song alternative
 * whose own item has no `medleyPart` or a legacy row pointing at a `medley_id`.
 */
const belongsToMedley = (row: Pick<SetlistTableRow, 'programme' | 'entry'>): boolean =>
  row.programme.medley || row.entry.item.medley_id !== null

/**
 * Tints every row of a medley programme group without extra frame lines.
 * Non-medley replacement rows keep their top outline.
 */
const rowClass = (row: SetlistRow): string => {
  const classes: string[] = []
  if (belongsToMedley(row.original)) classes.push('bg-miku-500/5 dark:bg-miku-500/10')
  else if (row.original.replacement) classes.push('border-t! border-t-miku-500/30')
  // The encore node separates the programme from the encore with a rule of its own.
  if (row.original.encoreNode) classes.push('border-t! border-t-miku-400/60')
  return classes.join(' ')
}

/**
 * Columns. A merged table puts the 场次 of each alternative inside 备注 instead of giving it a
 * column of its own, so the table stays the five columns a single 場次 table has.
 */
const columns = computed<TableColumn<SetlistTableRow>[]>(() => [
  {
    id: 'position',
    header: t('col.position'),
    meta: { rowspan: { td: positionRowSpan }, class: { th: 'w-14 align-top', td: positionCellClass } },
  },
  {
    id: 'song',
    header: t('col.song'),
    meta: { class: { th: 'align-top', td: 'align-top' } },
  },
  {
    id: 'producers',
    header: t('nav.producers'),
    meta: { class: { th: 'align-top', td: 'min-w-28 max-w-44 align-top whitespace-normal break-words text-muted' } },
  },
  {
    id: 'characters',
    header: t('col.characters'),
    meta: { class: { th: 'align-top', td: 'align-top' } },
  },
  {
    id: 'note',
    header: t('col.note'),
    // Fixed width so city-tab switches do not reflow the whole table.
    // Override UTable’s whitespace-nowrap and keep pe room so long remarks wrap, not clip.
    meta: {
      rowspan: { td: noteRowSpan },
      class: {
        th: 'w-56 min-w-56 max-w-56 pe-5 align-top',
        td: noteCellClass,
      },
    },
  },
])

/** Song ids of one printed item, with a medley expanded to its parts. */
const songIdsOf = (item: PerformanceShowSetlistItemRow): number[] => derivedItemSongIds(props.catalog, item)

/** Medley name when an item points at a medley instead of a single song. */
const medleyName = (item: PerformanceShowSetlistItemRow): string | null => {
  if (item.medley_id === null) return null
  return props.catalog.medleys.find((row) => row.id === item.medley_id)?.name ?? t('setlist.medley', { id: item.medley_id })
}

/** Collect distinct credits in song order, including each medley part's fallback credits. */
const producersOf = (item: PerformanceShowSetlistItemRow): string[] => {
  const names = new Set<string>()
  for (const id of songIdsOf(item)) {
    const song = songById(id)
    if (song) for (const name of producerNamesFor(song)) names.add(name)
  }
  return [...names]
}

/** 演出角色 for one printed item, merged without duplicates; lead wins over 和声. */
const originalCharactersOf = (item: PerformanceShowSetlistItemRow): SongCharacterItem[] => {
  const byName = new Map<string, SongCharacterItem>()
  for (const songId of songIdsOf(item)) {
    const song = songById(songId)
    if (song === null) continue
    for (const chip of songCharacterItems(song)) {
      const previous = byName.get(chip.name)
      if (!previous || (previous.role === 'harmony' && chip.role === 'lead')) byName.set(chip.name, chip)
    }
  }
  return [...byName.values()]
}

/// Show the recorded lead singers as context only, never as live credits.
const originalLeadsOf = (item: PerformanceShowSetlistItemRow) =>
  originalCharactersOf(item).filter((chip) => chip.role === 'lead')

/** 备注 cell of one printed item: the repertoire category for a non-VOCALOID row, `—` otherwise. */
const noteOf = (item: PerformanceShowSetlistItemRow): string => {
  const labels = new Set<string>()
  for (const songId of songIdsOf(item)) {
    const song = songById(songId)
    if (song === null || isVocaloidSong(song)) continue
    labels.add(songCategoryLabel(song.category, t))
  }
  return labels.size === 0 ? '—' : [...labels].join('、')
}

/** `M/D` of a stored date; the year is already on the page. */
const monthDay = (date: string): string => `${Number(date.slice(5, 7))}/${Number(date.slice(8, 10))}`

/** Compact 场次 label for a cell, e.g. `8/11 日场`; the year is already on the page. */
const shortShowLabel = (show: PerformanceShowSetlistRow): string => {
  const date = show.date
  const label = date === null
    ? performanceDateLabel(null, t, {
        status: performanceStatusOf(props.catalog.performanceStatus, show.performance_id),
      })
    : monthDay(date)
  if (date !== null && dateCount(date) === 1) return label
  if (show.half === 'morning') return `${label} ${t('common.morningShow')}`
  if (show.half === 'day') return `${label} ${t('common.dayShow')}`
  if (show.half === 'night') return `${label} ${t('common.nightShow')}`
  return label
}

/** 场次 of the whole 演出 that share one half. */
const halfCount = (half: 'morning' | 'day' | 'night'): number => (props.shows ?? []).filter((show) => show.half === half).length

/** 场次 of the whole 演出 that share one date. */
const dateCount = (date: string): number => (props.shows ?? []).filter((show) => show.date === date).length

/**
 * 场次 of one alternative: empty when every 場次 played it, a compressed `仅日场` / `仅夜场` /
 * `仅 8/11` when it covers that whole half or day, otherwise the shows that played it.
 */
const showScopeOf = (item: ShowSetlistPrintItem): string => {
  const played = item.shows ?? []
  const all = props.shows ?? []
  if (played.length === 0 || played.length >= all.length) return ''
  const first = played[0]
  if (first === undefined) return ''
  const dates = new Set(played.map((show) => show.date))
  if (dates.size === 1 && first.date !== null && played.length === dateCount(first.date)) {
    return t('setlist.onlyDate', { date: monthDay(first.date) })
  }
  const halves = new Set(played.map((show) => show.half))
  if (
    halves.size === 1 &&
    first.half !== null &&
    played.length === halfCount(first.half) &&
    played.every((show) => show.date === null || dateCount(show.date) > 1)
  ) {
    if (first.half === 'morning') return t('setlist.onlyMorning')
    return first.half === 'day' ? t('setlist.onlyDay') : t('setlist.onlyNight')
  }
  return t('setlist.onlyShows', { shows: played.map(shortShowLabel).join(t('setlist.join')) })
}

/**
 * Song-specific remark for the 备注 cell, in the active language.
 * Drops fragments that only name a 场次 (those already appear as 仅日场 / 仅 8/11) and a bare
 * wiki footnote marker. A curated medley's dedicated title comes from its medley object and is
 * printed only on the group's first part; legacy notes keep their embedded title handling.
 * A fragment with no translation keeps its stored text.
 */
const songRemarks = (item: PerformanceShowSetlistItemRow): string[] => {
  const { titles, details } = splitMedleyRemark(item.notes)
  const medleyPart = item.medleyPart
  const dedicatedTitle = medleyPart === undefined ? null : curatedMedleyTitle(props.catalog, medleyPart)
  const shownTitles =
    dedicatedTitle !== null
      ? [dedicatedTitle]
      : medleyPart === undefined || medleyPart.position === 1
        ? titles
        : []
  return [...shownTitles, ...details]
    .filter((segment) => segment !== '※' && (Object.hasOwn(remarkTranslations, segment) || parseNoteSelectors(segment).length === 0))
    .map((segment) => {
      // Medley titles are stored without the source `メドレー：` prefix; existing remark rows
      // keep the prefix, so fall back to it when a dedicated title has no bare-name row.
      const key = Object.hasOwn(remarkTranslations, segment) ? segment : `メドレー：${segment}`
      const localized = Object.hasOwn(remarkTranslations, key) ? localizeSetlistRemark(remarkTranslations, key, locale.value) : segment
      return normalizeSetlistRemark(localized)
    })
    .filter((segment) => segment !== '')
}

/** Prefer the curated rotation label over dates inferred from show choices, normalized alike. */
const rotationLabel = (item: ShowSetlistPrintItem): string =>
  normalizeSetlistRemark(item.whenDisplay || showScopeOf(item))

const remarksOf = (credits: ShowSetlistPrintItem[]): string[] => {
  const played = new Set(credits.flatMap((credit) => credit.shows?.map((show) => show.show_key) ?? []))
  const coversAll = !!props.shows?.length && props.shows.every((show) => played.has(show.show_key))
  return setlistRemarkLines(credits.map((credit) => {
    const category = noteOf(credit.item)
    const details = songRemarks(credit.item)
    if (category !== '—') details.unshift(category)
    return { scope: rotationLabel(credit), details }
  }), coversAll)
}

const pendingAction = ref<'download' | 'share' | null>(null)
const toast = useToast()
const { titleView } = useSongTitle()

/** Snapshot the printed slots before loading the poster so tab changes cannot mix programmes. */
async function exportImage(action: 'download' | 'share') {
  if (pendingAction.value) return
  pendingAction.value = action
  try {
    const rows = buildSetlistExportTracks(props.rows, {
      medleyTag: t('setlist.medleyTag'),
      rotationOf: (credit) => rotationLabel(credit),
      songsOf: ({ item }) => songIdsOf(item).map((id) => {
        const song = songById(id)
        const original = item.performed_title ?? songName(id).trim()
        const title = item.performed_title ?? titleView(id, original).primary
        return {
          title,
          original: original === title ? '' : original,
          producers: song ? producerNamesFor(song).join(' / ') : '',
        }
      }),
    })
    const label = props.shows ? props.share.cityCounts : props.title
    const first = props.shows?.[0]
    const count = first && props.shows?.every(show => show.item_count === first.item_count)
      ? t('common.songs', { n: first.item_count })
      : props.count
    const heading = [label, count].filter(Boolean).join('  ·  ')
    const result = await outputSetlist(props.share, heading, rows, action)
    if (result === 'fallback') toast.add({ title: t('tour.shareFallback'), color: 'info' })
  } catch {
    toast.add({ title: t('tour.exportFailed'), color: 'error' })
  } finally {
    pendingAction.value = null
  }
}
</script>

<template>
  <TableSection
    :title="title"
    :count="count ?? null"
    :note="note ?? null"
    :fill="false"
    :data="data"
    :columns="columns"
    :meta="{ class: { tr: rowClass } }"
  >
    <template v-if="data.length" #actions>
      <UButton
        icon="i-lucide-image-down"
        size="sm"
        variant="soft"
        :loading="pendingAction === 'download'"
        :disabled="pendingAction !== null"
        @click="exportImage('download')"
      >
        {{ t('tour.exportSetlist') }}
      </UButton>
      <UButton
        icon="i-lucide-share-2"
        size="sm"
        variant="soft"
        :loading="pendingAction === 'share'"
        :disabled="pendingAction !== null"
        @click="exportImage('share')"
      >
        {{ t('tour.shareSetlist') }}
      </UButton>
    </template>
    <template v-if="ensembles?.length" #note>
      <div class="space-y-1 text-sm">
        <p v-for="credit in ensembles" :key="credit.id" class="flex flex-wrap gap-x-4 gap-y-1">
          <span v-if="credit.city">{{ credit.city }}</span>
          <span v-if="credit.orchestra"><strong>{{ t('setlist.orchestra') }}</strong>{{ credit.orchestra }}</span>
          <span v-if="credit.choir !== undefined">
            <strong>{{ t('setlist.choir') }}</strong>{{ credit.choir ?? t('setlist.ensembleUnknown') }}
          </span>
        </p>
      </div>
    </template>
    <template v-if="$slots['before-table']" #before-table>
      <slot name="before-table" />
    </template>
    <template #position-cell="{ row }">
      <span class="flex flex-col items-center gap-0.5 leading-tight">
        <span>{{ row.original.displayNumber }}</span>
        <span
          v-if="row.original.medleyTag"
          class="text-[9px] font-normal leading-none tracking-[0.06em] text-muted/45"
        >{{ row.original.medleyTag }}</span>
      </span>
    </template>
    <template #song-cell="{ row }">
      <div class="flex flex-col gap-1">
        <!-- The encore node: the programme's own marker, printed where the encore starts. -->
        <span
          v-if="row.original.encoreNode"
          class="inline-flex w-fit items-center gap-1 rounded-full bg-miku-500/10 px-2 py-0.5 text-[11px] font-medium tracking-wide text-miku-700 uppercase dark:bg-miku-500/20 dark:text-miku-200"
        >
          {{ row.original.encore === 2 ? t('setlist.encoreSecond') : t('setlist.encore') }}
        </span>
        <div
          class="flex items-start"
          :class="row.original.medleyPart ? 'gap-0.5 -ms-3' : ''"
        >
          <span
            v-if="row.original.medleyPart && row.original.startsPart"
            class="mt-px inline-flex w-2.5 shrink-0 items-baseline justify-end font-mono text-[9px] leading-5 tabular-nums text-muted/60"
            :aria-label="row.original.partLabel ?? undefined"
          ><span class="text-[7px] text-muted/40">#</span>{{ row.original.part }}</span>
          <span
            v-else-if="row.original.medleyPart"
            class="mt-px inline-flex w-2.5 shrink-0"
            aria-hidden="true"
          />
          <template v-if="row.original.entry.item.medley_id !== null">
            <span>
              <span class="block text-highlighted">{{ medleyName(row.original.entry.item) }}</span>
              <span class="block text-muted">{{ t('setlist.medleyParts', { songs: songIdsOf(row.original.entry.item).map((id) => songName(id)).join(' / ') }) }}</span>
            </span>
          </template>
          <span v-else class="inline-flex flex-wrap items-baseline gap-x-1">
            <template v-for="(songId, index) in songIdsOf(row.original.entry.item)" :key="songId">
              <span v-if="index > 0" class="text-muted">/</span>
              <ULink :to="songHref(songId)" class="text-highlighted hover:text-primary">
                <template v-if="row.original.entry.item.performed_title">{{ row.original.entry.item.performed_title }}</template>
                <SongTitle v-else :song-id="songId" :original="songName(songId)" />
              </ULink>
            </template>
          </span>
        </div>
      </div>
    </template>
    <template #producers-cell="{ row }">
      <span v-if="!row.original.producers.length">—</span>
      <template v-for="(name, index) in row.original.producers" :key="name">
        <span v-if="index">{{ t('setlist.join') }}</span>
        <NuxtLink :to="producerPath(name)" class="hover:text-primary">{{ name }}</NuxtLink>
      </template>
    </template>
    <template #characters-cell="{ row }">
      <div v-if="row.original.choirGroup" class="flex flex-wrap items-start gap-1">
        <CharacterChips :names="row.original.choirGroup.leads" empty="" />
        <template v-for="(choir, index) in row.original.choirGroup.choirs" :key="choir">
          <span v-if="index" class="text-muted">/</span>
          <CharacterChips :names="[choir]" />
        </template>
      </div>
      <template v-else>
        <div v-for="(credit, index) in row.original.singers" :key="index">
          <span v-if="row.original.singers.length > 1" class="text-muted">{{ rotationLabel(credit) }}</span>
          <div v-if="credit.item.liveVocals?.length === 0" class="flex flex-wrap items-start gap-2">
            <CharacterChip :name="t('category.instrumental')" />
            <CharacterChips
              :items="originalLeadsOf(credit.item)"
              :limit="2"
              :desktop-limit="7"
              :lead-label="t('setlist.instrumentalOriginal')"
              class="text-muted"
              empty=""
            />
          </div>
          <CharacterChips v-else-if="credit.item.liveVocals" :names="credit.item.liveVocals" />
          <CharacterChips v-else :items="originalCharactersOf(credit.item)" />
        </div>
      </template>
    </template>
    <template #note-cell="{ row }">
      <span v-for="(line, index) in row.original.remarks" :key="index" class="block text-xs break-words">
        {{ line }}
      </span>
    </template>
  </TableSection>
</template>
