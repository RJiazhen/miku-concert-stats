import type { Locale } from '../../shared/i18n/locale.ts'

/**
 * UI messages for the tour detail page.
 * All supported locales sit side by side; the i18n-split Nuxt module
 * projects each locale into `i18n/locales/<locale>/tour.json`.
 */
export default {
  'tour.notFound': {
    zh: '未找到该巡演',
    'zh-Hant': '未找到該巡演',
    ja: 'このツアーが見つかりません',
    ko: '해당 투어를 찾을 수 없습니다',
    en: 'Tour not found',
  },
  'tour.hourlyLoop': {
    zh: '活动期间每小时整点播放，每天 24 次。由于同一节目循环播放，整个活动仅计 1 场演出，每首歌仅计 1 次。',
    'zh-Hant': '活動期間每小時整點播放，每天 24 次。由於同一節目循環播放，整個活動僅計 1 場演出，每首歌僅計 1 次。',
    ja: '期間中は毎時00分に1日24回、同じ公演を繰り返し上映します。このため、全期間を通して1公演、各曲の演奏回数も1回と集計します。',
    ko: '기간 중 매시 정각에 하루 24회 같은 공연을 반복합니다. 따라서 전체 기간을 통틀어 공연 1회, 각 곡의 연주 1회로 집계합니다.',
    en: 'The show plays every hour on the hour, 24 times a day. Because each screening repeats the same programme, we count one show and one performance of each song for the entire run.',
  },
  'tour.pageSummary': {
    zh: '{performances} 站 · {shows} 场',
    'zh-Hant': '{performances} 站 · {shows} 場',
    ja: '{performances} 都市 · {shows} 公演',
    ko: '{performances}개 도시 · {shows}회',
    en: '{performances} stops · {shows} shows',
  },
  'tour.songCount': {
    zh: '{n} 首曲目',
    'zh-Hant': '{n} 首曲目',
    ja: '{n} 曲',
    ko: '{n}곡',
    en: '{n} songs',
  },
  'tour.stopsHeading': {
    zh: '行程',
    'zh-Hant': '行程',
    ja: '日程',
    ko: '일정',
    en: 'Stops',
  },
  'tour.setlistHeading': {
    zh: '歌单',
    'zh-Hant': '歌單',
    ja: 'セットリスト',
    ko: '세트리스트',
    en: 'Setlist',
  },
  'tour.sharedSetlist': {
    zh: '各站相同歌单',
    'zh-Hant': '各站相同歌單',
    ja: '各都市で共通のセットリスト',
    ko: '모든 도시 동일 세트리스트',
    en: 'Same setlist across stops',
  },
  'tour.seriesLabel': {
    zh: '系列：{name}',
    'zh-Hant': '系列：{name}',
    ja: 'シリーズ：{name}',
    ko: '시리즈: {name}',
    en: 'Series: {name}',
  },
  'tour.officialSource': {
    zh: '官方页面',
    'zh-Hant': '官方頁面',
    ja: '公式ページ',
    ko: '공식 페이지',
    en: 'Official page',
  },
  'tour.notStarted': {
    zh: '本巡演尚未开始，敬请期待',
    'zh-Hant': '本巡演尚未開始，敬請期待',
    ja: 'このツアーはまだ始まっていません。開幕をお楽しみに！',
    ko: '아직 투어가 시작되지 않았습니다. 기대해 주세요!',
    en: 'This tour hasn’t started yet. Stay tuned!',
  },
  'tour.noSetlistStops': {
    zh: '本巡演暂无歌单',
    'zh-Hant': '本巡演暫無歌單',
    ja: 'このツアーにはまだセットリストがありません',
    ko: '이 투어에는 아직 세트리스트가 없습니다',
    en: 'No setlist for this tour yet',
  },
  'tour.showCountLine': {
    zh: '· {n} 场',
    'zh-Hant': '· {n} 場',
    ja: '· {n} 公演',
    ko: '· {n}회',
    en: '· {n} shows',
  },
  'tour.timelineShowCount': {
    zh: '{n} 场',
    'zh-Hant': '{n} 場',
    ja: '{n} 公演',
    ko: '{n}회',
    en: '{n} shows',
  },
  'tour.timelineNoSetlist': {
    zh: '无歌单',
    'zh-Hant': '無歌單',
    ja: 'セットリストなし',
    ko: '세트리스트 없음',
    en: 'no setlist',
  },
  'tour.unknownCity': {
    zh: '未知城市',
    'zh-Hant': '未知城市',
    ja: '都市不明',
    ko: '도시 미상',
    en: 'Unknown city',
  },
  'tour.posterSelect': {
    zh: '查看第 {n} 张海报，共 {total} 张',
    'zh-Hant': '查看第 {n} 張海報，共 {total} 張',
    ja: 'ポスター {n} 枚目を表示（全 {total} 枚）',
    ko: '포스터 {total}장 중 {n}번째 보기',
    en: 'Show poster {n} of {total}',
  },
  'tour.posterExpand': {
    zh: '全屏查看海报',
    'zh-Hant': '全螢幕查看海報',
    ja: 'ポスターを全画面表示',
    ko: '포스터 전체 화면으로 보기',
    en: 'View poster fullscreen',
  },
  'tour.posterDismiss': {
    zh: '点击关闭海报',
    'zh-Hant': '點擊關閉海報',
    ja: 'クリックしてポスターを閉じる',
    ko: '클릭하여 포스터 닫기',
    en: 'Click to close poster',
  },
  'tour.previous': {
    zh: '上一巡演',
    'zh-Hant': '上一巡演',
    ja: '前のツアー',
    ko: '이전 투어',
    en: 'Previous tour',
  },
  'tour.next': {
    zh: '下一巡演',
    'zh-Hant': '下一巡演',
    ja: '次のツアー',
    ko: '다음 투어',
    en: 'Next tour',
  },
} satisfies Record<string, Record<Locale, string>>
