/**
 * Lab 表单与动画进度的 localStorage 记忆。
 *
 * 分区折叠 / 滚动仍见 `panel-ui-storage.ts`；这里只管可调参数与 scrub 进度。
 */

import { LIMITS, type LimitKey } from './normalize'
import {
  BOOL_LABELS,
  EASE_GROUP_KEY_SET,
  EASE_GROUPS,
  PARAM_LABELS,
  type LabBoolKey,
} from './param-labels'

const FORM_KEY = 'poster-wall:lab:form'
const PROGRESS_KEY = 'poster-wall:lab:progress'

/** 自由视野相关：仍持久化，但不出现在「已改参数」列表。 */
export const FREE_VIEW_FORM_KEYS = ['freeView', 'freeze', 'freeX', 'freeY'] as const

export type FreeViewFormKey = (typeof FREE_VIEW_FORM_KEYS)[number]

const FREE_VIEW_SET: ReadonlySet<string> = new Set(FREE_VIEW_FORM_KEYS)

/** 与 `LabForm` 同形的可序列化快照（键均可选，便于部分缓存）。 */
export type StoredLabForm = Partial<Record<LimitKey, number | null>> &
  Partial<Record<LabBoolKey, boolean>>

/** 「已改参数」列表的一行。 */
export type DirtyOverrideRow = {
  /** 稳定 id（LimitKey、布尔键或曲线分组 id）。 */
  id: string
  /** 中文标签。 */
  label: string
  /** 展示用字符串。 */
  display: string
}

const LIMIT_KEY_SET: ReadonlySet<string> = new Set(Object.keys(LIMITS))

const BOOL_KEYS: readonly LabBoolKey[] = [
  'freeView',
  'assemblyOnly',
  'pictureOnly',
  'pathEaseAffectsSpeed',
  'showOffscreen',
  'showNearMatchRadius',
  'showFarView',
]

const BOOL_KEY_SET: ReadonlySet<string> = new Set(BOOL_KEYS)

/**
 * 安全读 localStorage 字符串；不可用时返回 null。
 *
 * @param key storage 键
 */
const readRaw = (key: string): string | null => {
  if (typeof window === 'undefined') return null
  try {
    return window.localStorage.getItem(key)
  } catch {
    return null
  }
}

/**
 * 安全写 localStorage；失败时静默忽略。
 *
 * @param key storage 键
 * @param value 字符串值
 */
const writeRaw = (key: string, value: string): void => {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(key, value)
  } catch {
    // 本页仍可继续用内存态。
  }
}

/**
 * 安全删除 localStorage 键。
 *
 * @param key storage 键
 */
const removeRaw = (key: string): void => {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.removeItem(key)
  } catch {
    // ignore
  }
}

/**
 * 把未知 / 非法字段丢掉，只留下合法 LimitKey 与布尔开关。
 *
 * @param raw 解析后的对象
 */
export const sanitizeStoredLabForm = (raw: unknown): StoredLabForm => {
  if (raw == null || typeof raw !== 'object' || Array.isArray(raw)) return {}
  const out: StoredLabForm = {}
  // Preserve a saved drift multiplier from the previous motion panel.
  if ('springDrift' in raw && typeof raw.springDrift === 'number' && Number.isFinite(raw.springDrift)) {
    out.driftMultiplier = raw.springDrift
  }
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (LIMIT_KEY_SET.has(key)) {
      if (value === null) {
        out[key as LimitKey] = null
        continue
      }
      if (typeof value === 'number' && Number.isFinite(value)) {
        out[key as LimitKey] = value
      }
      continue
    }
    if (BOOL_KEY_SET.has(key) && typeof value === 'boolean') {
      out[key as LabBoolKey] = value
    }
  }
  return out
}

/**
 * 读取已缓存的表单；无缓存或损坏时返回 null。
 */
export const readStoredLabForm = (): StoredLabForm | null => {
  const raw = readRaw(FORM_KEY)
  if (raw == null || raw === '') return null
  try {
    const parsed: unknown = JSON.parse(raw)
    const sanitized = sanitizeStoredLabForm(parsed)
    return Object.keys(sanitized).length > 0 ? sanitized : null
  } catch {
    return null
  }
}

/**
 * 写入整份表单快照。
 *
 * @param form 当前表单（会 JSON 序列化）
 */
export const writeStoredLabForm = (form: StoredLabForm): void => {
  writeRaw(FORM_KEY, JSON.stringify(form))
}

/** 清除表单缓存。 */
export const clearStoredLabForm = (): void => {
  removeRaw(FORM_KEY)
}

/**
 * 读取缓存的动画进度（0–1）；无效时返回 null。
 */
export const readStoredProgress = (): number | null => {
  const raw = readRaw(PROGRESS_KEY)
  if (raw == null || raw === '') return null
  const value = Number(raw)
  if (!Number.isFinite(value)) return null
  return Math.min(1, Math.max(0, value))
}

/**
 * 写入动画进度（夹到 0–1）。
 *
 * @param progress 计划进度
 */
export const writeStoredProgress = (progress: number): void => {
  if (!Number.isFinite(progress)) return
  writeRaw(PROGRESS_KEY, String(Math.min(1, Math.max(0, progress))))
}

/** 清除进度缓存。 */
export const clearStoredProgress = (): void => {
  removeRaw(PROGRESS_KEY)
}

/**
 * 数值展示：去掉多余尾零。
 *
 * @param value 数字
 */
const formatNumber = (value: number): string => {
  if (!Number.isFinite(value)) return String(value)
  const abs = Math.abs(value)
  const digits = abs >= 1000 ? 1 : abs >= 10 ? 2 : abs >= 1 ? 3 : 4
  return Number(value.toFixed(digits)).toString()
}

/**
 * 判断表单某 LimitKey 是否偏离空白默认（`null` / 跟随）。
 *
 * @param form 当前表单
 * @param defaults 空白默认
 * @param key LimitKey
 */
const isLimitDirty = (
  form: StoredLabForm,
  defaults: StoredLabForm,
  key: LimitKey,
): boolean => {
  const raw = form[key] ?? null
  const initial = defaults[key] ?? null
  if (raw === null || initial === null) return raw !== initial
  if (typeof raw !== 'number' || typeof initial !== 'number') return raw !== initial
  return Math.abs(raw - initial) > 1e-9
}

/**
 * 判断布尔开关是否偏离默认。
 *
 * @param form 当前表单
 * @param defaults 空白默认
 * @param key 布尔键
 */
const isBoolDirty = (
  form: StoredLabForm,
  defaults: StoredLabForm,
  key: LabBoolKey,
): boolean => (form[key] ?? false) !== (defaults[key] ?? false)

/**
 * 列出相对空白默认已改、且非自由视野的项（曲线四元组合并为一行）。
 *
 * @param form 当前表单
 * @param defaults 空白默认（通常 `emptyLabForm()`）
 */
export const listDirtyOverrides = (
  form: StoredLabForm,
  defaults: StoredLabForm,
): DirtyOverrideRow[] => {
  const rows: DirtyOverrideRow[] = []
  const seenEase = new Set<string>()

  for (const group of EASE_GROUPS) {
    const dirty = group.keys.some((key) => isLimitDirty(form, defaults, key))
    if (!dirty) continue
    seenEase.add(group.id)
    const values = group.keys.map((key) => {
      const raw = form[key]
      if (typeof raw === 'number') return formatNumber(raw)
      const fallback = defaults[key]
      return typeof fallback === 'number' ? formatNumber(fallback) : '—'
    })
    rows.push({
      id: group.id,
      label: group.label,
      display: values.join(', '),
    })
  }

  for (const key of Object.keys(LIMITS) as LimitKey[]) {
    if (FREE_VIEW_SET.has(key)) continue
    if (EASE_GROUP_KEY_SET.has(key)) continue
    if (!isLimitDirty(form, defaults, key)) continue
    const raw = form[key]
    rows.push({
      id: key,
      label: PARAM_LABELS[key],
      display: typeof raw === 'number' ? formatNumber(raw) : String(raw),
    })
  }

  for (const key of BOOL_KEYS) {
    if (FREE_VIEW_SET.has(key)) continue
    if (!isBoolDirty(form, defaults, key)) continue
    const on = form[key] === true
    rows.push({
      id: key,
      label: BOOL_LABELS[key],
      display: on ? '开' : '关',
    })
  }

  return rows
}

/** 供测试：某键是否因自由视野被摘要排除。 */
export const isFreeViewFormKey = (key: string): boolean => FREE_VIEW_SET.has(key)

/** 供测试：某键是否属于曲线分组。 */
export const isEaseGroupKey = (key: LimitKey): boolean => EASE_GROUP_KEY_SET.has(key)
