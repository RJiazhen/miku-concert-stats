import type { TimelineAsset } from './timeline-api.ts'

/** Recognizes two complete series/year labels, leaving city and show qualifiers to the chat tools. */
export const parseOverlapQuestion = (text: string) => {
  const match = /^(?:请问)?([^\d]+)(20\d{2})(?:和|与|跟|、)([^\d]+)(20\d{2})(?:有(?:什么|哪些))?(?:一样|相同|共同|重复|重合)(?:的)?(?:歌曲?|曲目)[?？。]?$/u.exec(text.replace(/\s/g, ''))
  if (!match) return null
  return [
    { label: match[1]!, year: match[2]! },
    { label: match[3]!, year: match[4]! },
  ] as const
}

/** Intersects distinct song IDs from recorded shows, declining unknown or ambiguous series. */
export const answerOverlap = (pair: NonNullable<ReturnType<typeof parseOverlapQuestion>>, asset: TimelineAsset) => {
  /** Collects each song once across all cities in one series and calendar year. */
  const collect = ({ label, year }: typeof pair[number]) => {
    const series = asset.series.filter((row) => [row.nameZh, row.nameEn, row.name].some(
      (name) => name.replace(/\s/g, '').toLowerCase() === label.toLowerCase(),
    ))
    if (series.length !== 1) return null
    const ids = new Set<number>()
    for (const row of asset.performances) {
      if (row.seriesId !== series[0]!.id || row.role !== 'show' || !row.startDate?.startsWith(year)) continue
      for (const show of row.shows) {
        for (const id of show.songs) ids.add(id)
      }
    }
    return ids.size ? ids : null
  }

  const left = collect(pair[0])
  const right = collect(pair[1])
  if (!left || !right) return null
  const songs = asset.songs.filter(({ id }) => left.has(id) && right.has(id))
  if (!songs.length) return '按已收录的各场歌单，两边没有共同曲目。'
  const titles = songs.map(({ name }) => `《${name}》`).join('、')
  return `按已收录的各场歌单，两边都至少演唱过一次的歌曲有 **${songs.length} 首**：${titles}。`
}
