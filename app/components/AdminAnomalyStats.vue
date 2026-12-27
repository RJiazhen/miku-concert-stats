<script setup lang="ts">
/**
 * Anomaly dashboard block for `/admin/anomalies`.
 *
 * Reads only the prepared overview: counts per kind/status/day, the most frequent paths and
 * messages, and a newest-first sample list. No raw log line is shown, so a stored row cannot leak
 * a header or a request body into the page.
 */
import { computed } from 'vue'
import type {
  AdminAnomaliesConfigured,
  AdminAnomalyKind,
  AdminAnomalySample,
} from '~~/shared/admin.ts'
import { ANOMALY_KINDS, type AnomalyKind } from '~~/shared/anomalies.ts'

const props = defineProps<{ overview: AdminAnomaliesConfigured }>()

/** Display metadata for every kind; the order follows `ANOMALY_KINDS`. */
const KIND_META: Record<AnomalyKind, { label: string; icon: string; hint: string }> = {
  'server-error': {
    label: '服务端错误',
    icon: 'i-lucide-server-crash',
    hint: 'Worker 未捕获的异常，或路由抛出的 5xx。',
  },
  'http-5xx': {
    label: '5xx 响应',
    icon: 'i-lucide-circle-x',
    hint: '没有经过异常通道返回的 5xx 响应。',
  },
  'http-4xx': {
    label: '4xx 响应',
    icon: 'i-lucide-circle-alert',
    hint: '坏请求、未找到、拒绝访问等客户端错误。',
  },
  'asset-missing': {
    label: '资源加载失败',
    icon: 'i-lucide-file-warning',
    hint: '浏览器加载 JS / CSS 分片失败，常见于部署后仍停留在旧页面。',
  },
  'client-error': {
    label: '前端渲染错误',
    icon: 'i-lucide-bug',
    hint: 'Vue 运行时捕获的错误。',
  },
}

/** Fixed palette so one kind keeps the same colour across the cards and the chart. */
const KIND_COLOR: Record<AnomalyKind, 'error' | 'warning' | 'neutral' | 'info'> = {
  'server-error': 'error',
  'http-5xx': 'error',
  'http-4xx': 'warning',
  'asset-missing': 'warning',
  'client-error': 'neutral',
}

/** Chart colours, in the same order as `trendCategories`. */
const chartColors = ['error', 'warning', 'info', 'primary', 'neutral']

const numberFormat = new Intl.NumberFormat('zh-CN')

/** Formats an integer with thousands separators. */
const formatNumber = (value: number): string => numberFormat.format(value)

/** True when the window has any anomaly at all. */
const hasData = computed(() => props.overview.total > 0)

/** Kinds in storage order, each with its count (zero when absent). */
const kindCards = computed<AdminAnomalyKind[]>(() => props.overview.kinds)

/** Count of one kind, or 0 when the API omitted it. */
const countOfKind = (kind: AnomalyKind): number => {
  return kindCards.value.find((row) => row.kind === kind)?.count ?? 0
}

/** Chart rows: short `MM-DD` labels plus one numeric series per kind. */
const trendData = computed(() => {
  return props.overview.daily.map((day) => ({
    day: day.date.slice(5),
    ...day.counts,
  }))
})

/** Chart series, in `ANOMALY_KINDS` order. */
const trendCategories = ANOMALY_KINDS.map((kind) => ({ key: kind, label: KIND_META[kind].label }))

/** Sum of the status breakdown, used for bar widths. */
const statusTotal = computed(() => props.overview.statuses.reduce((sum, row) => sum + row.count, 0))

/** Largest single-path count, used for the path bar widths. */
const peakPathCount = computed(() => {
  return props.overview.topPaths.reduce((max, row) => Math.max(max, row.count), 0)
})

/** Width of a bar as a percentage of `total`, clamped to 0–100. */
const share = (count: number, total: number): number => {
  if (total <= 0) return 0
  return Math.min(100, Math.round((count / total) * 100))
}

/** Friendly label for a kind. */
const kindLabel = (kind: AnomalyKind): string => KIND_META[kind].label

/** Friendly icon for a kind. */
const kindIcon = (kind: AnomalyKind): string => KIND_META[kind].icon

/** One recent sample's headline: status for server rows, source for browser rows. */
const sampleHeadline = (sample: AdminAnomalySample): string => {
  if (sample.source === 'client') return '浏览器上报'
  if (sample.status > 0) return `${sample.method || 'GET'} ${sample.status}`
  return sample.method || 'GET'
}
</script>

<template>
  <section class="space-y-3">
    <div class="flex flex-wrap items-end justify-between gap-2">
      <div>
        <h2 class="flex items-center gap-2 text-base font-semibold text-highlighted">
          <UIcon name="i-lucide-activity" class="size-4 text-primary" />
          异常统计（第一方）
        </h2>
        <p class="mt-1 max-w-3xl text-xs leading-relaxed text-muted">
          来自 Worker 的异常记录与浏览器上报：服务端异常、4xx / 5xx 响应、JS / CSS 分片加载失败和前端渲染错误。
          统计范围为 <code class="rounded bg-elevated px-1 py-0.5">{{ overview.host.split(',').join('、') }}</code>。
          扫描器探测与 <code class="rounded bg-elevated px-1 py-0.5">/api/analytics/*</code>
          已写入前剔除。
        </p>
      </div>
      <UBadge color="neutral" variant="subtle" size="sm">
        {{ overview.from }} – {{ overview.to }}
      </UBadge>
    </div>

    <div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
      <UCard variant="subtle">
        <p class="flex items-center gap-1.5 text-xs text-muted">
          <UIcon name="i-lucide-triangle-alert" class="size-3.5" />
          异常总数
        </p>
        <p class="mt-2 text-2xl font-semibold tabular-nums text-highlighted">
          {{ formatNumber(overview.total) }}
        </p>
        <p class="mt-1 text-[11px] text-muted">区间内记录的失败请求与页面错误。</p>
      </UCard>
      <UCard v-for="row in kindCards" :key="row.kind" variant="subtle">
        <p class="flex items-center gap-1.5 text-xs text-muted">
          <UIcon :name="kindIcon(row.kind)" class="size-3.5" />
          {{ kindLabel(row.kind) }}
        </p>
        <p class="mt-2 text-2xl font-semibold tabular-nums text-highlighted">
          {{ formatNumber(row.count) }}
        </p>
        <p class="mt-1 text-[11px] text-muted">
          {{ KIND_META[row.kind].hint }}
        </p>
      </UCard>
    </div>

    <UCard variant="subtle">
      <div class="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 class="flex items-center gap-2 text-sm font-semibold text-highlighted">
            <UIcon name="i-lucide-chart-column" class="size-4 text-primary" />
            每日异常（按类型）
          </h3>
          <p class="mt-1 text-xs text-muted">
            按 UTC 日历日汇总，堆叠柱状图由 Nuxt UI 的 <code class="rounded bg-elevated px-1 py-0.5">UChart</code>
            渲染。
          </p>
        </div>
      </div>

      <p
        v-if="!hasData"
        class="mt-4 rounded-xl border border-dashed border-default py-12 text-center text-xs text-muted"
      >
        区间内没有记录到异常。部署后出现失败请求或浏览器上报时，这里会开始出现数据。
      </p>
      <UChart
        v-else
        class="mt-4"
        type="bar"
        stacked
        :data="trendData"
        index="day"
        :categories="trendCategories"
        :colors="chartColors"
        :height="220"
        :format="formatNumber"
        legend
        y-axis
        grid
      />
    </UCard>

    <div class="grid gap-3 md:grid-cols-2">
      <UCard variant="subtle">
        <h3 class="flex items-center gap-2 text-sm font-semibold text-highlighted">
          <UIcon name="i-lucide-hash" class="size-4 text-primary" />
          状态码分布
        </h3>
        <p class="mt-1 text-xs text-muted">服务端响应状态；浏览器上报没有状态码，不计入这里。</p>
        <p v-if="overview.statuses.length === 0" class="mt-4 text-xs text-muted">
          区间内没有服务端异常响应。
        </p>
        <ul v-else class="mt-3 space-y-2.5">
          <li v-for="row in overview.statuses" :key="row.status">
            <div class="flex items-center justify-between gap-2 text-xs">
              <span class="font-mono tabular-nums text-default">{{ row.status }}</span>
              <span class="tabular-nums text-muted">{{ formatNumber(row.count) }}</span>
            </div>
            <div class="mt-1 h-1 overflow-hidden rounded-full bg-elevated">
              <div
                class="h-full rounded-full bg-error/70"
                :style="{ width: `${share(row.count, statusTotal)}%` }"
              />
            </div>
          </li>
        </ul>
      </UCard>

      <UCard variant="subtle">
        <h3 class="flex items-center gap-2 text-sm font-semibold text-highlighted">
          <UIcon name="i-lucide-list-filter" class="size-4 text-primary" />
          高频路径
        </h3>
        <p class="mt-1 text-xs text-muted">按异常次数排序的前 20 条路径；不含查询串。</p>
        <p v-if="overview.topPaths.length === 0" class="mt-4 text-xs text-muted">
          区间内没有记录。
        </p>
        <ul v-else class="mt-3 space-y-2.5">
          <li v-for="row in overview.topPaths" :key="`${row.kind}:${row.path}`">
            <div class="flex items-center justify-between gap-2 text-xs">
              <span class="min-w-0 truncate font-mono text-default" :title="row.path">{{ row.path }}</span>
              <span class="shrink-0 tabular-nums text-muted">{{ formatNumber(row.count) }}</span>
            </div>
            <div class="mt-1 flex items-center gap-1.5">
              <UBadge :color="KIND_COLOR[row.kind]" variant="subtle" size="sm">
                {{ kindLabel(row.kind) }}
              </UBadge>
              <div class="h-1 flex-1 overflow-hidden rounded-full bg-elevated">
                <div
                  class="h-full rounded-full bg-warning/70"
                  :style="{ width: `${share(row.count, peakPathCount)}%` }"
                />
              </div>
            </div>
          </li>
        </ul>
      </UCard>
    </div>

    <UCard variant="subtle">
      <h3 class="flex items-center gap-2 text-sm font-semibold text-highlighted">
        <UIcon name="i-lucide-message-square-warning" class="size-4 text-primary" />
        高频错误信息
      </h3>
      <p class="mt-1 text-xs text-muted">只保留 200 字符以内的单行摘要，不含堆栈。</p>
      <p v-if="overview.topMessages.length === 0" class="mt-4 text-xs text-muted">
        区间内没有带消息的记录。
      </p>
      <ul v-else class="mt-3 divide-y divide-default">
        <li
          v-for="row in overview.topMessages"
          :key="`${row.kind}:${row.message}`"
          class="flex items-start justify-between gap-3 py-2 text-xs"
        >
          <span class="min-w-0 flex-1">
            <span class="block break-words font-mono text-default">{{ row.message }}</span>
            <UBadge class="mt-1" :color="KIND_COLOR[row.kind]" variant="subtle" size="sm">
              {{ kindLabel(row.kind) }}
            </UBadge>
          </span>
          <span class="shrink-0 tabular-nums text-muted">{{ formatNumber(row.count) }}</span>
        </li>
      </ul>
    </UCard>

    <UCard variant="subtle">
      <h3 class="flex items-center gap-2 text-sm font-semibold text-highlighted">
        <UIcon name="i-lucide-history" class="size-4 text-primary" />
        最近异常
      </h3>
      <p class="mt-1 text-xs text-muted">最新 20 条，时间为 UTC。</p>
      <p v-if="overview.recent.length === 0" class="mt-4 text-xs text-muted">
        区间内没有记录。
      </p>
      <ul v-else class="mt-3 divide-y divide-default">
        <li
          v-for="(sample, index) in overview.recent"
          :key="`${sample.time}-${index}`"
          class="space-y-1 py-2.5 text-xs"
        >
          <div class="flex flex-wrap items-center gap-2">
            <span class="font-mono tabular-nums text-muted">{{ sample.time }}</span>
            <UBadge :color="KIND_COLOR[sample.kind]" variant="subtle" size="sm">
              {{ kindLabel(sample.kind) }}
            </UBadge>
            <span class="font-mono text-muted">{{ sampleHeadline(sample) }}</span>
            <span v-if="sample.country !== 'unknown'" class="text-muted">{{ sample.country }}</span>
          </div>
          <p class="break-all font-mono text-default">
            {{ sample.path || '/' }}
            <span v-if="sample.asset" class="text-muted">
              → {{ sample.asset }}
            </span>
          </p>
          <p v-if="sample.message" class="break-words text-muted">{{ sample.message }}</p>
        </li>
      </ul>
    </UCard>

    <UCard variant="subtle">
      <h3 class="flex items-center gap-2 text-sm font-semibold text-highlighted">
        <UIcon name="i-lucide-shield-check" class="size-4 text-primary" />
        数据口径与覆盖范围
      </h3>
      <ul class="mt-3 list-disc space-y-1.5 ps-5 text-xs leading-relaxed text-muted">
        <li>
          存储：Cloudflare Analytics Engine 数据集 <code class="rounded bg-elevated px-1 py-0.5">miku_anomalies</code>，
          每条含 host、类型、路径、方法、状态码、短消息、来源（server / client）与国家代码。
        </li>
        <li>
          不记录 IP、Cookie、User-Agent 原文，也不保存请求体或堆栈；消息在写入前截断为 200 字符。
        </li>
        <li>
          4xx / 5xx 由 Nitro 响应钩子记录；服务端异常由错误钩子记录，同一次失败只存一行。
        </li>
        <li>
          Cloudflare 的静态资源不会经过 Worker，因此扫描器对 <code class="rounded bg-elevated px-1 py-0.5">/.env</code>
          等路径的 404 不在统计内；用户页面加载分片失败会由浏览器上报为「资源加载失败」。
        </li>
        <li>
          扫描器探测路径与 <code class="rounded bg-elevated px-1 py-0.5">/api/analytics/*</code>
          在写入前剔除，避免机器人流量淹没真实异常。
        </li>
      </ul>
    </UCard>
  </section>
</template>
