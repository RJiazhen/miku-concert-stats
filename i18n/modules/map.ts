import type { Locale } from '../../shared/i18n/locale.ts'

/**
 * UI messages for the concert map + date timeline page (`/map`).
 * All supported locales sit side by side; the i18n-split Nuxt module
 * projects each locale into `i18n/locales/<locale>/map.json`.
 */
export default {
  'map.attribution': {
    zh: '城市坐标来自 GeoNames（CC BY 4.0），按城市中心点标注，不是场馆精确位置。',
    'zh-Hant': '城市座標來自 GeoNames（CC BY 4.0），按城市中心點標註，不是場館精確位置。',
    ja: '都市座標は GeoNames（CC BY 4.0）に基づく都市中心点であり、会場の正確な位置ではありません。',
    ko: '도시 좌표는 GeoNames(CC BY 4.0)의 도시 중심점이며, 공연장의 정확한 위치가 아닙니다.',
    en: 'City coordinates from GeoNames (CC BY 4.0); city-center pins, not venue-precise locations.',
  },
  'map.empty': {
    zh: '当前没有可在地图上标注的演出（需要日期、城市和 GeoNames 坐标）。',
    'zh-Hant': '目前沒有可在地圖上標註的演出（需要日期、城市和 GeoNames 座標）。',
    ja: '地図に載せられる公演がありません（日付・都市・GeoNames 座標が必要です）。',
    ko: '지도에 표시할 공연이 없습니다(날짜, 도시, GeoNames 좌표 필요).',
    en: 'No concerts can be placed on the map yet (date, city, and GeoNames coordinates are required).',
  },
  'map.heading1': {
    zh: '演出地图',
    'zh-Hant': '演出地圖',
    ja: '公演マップ',
    ko: '공연 지도',
    en: 'Concert map',
  },
  'map.heading2': {
    zh: '与时间线',
    'zh-Hant': '與時間線',
    ja: 'とタイムライン',
    ko: '와 타임라인',
    en: ' and timeline',
  },
  'map.markerCount': {
    zh: '{n} 个场次地点',
    'zh-Hant': '{n} 個場次地點',
    ja: '{n} 都市の公演',
    ko: '{n}개 공연 지점',
    en: '{n} concert stops',
  },
  'map.note': {
    zh: '时间线按演出日起倒序；选中一项可高亮对应城市标记。与系列年份图表页（/timeline）不同。',
    'zh-Hant': '時間線按演出日起倒序；選中一項可高亮對應城市標記。與系列年份圖表頁（/timeline）不同。',
    ja: 'タイムラインは公演日の新しい順です。項目を選ぶと対応する都市マーカーが強調されます。シリーズ年次チャート（/timeline）とは別画面です。',
    ko: '타임라인은 공연일 최신순입니다. 항목을 고르면 해당 도시 마커가 강조됩니다. 시리즈·연도 차트 페이지(/timeline)와는 별개입니다.',
    en: 'The timeline lists concert dates newest first; selecting a row highlights its city marker. Separate from the series/year charts at /timeline.',
  },
  'map.selectStop': {
    zh: '在地图上查看：{name}',
    'zh-Hant': '在地圖上查看：{name}',
    ja: '地図で表示：{name}',
    ko: '지도에서 보기: {name}',
    en: 'Show on map: {name}',
  },
  'map.timelineTitle': {
    zh: '时间线',
    'zh-Hant': '時間線',
    ja: 'タイムライン',
    ko: '타임라인',
    en: 'Timeline',
  },
  'map.title': {
    zh: '演出地图',
    'zh-Hant': '演出地圖',
    ja: '公演マップ',
    ko: '공연 지도',
    en: 'Concert map',
  },
  'map.viewDetails': {
    zh: '查看演出详情',
    'zh-Hant': '查看演出詳情',
    ja: '公演詳細を見る',
    ko: '공연 상세 보기',
    en: 'View concert details',
  },
} as const satisfies Record<string, Record<Locale, string>>
