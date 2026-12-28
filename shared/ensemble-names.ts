import type { Locale } from './i18n/locale.ts'

const names: Record<string, Record<Exclude<Locale, 'ja'>, string>> = {
  '東京フィルハーモニー交響楽団': {
    zh: '东京爱乐交响乐团', 'zh-Hant': '東京愛樂交響樂團', en: 'Tokyo Philharmonic Orchestra', ko: '도쿄 필하모니 교향악단',
  },
  '大阪交響楽団': {
    zh: '大阪交响乐团', 'zh-Hant': '大阪交響樂團', en: 'Osaka Symphony Orchestra', ko: '오사카 교향악단',
  },
  '大阪フィルハーモニー交響楽団': {
    zh: '大阪爱乐交响乐团', 'zh-Hant': '大阪愛樂交響樂團', en: 'Osaka Philharmonic Orchestra', ko: '오사카 필하모니 교향악단',
  },
  '関西フィルハーモニー管弦楽団': {
    zh: '关西爱乐管弦乐团', 'zh-Hant': '關西愛樂管弦樂團', en: 'Kansai Philharmonic Orchestra', ko: '간사이 필하모니 관현악단',
  },
  '札幌交響楽団': {
    zh: '札幌交响乐团', 'zh-Hant': '札幌交響樂團', en: 'Sapporo Symphony Orchestra', ko: '삿포로 교향악단',
  },
  '新日本フィルハーモニー交響楽団': {
    zh: '新日本爱乐交响乐团', 'zh-Hant': '新日本愛樂交響樂團', en: 'New Japan Philharmonic', ko: '신일본 필하모니 교향악단',
  },
  '兵庫芸術文化センター管弦楽団': {
    zh: '兵库艺术文化中心管弦乐团', 'zh-Hant': '兵庫藝術文化中心管弦樂團', en: 'Hyogo Performing Arts Center Orchestra', ko: '효고 예술문화센터 관현악단',
  },
  '杉並児童合唱団': {
    zh: '杉并儿童合唱团', 'zh-Hant': '杉並兒童合唱團', en: 'Suginami Children’s Choir', ko: '스기나미 어린이 합창단',
  },
  'NHK東京児童合唱団': {
    zh: 'NHK 东京儿童合唱团', 'zh-Hant': 'NHK 東京兒童合唱團', en: 'NHK Tokyo Children’s Choir', ko: 'NHK 도쿄 어린이 합창단',
  },
  '大阪すみよし少年少女合唱団': {
    zh: '大阪住吉少年少女合唱团', 'zh-Hant': '大阪住吉少年少女合唱團', en: 'Osaka Sumiyoshi Boys and Girls Choir', ko: '오사카 스미요시 소년소녀 합창단',
  },
  '三田少年少女合唱団': {
    zh: '三田少年少女合唱团', 'zh-Hant': '三田少年少女合唱團', en: 'Sanda Boys and Girls Choir', ko: '산다 소년소녀 합창단',
  },
  'NHK東京児童合唱団ソリスト': {
    zh: 'NHK 东京儿童合唱团独唱者', 'zh-Hant': 'NHK 東京兒童合唱團獨唱者', en: 'NHK Tokyo Children’s Choir soloist', ko: 'NHK 도쿄 어린이 합창단 독창자',
  },
  '児童合唱団ソリスト': {
    zh: '儿童合唱团独唱者', 'zh-Hant': '兒童合唱團獨唱者', en: 'Children’s choir soloist', ko: '어린이 합창단 독창자',
  },
  '大阪すみよし少年少女合唱団ソリスト': {
    zh: '大阪住吉少年少女合唱团独唱者', 'zh-Hant': '大阪住吉少年少女合唱團獨唱者', en: 'Osaka Sumiyoshi Boys and Girls Choir soloist', ko: '오사카 스미요시 소년소녀 합창단 독창자',
  },
  '合唱団ソリスト': {
    zh: '合唱团独唱者', 'zh-Hant': '合唱團獨唱者', en: 'Choir soloist', ko: '합창단 독창자',
  },
}

/** Keep the Japanese credit as the catalog key and fallback in every view. */
export const ensembleName = (name: string, locale: Locale): string =>
  locale === 'ja' ? name : names[name]?.[locale] ?? name

/** Combine alternate choirs only when all other singers are shared. */
export const alternateChoirs = (vocals: readonly (readonly string[] | undefined)[]) => {
  if (vocals.length < 2) return null
  const choirs = new Set<string>()
  let leads: string[] | undefined
  for (const names of vocals) {
    if (!names) return null
    const choir = names.filter((name) => name.endsWith('合唱団') || name.endsWith('合唱団ソリスト'))
    if (choir.length !== 1) return null
    const others = names.filter((name) => name !== choir[0])
    if (leads && (leads.length !== others.length || leads.some((name) => !others.includes(name)))) return null
    leads ??= others
    choirs.add(choir[0]!)
  }
  return choirs.size > 1 ? { leads: leads ?? [], choirs: [...choirs] } : null
}
