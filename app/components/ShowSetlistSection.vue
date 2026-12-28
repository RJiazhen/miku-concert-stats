<script setup lang="ts">
import { reviewedProgrammeRows, type TourSetlistGroup } from '~~/shared/tour-setlists.ts'
import { showSlotOrder } from '~~/shared/event-schedule.ts'
import type { SetlistShare } from '~/utils/setlist-image.ts'
import { computed } from 'vue'
import { derivedItemsByShow, mergeShowSetlists, type ShowSetlistPrintRow } from '~~/shared/performance-setlists.ts'
import { performanceDateLabel, performanceStatusOf } from '~~/shared/performance-date-label.ts'
import type { Catalog, PerformanceSetlistRow, PerformanceShowSetlistItemRow, PerformanceShowSetlistRow } from '~~/shared/types.ts'
import ensembleData from '~~/data/performance-ensembles.json'
import { ensembleName } from '~~/shared/ensemble-names.ts'
import { useLocale } from '~/composables/useLocale.ts'

const props = defineProps<{
  share: SetlistShare
  catalog: Catalog
  performanceId: number
  reviewedGroup?: TourSetlistGroup
  showEnsembleCities: boolean
}>()

const { t, locale } = useLocale()

/** Derived 演出 row, or null when the catalog has no derived layer for this 演出. */
const setlist = computed<PerformanceSetlistRow | null>(
  () => props.catalog.performanceSetlists.find((row) => row.performance_id === props.performanceId) ?? null,
)

/** 场次 of this 演出, in calendar order. */
const shows = computed<PerformanceShowSetlistRow[]>(() =>
  props.catalog.performanceShowSetlists
    .filter((row) => props.reviewedGroup?.showKeys?.includes(row.show_key) ?? (row.performance_id === props.performanceId))
    .sort((left, right) => (left.date ?? '9999').localeCompare(right.date ?? '9999') || showSlotOrder(left.half) - showSlotOrder(right.half)),
)

// A missing choir field means no credit. A null name means the choir is unnamed.
const ensembles: Partial<Record<number, { orchestra?: string, choir?: string | null }>> = ensembleData
const ensembleCredits = computed(() => {
  const group = props.reviewedGroup
  const ids = new Set(shows.value.map((show) => show.performance_id))
  return [...ids].flatMap((id) => {
    const credit = ensembles[id]
    const city = props.showEnsembleCities && group ? group.cityLabels[group.performanceIds.indexOf(id)] ?? '' : ''
    if (!credit) return []
    const { orchestra, choir } = credit
    return [{
      id, city,
      orchestra: orchestra && ensembleName(orchestra, locale.value),
      choir: choir && ensembleName(choir, locale.value),
    }]
  })
})

/** Ordered rows of one 场次. */
const itemsOf = (showKey: string): PerformanceShowSetlistItemRow[] =>
  props.catalog.performanceShowSetlistItems
    .filter((row) => row.show_key === showKey)
    .sort((left, right) => left.position - right.position)

/** Localized label of one 场次. */
const showLabel = (row: PerformanceShowSetlistRow): string => {
  const date = row.date ?? performanceDateLabel(null, t, {
    status: performanceStatusOf(props.catalog.performanceStatus, props.performanceId),
  })
  if (row.half === 'morning') return `${date} ${t('common.morningShow')}`
  if (row.half === 'day') return `${date} ${t('common.dayShow')}`
  if (row.half === 'night') return `${date} ${t('common.nightShow')}`
  return date
}

/** Printed rows of one 场次, used when the shows cannot share one table. */
const rowsOf = (show: PerformanceShowSetlistRow): ShowSetlistPrintRow[] =>
  itemsOf(show.show_key).map((item) => ({ position: item.position, items: [{ item }] }))

/** The only 場次 when the 演出 has exactly one, printed without its date because the header shows it. */
const singleShow = computed<PerformanceShowSetlistRow | null>(() => {
  if (shows.value.length !== 1) return null
  return shows.value[0] ?? null
})

/** Printed rows of that 場次. */
const singleShowRows = computed<ShowSetlistPrintRow[]>(() => (singleShow.value === null ? [] : rowsOf(singleShow.value)))

/** City and half distinguish alternatives across a reviewed programme. */
const stopLabel = (row: PerformanceShowSetlistRow): string => {
  const group = props.reviewedGroup
  const city = group?.cityLabels[group.performanceIds.indexOf(row.performance_id)]
  const half = row.half === 'day' ? t('common.dayShow') : row.half === 'night' ? t('common.nightShow') : ''
  return [city, half].filter(Boolean).join(' ')
}

/** One merged programme for the whole 演出, or null when the shows must stay separate. */
const mergedRows = computed<ShowSetlistPrintRow[] | null>(() => {
  if (shows.value.length < 2) return null
  if (props.reviewedGroup) return reviewedProgrammeRows(props.catalog, shows.value, stopLabel, (played) => {
    const labels = played.map(stopLabel).join(' / ')
    return played.some((show) => show.half)
      ? t('setlist.onlyShows', { shows: labels })
      : t('setlist.onlyCity', { city: labels })
  })
  const merged = mergeShowSetlists(shows.value, derivedItemsByShow(props.catalog, props.performanceId))
  return merged?.mergeable === true ? merged.rows : null
})

/** Song count summary of the whole 演出. */
const lengthSummary = computed<string>(() => {
  const counts = [...new Set(shows.value.map((row) => row.item_count))]
  if (counts.length === 0) return t('setlist.noSetlist')
  if (counts.length === 1) return t('setlist.everyShow', { n: counts[0] ?? 0 })
  return t('setlist.perShow', { list: counts.join(' / ') })
})
</script>

<template>
  <section class="space-y-4">
    <UAlert
      v-if="!setlist || shows.length === 0"
      color="warning"
      variant="subtle"
      icon="i-lucide-info"
      :title="t('show.notDerivedTitle')"
      :description="t('show.notDerivedDesc')"
    />
    <template v-else>
      <!-- 场次日期与数量已经写在页头，这里不再重复列出。 -->
      <ShowSetlistTable
        v-if="mergedRows"
        :share="share"
        :ensembles="ensembleCredits"
        :catalog="catalog"
        :rows="mergedRows"
        :shows="shows"
        :title="t('setlist.mergedTitle')"
        :count="lengthSummary"
      >
        <template v-if="$slots['before-table']" #before-table>
          <slot name="before-table" />
        </template>
      </ShowSetlistTable>

      <!-- 只有一个场次时，页头已经写明日期，表格标题只写「歌单」。 -->
      <ShowSetlistTable
        v-else-if="singleShow"
        :share="share"
        :ensembles="ensembleCredits"
        :catalog="catalog"
        :rows="singleShowRows"
        :title="t('setlist.title')"
        :count="t('common.songs', { n: singleShow.item_count })"
      >
        <template v-if="$slots['before-table']" #before-table>
          <slot name="before-table" />
        </template>
      </ShowSetlistTable>

      <template v-else>
        <ShowSetlistTable
          v-for="(show, showIndex) in shows"
          :key="show.show_key"
          :share="share"
          :ensembles="ensembleCredits.filter((credit) => credit.id === show.performance_id)"
          :catalog="catalog"
          :rows="rowsOf(show)"
          :title="showLabel(show)"
          :count="t('common.songs', { n: show.item_count })"
        >
          <template v-if="showIndex === 0 && $slots['before-table']" #before-table>
            <slot name="before-table" />
          </template>
        </ShowSetlistTable>
      </template>
    </template>
  </section>
</template>
