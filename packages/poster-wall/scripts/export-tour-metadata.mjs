/**
 * Exports the tour facts behind the showcase posters into `src/data/tour-metadata.json`.
 *
 * The demo ships only artwork, so the dialog's series label, tour name, dates, shows, cities,
 * and tour link come from the sibling `miku-concert-stats` checkout. Name localization reuses
 * that project's own helpers, so the demo prints exactly what the real wall prints.
 *
 * Usage (from this repo):
 *   node --experimental-strip-types scripts/export-tour-metadata.mjs ../../main
 * The argument is the `miku-concert-stats` checkout; `MIKU_PARENT` works too.
 */
import site from '../../../shared/site.json' with { type: 'json' }
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import console from 'node:console'
import process from 'node:process'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

/** Locales the site supports, in switcher order. */
const LOCALES = ['zh', 'zh-Hant', 'ja', 'ko', 'en']
/** Languages that keep the catalog (Japanese) tour name untouched. */
const KEEPS_CATALOG_NAME = new Set(['ja', 'ko'])
/** A four-digit year inside a tour name, the same pattern the site matches. */
const SERIES_YEAR = /(?:19|20)\d{2}/
/** Two languages share a picked value when the site has no translation for the first. */
const LOCALE_FALLBACK = { 'zh-Hant': 'zh', ko: 'ja' }

/** Reads and parses one JSON file from the parent checkout. */
const readJson = async (file) => JSON.parse(await readFile(file, 'utf8'))

/** Picks the value for `locale`, falling back to the site's own fallback language. */
const pick = (values, locale) => values[locale] ?? values[LOCALE_FALLBACK[locale]] ?? values.ja

/**
 * Localizes a tour name the way the site does: Japanese keeps the registry text, the other
 * languages translate the series label and the place names inside it.
 */
const localizeName = (name, seriesName, tools, locale) => {
  if (KEEPS_CATALOG_NAME.has(locale)) return name
  const year = name.match(SERIES_YEAR)?.[0]
  const withSeries = tools.localizeSeriesInName(name, seriesName, year === undefined ? null : Number(year), tools.seriesTitles, locale)
  return tools.localizePlaceNames(withSeries, tools.places, locale)
}

/** One city label per language, mirroring the site's city picker. */
const cityLabels = (city, tools) => {
  const ja = city.originalNames?.find((name) => /[\u0080-\uffff]/.test(name)) ?? city.cityEn ?? city.city
  const zh = city.city ?? ja
  const en = city.cityEn ?? ja
  return {
    ja,
    ko: ja,
    zh,
    'zh-Hant': tools.placeNames['zh-Hant']?.[en] ?? zh,
    en,
  }
}

/** Formats the tour's calendar span, or null when every stop is undated. */
const dateRange = (firstDate, lastDate) => {
  if (firstDate === null) return null
  return lastDate === null || lastDate === firstDate ? firstDate : `${firstDate}/${lastDate}`
}

const parent = path.resolve(process.argv[2] ?? process.env.MIKU_PARENT ?? path.join('..', 'main'))
const sharedDir = path.join(parent, 'shared')
const shared = (file) => pathToFileURL(path.join(sharedDir, file)).href

const seriesModule = await import(shared('series-titles.ts'))
const placeModule = await import(shared('place-names.ts'))

const tools = {
  localizeSeriesInName: seriesModule.localizeSeriesInName,
  localizeSeriesName: seriesModule.localizeSeriesName,
  localizePlaceNames: placeModule.localizePlaceNames,
  seriesTitles: seriesModule.parseSeriesTitles({
    zh: await readJson(path.join(parent, 'data', 'series-titles.zh-CN.json')),
    'zh-Hant': await readJson(path.join(parent, 'data', 'series-titles.zh-Hant.json')),
    en: await readJson(path.join(parent, 'data', 'series-titles.en.json')),
  }),
  places: placeModule.parsePlaceNames({
    zh: await readJson(path.join(parent, 'data', 'place-names.zh-CN.json')),
    'zh-Hant': await readJson(path.join(parent, 'data', 'place-names.zh-Hant.json')),
    en: await readJson(path.join(parent, 'data', 'place-names.en.json')),
  }),
  placeNames: {
    zh: await readJson(path.join(parent, 'data', 'place-names.zh-CN.json')),
    'zh-Hant': await readJson(path.join(parent, 'data', 'place-names.zh-Hant.json')),
    en: await readJson(path.join(parent, 'data', 'place-names.en.json')),
  },
}

/** Tour JSON files the parent's built API exposes, keyed by tour id. */
const tourDir = path.join(parent, 'public', 'api', 'v1', 'tours')
const tourIds = new Set((await readdir(tourDir)).filter((file) => file.endsWith('.json')).map((file) => file.replace(/\.json$/, '')))
const cities = (await readJson(path.join(parent, 'public', 'api', 'v1', 'cities.json'))).cities
/** Performance id → the city entry it belongs to. */
const cityByPerformance = new Map(cities.flatMap((city) => city.performances.map((performance) => [performance.id, city])))

/** Poster stems are tour ids, except artwork shared by several stops (`tour-2`, `tour-4`). */
const tourIdFor = (stem) => tourIds.has(stem) ? stem : stem.replace(/-\d+$/, '')

const posterDir = path.resolve('posters-source')
const stems = (await readdir(posterDir))
  .filter((file) => /\.(jpe?g|png|webp)$/i.test(file))
  .map((file) => path.parse(file).name)
  .sort()

const tours = {}
for (const stem of stems) {
  const tourId = tourIdFor(stem)
  const file = path.join(tourDir, `${tourId}.json`)
  const loaded = tourIds.has(tourId) ? (await readJson(file)).tour : null
  if (loaded === null) {
    console.warn(`no tour JSON for ${stem} (${tourId})`)
    continue
  }
  const seriesName = loaded.series?.name ?? ''
  const performances = loaded.performances ?? []
  const cityList = []
  for (const performance of performances) {
    const city = cityByPerformance.get(performance.id)
    if (city !== undefined && !cityList.includes(city)) cityList.push(city)
  }
  const citiesByLocale = Object.fromEntries(LOCALES.map((locale) => [locale, cityList.map((city) => pick(cityLabels(city, tools), locale))]))
  // A stop without a checked city (online streams) still needs a place line: fall back to its venue.
  if (cityList.length === 0) {
    for (const locale of LOCALES) {
      citiesByLocale[locale] = performances.map((performance) => locale === 'en' ? performance.venueEn ?? performance.venue : performance.venue).filter(Boolean)
    }
  }
  tours[stem] = {
    tourId,
    href: loaded.url ?? `https://${site.host}/tours/${tourId}`,
    shows: loaded.showCount ?? performances.length,
    hasSetlist: performances.some((performance) => performance.hasSetlist === true),
    cancelled: performances.length > 0 && performances.every((performance) => performance.status === 'cancelled'),
    dates: dateRange(loaded.firstDate ?? null, loaded.lastDate ?? null),
    label: Object.fromEntries(LOCALES.map((locale) => [locale, localizeName(loaded.name, seriesName, tools, locale)])),
    series: Object.fromEntries(LOCALES.map((locale) => [locale, tools.localizeSeriesName(tools.seriesTitles, seriesName, locale)])),
    cities: citiesByLocale,
  }
}

const output = path.resolve('src', 'data', 'tour-metadata.json')
await mkdir(path.dirname(output), { recursive: true })
await writeFile(output, `${JSON.stringify({ source: 'miku-concert-stats public/api/v1', tours }, null, 2)}\n`)
console.log(`wrote ${Object.keys(tours).length} tour record(s) to ${path.relative(process.cwd(), output)}`)
