/**
 * 右侧参数/计划面板的 UI 记忆：分区折叠与滚动位置（localStorage）。
 *
 * 参数表单与动画进度见 `form-storage.ts`；这里只记分区展开与滚动位置。
 */

const SECTIONS_KEY = 'poster-wall:lab:param-sections'

/**
 * 某路由下滚动位置的 storage 键。
 *
 * @param path vue-router path（如 `/`、`/plan`）
 */
const scrollKeyOf = (path: string): string =>
  `poster-wall:lab:panel-scroll:${path || '/'}`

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
 * 安全写 localStorage；失败时静默忽略（隐私模式等）。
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
 * 读取已缓存的分区展开表。
 */
const readSectionMap = (): Record<string, boolean> => {
  const raw = readRaw(SECTIONS_KEY)
  if (raw == null || raw === '') return {}
  try {
    const parsed: unknown = JSON.parse(raw)
    if (parsed == null || typeof parsed !== 'object' || Array.isArray(parsed)) return {}
    const out: Record<string, boolean> = {}
    for (const [id, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof value === 'boolean') out[id] = value
    }
    return out
  } catch {
    return {}
  }
}

/**
 * 某分区是否展开；无缓存时用 fallback。
 *
 * @param id 稳定分区 id（如 `assembly`）
 * @param fallback 无记录时的默认
 */
export const readSectionOpen = (id: string, fallback: boolean): boolean => {
  const map = readSectionMap()
  const cached = map[id]
  return typeof cached === 'boolean' ? cached : fallback
}

/**
 * 写入某分区展开状态。
 *
 * @param id 稳定分区 id
 * @param open 是否展开
 */
export const writeSectionOpen = (id: string, open: boolean): void => {
  const map = readSectionMap()
  map[id] = open
  writeRaw(SECTIONS_KEY, JSON.stringify(map))
}

/**
 * 读取某路由下面板滚动位置；无效时返回 null。
 *
 * @param path vue-router path
 */
export const readPanelScroll = (path: string): number | null => {
  const raw = readRaw(scrollKeyOf(path))
  if (raw == null || raw === '') return null
  const value = Number(raw)
  if (!Number.isFinite(value) || value < 0) return null
  return value
}

/**
 * 写入某路由下面板滚动位置。
 *
 * @param path vue-router path
 * @param top scrollTop
 */
export const writePanelScroll = (path: string, top: number): void => {
  if (!Number.isFinite(top) || top < 0) return
  writeRaw(scrollKeyOf(path), String(Math.round(top)))
}
