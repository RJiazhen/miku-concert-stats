<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import type { AdminAnomalies } from '~~/shared/admin.ts'

definePageMeta({
  layout: 'admin',
})

useHead({ title: '异常统计' })

/** Windows the page offers; the anomalies API accepts the same two values. */
type RangeDays = 7 | 30

/** Coarse reason for a failed request; the API never returns a useful/safe detail. */
type ErrorKind = '' | 'access' | 'upstream' | 'generic'

const RANGES: { value: RangeDays; label: string }[] = [
  { value: 7, label: '近 7 天' },
  { value: 30, label: '近 30 天' },
]

/** Fixed Chinese copy per failure kind. */
const ERROR_COPY: Record<Exclude<ErrorKind, ''>, string> = {
  access: '需要有效的 Cloudflare Access 登录。请刷新页面重新走一次 Access 登录。',
  upstream: 'Cloudflare Analytics 暂时不可用：接口返回了错误或响应格式不符。请稍后重试，并确认 API token 仍有 Account Analytics 读取权限。',
  generic: '加载失败，请稍后重试。',
}

const { session, loaded: sessionLoaded, load: loadSession } = useAdminSession()
const pending = ref(false)
const days = ref<RangeDays>(7)
const anomalies = ref<AdminAnomalies | null>(null)
const anomaliesError = ref<ErrorKind>('')

/** HTTP status of a failed `$fetch`, or 0 when the rejection is not an HTTP response. */
const statusCodeOf = (error: unknown): number => {
  if (typeof error === 'object' && error !== null && 'statusCode' in error) {
    const code = (error as { statusCode?: unknown }).statusCode
    if (typeof code === 'number') return code
  }
  return 0
}

/** Maps a failed request to the copy the page shows; never surfaces the server's message. */
const errorKindOf = (error: unknown): ErrorKind => {
  const status = statusCodeOf(error)
  if (status === 401 || status === 403) return 'access'
  if (status === 502 || status === 503) return 'upstream'
  return 'generic'
}

/** Local dev cannot complete the Access flow on 127.0.0.1, so it never queries Analytics. */
const developmentMode = computed(() => session.value.environment === 'development')

/** True when the Worker has no ACCESS_TEAM_DOMAIN / ACCESS_AUD, so no admin API can answer. */
const accessMissing = computed(() => sessionLoaded.value && !session.value.configured)

/** Only a resolved maintainer identity may ask for the numbers. */
const canQuery = computed(() => {
  return session.value.configured && session.value.identity !== null && !developmentMode.value
})

/** First-party payload once configured, or null while loading / failed / unconfigured. */
const anomalyOverview = computed(() => (anomalies.value?.configured === true ? anomalies.value : null))

/** True when the anomalies API reported that the server settings are incomplete. */
const unconfigured = computed(() => anomalies.value?.configured === false)

/** True while nothing has arrived yet, so the page can show skeletons instead of an empty section. */
const firstLoad = computed(() => pending.value && anomalies.value === null)

/** Loads the first-party dataset; clears the previous error before each attempt. */
const loadAnomalies = async (): Promise<void> => {
  if (!canQuery.value) return
  pending.value = true
  anomaliesError.value = ''
  try {
    anomalies.value = await $fetch<AdminAnomalies>('/api/admin/anomalies', { query: { days: days.value } })
  } catch (error) {
    anomalies.value = null
    anomaliesError.value = errorKindOf(error)
  }
  pending.value = false
}

/** Switches the window and reloads in one go; clearing the payload shows the loading state. */
const selectRange = async (value: RangeDays): Promise<void> => {
  if (days.value === value) return
  days.value = value
  anomalies.value = null
  await loadAnomalies()
}

/** Refreshes the session, then the numbers, so an expired token gets a fresh chance. */
const refresh = async (): Promise<void> => {
  await loadSession(true)
  await loadAnomalies()
}

onMounted(async () => {
  await loadSession()
  await loadAnomalies()
})
</script>

<template>
  <div class="space-y-6">
    <header class="flex flex-wrap items-end justify-between gap-4">
      <div class="space-y-1">
        <p class="text-xs font-medium tracking-wider text-primary uppercase">Anomalies</p>
        <h1 class="text-2xl font-semibold tracking-tight text-highlighted">
          异常统计
        </h1>
        <p class="max-w-3xl text-sm leading-relaxed text-muted">
          把影响访问的失败集中到一处：Worker 异常与 4xx / 5xx 响应由 Nitro 钩子记录，JS / CSS 分片加载失败和前端渲染错误由浏览器上报。
          页面按类型、状态码、日期、路径和错误消息汇总，并列出最近 20 条样本。
        </p>
      </div>
      <div class="flex items-center gap-2">
        <UButton
          icon="i-lucide-refresh-cw"
          color="neutral"
          variant="soft"
          size="sm"
          :loading="pending"
          @click="refresh"
        >
          刷新
        </UButton>
      </div>
    </header>

    <div v-if="canQuery" class="flex flex-wrap items-center gap-2" role="group" aria-label="选择时间范围">
      <UButton
        v-for="option in RANGES"
        :key="option.value"
        size="sm"
        color="neutral"
        :variant="days === option.value ? 'solid' : 'soft'"
        @click="selectRange(option.value)"
      >
        {{ option.label }}
      </UButton>
    </div>

    <UAlert
      v-if="accessMissing"
      color="warning"
      variant="subtle"
      icon="i-lucide-triangle-alert"
      title="当前环境没有 Cloudflare Access 配置"
      description="ACCESS_TEAM_DOMAIN / ACCESS_AUD 为空时所有管理接口 fail closed，异常统计也不会发起查询。请先在 wrangler.toml 补齐 Access 配置。"
    />

    <UAlert
      v-else-if="developmentMode"
      color="neutral"
      variant="subtle"
      icon="i-lucide-laptop"
      title="本地开发不读取线上统计"
      description="127.0.0.1 不是 Cloudflare Access 的 destination，没有可用的维护者身份，因此这里不发起查询。部署后登录线上 /admin 即可看到真实数据。"
    />

    <template v-else>
      <UAlert
        v-if="unconfigured"
        color="warning"
        variant="subtle"
        icon="i-lucide-plug-zap"
        title="统计服务尚未配置完整"
      >
        <template #description>
          服务端缺少
          <code class="rounded bg-elevated px-1 py-0.5">CF_ANALYTICS_API_TOKEN</code>、
          <code class="rounded bg-elevated px-1 py-0.5">CF_ACCOUNT_TAG</code>
          或
          <code class="rounded bg-elevated px-1 py-0.5">CF_ANALYTICS_HOST</code>，
          因此不会查询 Cloudflare Analytics Engine。补齐后重新部署即可。
        </template>
      </UAlert>

      <template v-else>
        <div v-if="firstLoad" class="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <USkeleton v-for="index in 4" :key="index" class="h-28 rounded-xl" />
        </div>

        <template v-else>
          <UAlert
            v-if="anomaliesError"
            color="error"
            variant="subtle"
            icon="i-lucide-circle-alert"
            :description="`第一方异常统计：${ERROR_COPY[anomaliesError]}`"
          />
          <AdminAnomalyStats v-else-if="anomalyOverview" :overview="anomalyOverview" />
        </template>
      </template>
    </template>
  </div>
</template>
