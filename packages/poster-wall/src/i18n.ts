/**
 * Interface copy and the active language.
 *
 * Every string is one row of `messages`, so adding a language means adding a column and a
 * missing key is a type error. The active language lives in a `shallowRef`, which is the only
 * Vue dependency here: templates and `computed` values in `App.vue` re-render on change, and
 * the canvas repaints because its hover titles are painted, not DOM text.
 */

import { shallowRef } from 'vue'

/** Showcase UI languages, matching the site this wall is extracted from. */
export type Locale = 'zh' | 'zh-Hant' | 'ja' | 'ko' | 'en'

/** Every supported locale, in the order the switcher prints them. */
export const LOCALES: readonly Locale[] = ['zh', 'zh-Hant', 'ja', 'ko', 'en']

/** Locale names as their own speakers write them; never translated. */
const SELF_NAMES: Record<Locale, string> = {
  zh: '简体中文',
  'zh-Hant': '繁體中文',
  ja: '日本語',
  ko: '한국어',
  en: 'English',
}

/** Name of a locale as its own speakers write it. */
export const localeSelfName = (locale: Locale): string => SELF_NAMES[locale]

/** BCP 47 tag written to `<html lang>`. */
export const localeTag = (locale: Locale): string => {
  if (locale === 'ja') return 'ja'
  if (locale === 'ko') return 'ko'
  if (locale === 'en') return 'en'
  if (locale === 'zh-Hant') return 'zh-Hant'
  return 'zh-Hans'
}

/** Every string the interface prints, one row per message. */
const messages = {
  'controls.title': { zh: '实时控制', 'zh-Hant': '即時控制', ja: 'ライブコントロール', ko: '실시간 컨트롤', en: 'Live controls' },
  'controls.live': { zh: '实时', 'zh-Hant': '即時', ja: 'ライブ', ko: '라이브', en: 'Live' },
  'controls.rows': { zh: '行数', 'zh-Hant': '行數', ja: '行数', ko: '행 수', en: 'Rows' },
  'controls.speed': { zh: '速度', 'zh-Hant': '速度', ja: '速度', ko: '속도', en: 'Speed' },
  'controls.tilt': { zh: '倾斜', 'zh-Hant': '傾斜', ja: '傾き', ko: '기울기', en: 'Tilt' },
  'controls.zoom': { zh: '缩放', 'zh-Hant': '縮放', ja: 'ズーム', ko: '확대', en: 'Zoom' },
  'controls.min': { zh: '下限', 'zh-Hant': '下限', ja: '最小', ko: '최소', en: 'min' },
  'controls.reset': { zh: '重置', 'zh-Hant': '重設', ja: 'リセット', ko: '초기화', en: 'Reset' },
  'controls.pause': { zh: '暂停', 'zh-Hant': '暫停', ja: '一時停止', ko: '일시정지', en: 'Pause' },
  'controls.play': { zh: '播放', 'zh-Hant': '播放', ja: '再生', ko: '재생', en: 'Play' },
  'controls.hide': { zh: '收起控制', 'zh-Hant': '收起控制', ja: 'コントロールを隠す', ko: '컨트롤 숨기기', en: 'Hide controls' },
  'controls.show': { zh: '调整海报墙', 'zh-Hant': '調整海報牆', ja: '壁を調整', ko: '벽 조정', en: 'Tune wall' },
  'controls.hint': {
    zh: '拖动平移 · 双指捏合或 ⌘/Ctrl + 滚轮缩放',
    'zh-Hant': '拖曳平移 · 雙指捏合或 ⌘/Ctrl + 滾輪縮放',
    ja: 'ドラッグで移動 · ピンチまたは ⌘/Ctrl + ホイールでズーム',
    ko: '드래그로 이동 · 핀치 또는 ⌘/Ctrl + 휠로 확대',
    en: 'Drag to pan · Pinch or ⌘/Ctrl + wheel to zoom',
  },
  'footnote.artworks': { zh: '{count} 张海报', 'zh-Hant': '{count} 張海報', ja: 'ポスター {count} 枚', ko: '포스터 {count}장', en: '{count} artworks' },
  'footnote.tags': {
    zh: '按长宽比分族 / 反向循环 / 视口加载',
    'zh-Hant': '按長寬比分族 / 反向循環 / 視埠載入',
    ja: '比率で分類 / 逆方向ループ / ビューポート読み込み',
    ko: '비율별 분류 / 반대 방향 루프 / 뷰포트 로딩',
    en: 'Aspect grouping / opposing loops / viewport loading',
  },
  'footnote.actions': { zh: '拖动 · 捏合 · 点击', 'zh-Hant': '拖曳 · 捏合 · 點擊', ja: 'ドラッグ · ピンチ · クリック', ko: '드래그 · 핀치 · 클릭', en: 'Drag · pinch · click' },
  'mosaic.enter': { zh: '拼成初音', 'zh-Hant': '拼成初音', ja: 'ミクに並べる', ko: '미쿠로 모으기', en: 'Build the portrait' },
  'mosaic.exit': { zh: '返回海报墙', 'zh-Hant': '返回海報牆', ja: '壁に戻る', ko: '벽으로 돌아가기', en: 'Back to wall' },
  'mosaic.building': { zh: '准备海报…', 'zh-Hant': '準備海報…', ja: '準備中…', ko: '준비 중…', en: 'Preparing…' },
  'mosaic.download': { zh: '下载 PNG', 'zh-Hant': '下載 PNG', ja: 'PNG を保存', ko: 'PNG 저장', en: 'Save PNG' },
  'mosaic.saving': { zh: '生成中…', 'zh-Hant': '產生中…', ja: '生成中…', ko: '생성 중…', en: 'Rendering…' },
  'mosaic.bar': { zh: '拼图操作', 'zh-Hant': '拼圖操作', ja: 'モザイク操作', ko: '모자이크 조작', en: 'Portrait controls' },
  'mosaic.reset': { zh: '重置镜头', 'zh-Hant': '重設鏡頭', ja: 'カメラをリセット', ko: '카메라 초기화', en: 'Reset camera' },
  'mosaic.zoomIn': { zh: '放大', 'zh-Hant': '放大', ja: '拡大', ko: '확대', en: 'Zoom in' },
  'mosaic.zoomOut': { zh: '缩小', 'zh-Hant': '縮小', ja: '縮小', ko: '축소', en: 'Zoom out' },
  'mosaic.hint': {
    zh: '滚轮或捏合放大，查看每个格子用了哪张海报',
    'zh-Hant': '滾輪或捏合放大，查看每個格子用了哪張海報',
    ja: 'ホイールかピンチで拡大し、各マスがどのポスターかを確認',
    ko: '휠 또는 핀치로 확대해 각 칸에 쓰인 포스터를 확인',
    en: 'Scroll or pinch to zoom in and see which poster built each cell',
  },
  'poster.date': { zh: '日期', 'zh-Hant': '日期', ja: '日付', ko: '날짜', en: 'Date' },
  'poster.shows': { zh: '场次', 'zh-Hant': '場次', ja: '実施回', ko: '회차', en: 'Shows' },
  'poster.locations': { zh: '地点', 'zh-Hant': '地點', ja: '場所', ko: '장소', en: 'Locations' },
  'poster.undated': { zh: '尚未确定', 'zh-Hant': '尚未確定', ja: '未定', ko: '미정', en: 'Undetermined' },
  'poster.openTour': { zh: '打开巡演页', 'zh-Hant': '開啟巡演頁', ja: 'ツアーページを開く', ko: '투어 페이지 열기', en: 'Open tour page' },
  'poster.noSetlist': { zh: '暂无歌单', 'zh-Hant': '暫無歌單', ja: 'セットリストなし', ko: '세트리스트 없음', en: 'No setlist' },
  'poster.cancelled': { zh: '已取消', 'zh-Hant': '已取消', ja: '中止', ko: '취소', en: 'Cancelled' },
  'poster.close': { zh: '关闭海报', 'zh-Hant': '關閉海報', ja: 'ポスターを閉じる', ko: '포스터 닫기', en: 'Close poster' },
  'poster.language': { zh: '语言', 'zh-Hant': '語言', ja: '言語', ko: '언어', en: 'Language' },
  'poster.wallLabel': {
    zh: '无限海报墙。拖动平移，捏合或按住 ⌘/Ctrl 滚轮缩放，点击海报查看详情。',
    'zh-Hant': '無限海報牆。拖曳平移，捏合或按住 ⌘/Ctrl 滾輪縮放，點擊海報查看詳情。',
    ja: '無限ポスターウォール。ドラッグで移動、ピンチまたは ⌘/Ctrl + ホイールでズーム、ポスターをクリックで詳細。',
    ko: '무한 포스터 월. 드래그로 이동하고 핀치 또는 ⌘/Ctrl + 휠로 확대한 뒤 포스터를 클릭하세요.',
    en: 'Infinite poster wall. Drag to pan, pinch or press Control or Command and scroll to zoom, then click a poster to open it.',
  },
} as const satisfies Record<string, Record<Locale, string>>

/** Every key the interface uses. */
export type MessageKey = keyof typeof messages

/** Values filled into `{name}` placeholders. */
export type MessageParams = Record<string, string | number>

const STORAGE_KEY = 'poster-wall:locale'

/** Whether a stored or browser value names a supported locale. */
const isLocale = (value: unknown): value is Locale =>
  value === 'zh' || value === 'zh-Hant' || value === 'ja' || value === 'ko' || value === 'en'

/** Supported locale for one BCP 47 tag, or null when the interface is not translated into it. */
const localeFromTag = (tag: string): Locale | null => {
  const value = tag.trim().toLowerCase()
  if (value.startsWith('ja')) return 'ja'
  if (value.startsWith('ko')) return 'ko'
  if (value.startsWith('en')) return 'en'
  if (value.startsWith('zh-hant') || value.startsWith('zh-tw') || value.startsWith('zh-hk') || value.startsWith('zh-mo')) return 'zh-Hant'
  if (value.startsWith('zh')) return 'zh'
  return null
}

/** Picks the stored locale first, then the browser's preference, then the source language. */
const detectLocale = (): Locale => {
  if (typeof window === 'undefined') return 'zh'
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY)
    if (isLocale(stored)) return stored
  } catch {
    // Private modes can deny storage; the browser language still picks a locale.
  }
  for (const tag of window.navigator.languages ?? []) {
    const locale = localeFromTag(tag)
    if (locale !== null) return locale
  }
  return localeFromTag(window.navigator.language ?? '') ?? 'zh'
}

/** Active interface language. Reading it inside a template or `computed` tracks changes. */
export const activeLocale = shallowRef<Locale>(detectLocale())

/** Fills `{name}` placeholders so one message row serves every caller. */
const format = (template: string, params: MessageParams | undefined): string => {
  if (params === undefined) return template
  return template.replace(/\{(\w+)\}/g, (match, name: string) => String(params[name] ?? match))
}

/** Message lookup in the active language; reads the ref, so callers stay reactive. */
export const t = (key: MessageKey, params?: MessageParams): string =>
  format(messages[key][activeLocale.value], params)

/** Applies a language choice: persists it, updates `<html lang>` and notifies Vue. */
export const setLocale = (next: Locale): void => {
  if (next === activeLocale.value) return
  activeLocale.value = next
  document.documentElement.lang = localeTag(next)
  try {
    window.localStorage.setItem(STORAGE_KEY, next)
  } catch {
    // The choice still applies for this page view.
  }
}

/** Keeps `<html lang>` in step with the initial language. */
export const syncDocumentLanguage = (): void => {
  document.documentElement.lang = localeTag(activeLocale.value)
}
