import { z } from 'zod'
import type { Resource } from '../../resource.ts'

const response = z.strictObject({
  generatedAt: z.string(),
  catalogVersion: z.string(),
  summary: z
    .strictObject({
      songs: z.number(),
      performances: z.number(),
      songLists: z.number(),
      videos: z.number(),
      mergedVariants: z.number(),
      mergedSetlistGroups: z.number(),
      songsWithoutVideo: z.number(),
      incompletePerformances: z.number(),
      albumFallbackPerformances: z.number(),
      uncertainLines: z.number(),
      duplicateCandidates: z.number(),
      pendingReview: z.number(),
    })
    .describe('Counts of every gap the report lists.'),
  songsWithoutVideo: z
    .array(
      z.strictObject({
        id: z.number(),
        name: z.string(),
        nameJa: z.string().nullable(),
        nameEn: z.string().nullable(),
        nameZh: z.string().nullable(),
        url: z.string(),
      }),
    )
    .describe('Songs with no PV record.'),
  incompletePerformances: z
    .array(
      z.strictObject({
        id: z.number(),
        name: z.string(),
        nameEn: z.string().nullable(),
        nameZh: z.string().nullable(),
        seriesId: z.number(),
        url: z.string(),
        reason: z.string(),
      }),
    )
    .describe('演出 with no setlist or no date.'),
  albumFallbackPerformances: z
    .array(
      z.strictObject({
        id: z.number(),
        name: z.string(),
        nameEn: z.string().nullable(),
        nameZh: z.string().nullable(),
        seriesId: z.number(),
        url: z.string(),
        albumId: z.number(),
        albumName: z.string(),
        albumUrl: z.string(),
        medium: z.string(),
        notice: z.string(),
      }),
    )
    .describe('演出 whose setlist is a release tracklist.'),
  listsWithoutAnnouncement: z.array(
    z.strictObject({
      id: z.number(),
      name: z.string(),
    }),
  ),
  uncertainLines: z
    .strictObject({
      count: z.number(),
      samples: z.array(
        z.strictObject({
          songListId: z.number(),
          position: z.number(),
          notes: z.string().nullable(),
          performanceIds: z.array(z.number()),
          reasons: z.array(z.string()),
        }),
      ),
    })
    .describe('Setlist lines whose 場次 attribution is still open, with samples.'),
  mismatchedShows: z
    .array(
      z.strictObject({
        performanceId: z.number(),
        songListId: z.number(),
        count: z.number(),
        expected: z.number(),
        reasons: z.array(z.string()),
        name: z.string(),
        nameEn: z.string().nullable(),
        nameZh: z.string().nullable(),
      }),
    )
    .describe('場次 whose attribution disagrees with the schedule.'),
  duplicateCandidates: z
    .array(
      z.strictObject({
        key: z.string(),
        songs: z.array(
          z.strictObject({
            id: z.number(),
            name: z.string(),
          }),
        ),
      }),
    )
    .describe('Songs whose titles look like duplicates.'),
  medleyQuarantine: z.array(
    z.strictObject({ songListId: z.number(), position: z.number(), listedSongId: z.number(), reason: z.string() }),
  ),
  pendingReview: z
    .array(
      z.strictObject({
        performanceId: z.number(),
        name: z.string(),
        nameEn: z.string().optional(),
        nameZh: z.string().optional(),
        status: z.string(),
        resolution: z.string(),
      }),
    )
    .describe('演出 whose setlist attribution is still open.'),
  note: z.string().nullable(),
})

export default {
  key: 'qualityReport',
  summary: 'Data-quality report (missing PVs, album fallbacks, doubts)',
  reference: 'reports',
  response,
  example: {
    generatedAt: '2027-01-01T01:16:09.999Z',
    catalogVersion: 'd7e8accd81ca6330',
    summary: {
      songs: 600,
      performances: 240,
      songLists: 80,
      videos: 1737,
      mergedVariants: 19,
      mergedSetlistGroups: 22,
      songsWithoutVideo: 118,
      incompletePerformances: 18,
      albumFallbackPerformances: 26,
      uncertainLines: 151,
      duplicateCandidates: 8,
      pendingReview: 0,
    },
    songsWithoutVideo: [],
    incompletePerformances: [],
    albumFallbackPerformances: [],
    listsWithoutAnnouncement: [],
    uncertainLines: { count: 151, samples: [] },
    mismatchedShows: [],
    duplicateCandidates: [],
    medleyQuarantine: [],
    pendingReview: [],
    note: '缺失数据不会补造：songsWithoutVideo 只列 VocaDB 曲目，播放量快照为空时不估算。',
  },
  /** Emit the JSON records owned by this resource. */
  build: ({
    generatedAt,
    version,
    catalog,
    variants,
    merges,
    songsWithoutVideo,
    incompletePerformances,
    albumFallbackPerformances,
    uncertainLines,
    duplicateCandidates,
    review,
    performances,
    localizedPerformanceOf,
  }) => [
    {
      body: {
        generatedAt,
        catalogVersion: version,
        summary: {
          songs: catalog.songs.length,
          performances: catalog.performances.length,
          songLists: catalog.songLists.length,
          videos: catalog.videos.length,
          mergedVariants: variants.size,
          mergedSetlistGroups: merges.size,
          songsWithoutVideo: songsWithoutVideo.length,
          incompletePerformances: incompletePerformances.length,
          albumFallbackPerformances: albumFallbackPerformances.length,
          uncertainLines: uncertainLines.length,
          duplicateCandidates: duplicateCandidates.length,
          pendingReview: catalog.performanceSetlists.filter((row) => row.pending_review === 1).length,
        },
        songsWithoutVideo,
        incompletePerformances,
        albumFallbackPerformances,
        listsWithoutAnnouncement: catalog.songLists
          .filter((row) => row.source === 'vocadb' && row.announced_at === null)
          .map((row) => ({ id: row.id, name: row.name })),
        uncertainLines: {
          count: uncertainLines.length,
          samples: uncertainLines.slice(0, 50).map((line) => ({
            songListId: line.songListId,
            position: line.position,
            notes: line.notes,
            performanceIds: line.performanceIds,
            reasons: line.reasons,
          })),
        },
        mismatchedShows: review.shows.map((row) => {
          const performance = performances.get(row.performanceId)
          return {
            ...row,
            name: performance?.name ?? String(row.performanceId),
            ...(performance === undefined ? {} : localizedPerformanceOf(performance)),
          }
        }),
        duplicateCandidates,
        medleyQuarantine: catalog.medleyQuarantine.map((row) => ({
          songListId: row.song_list_id,
          position: row.position,
          listedSongId: row.listed_song_id,
          reason: row.reason,
        })),
        pendingReview: catalog.performanceSetlists
          .filter((row) => row.pending_review === 1)
          .map((row) => {
            const performance = performances.get(row.performance_id)
            return {
              performanceId: row.performance_id,
              name: performance?.name ?? String(row.performance_id),
              ...(performance === undefined ? {} : localizedPerformanceOf(performance)),
              status: row.status,
              resolution: row.resolution,
            }
          }),
        note: '缺失数据不会补造：songsWithoutVideo 只列 VocaDB 曲目，播放量快照为空时不估算。',
      },
    },
  ],
} satisfies Resource
