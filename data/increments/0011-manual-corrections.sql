-- Hand-maintained corrections to VocaDB rows that 0001 keeps rewriting.
--
-- 0001, 0004 and 0005 are regenerated (0001 / 0004) or re-run (0005) on every collect, so every
-- statement here runs after them. All statements are idempotent: a second run matches nothing.
--
--   1. Display-name fixes  — 13120 MIKU WITH YOU 2026 in Shanghai
--   2. ハジメテノオト Short version (389595) merged into 10951 and dropped
--   3. 初音ミクの消失 -DEAD END- (2925) merged into 295872 and dropped
--   4. 2025 JAPAN LIVE TOUR display names and venues (series 799)
--   5. 2010 感謝祭 venue (2520) corrected from the renamed VocaDB venue entity
--   6. 2017 未来有你 (1619) renamed from the old `HATSUNE MIKU with YOU` branding
--   7. 2027 symphony (13209 / 13210) branding and Tokyo date
--
-- Each section explains why; sources are in the section comments.


BEGIN;
-- Manual corrections to catalog rows whose VocaDB fields are incomplete or ambiguous.
-- 0001 deletes and rewrites every catalog row, so these UPDATEs have to run after it, and
-- they are idempotent: running twice leaves the same values.
--
-- 13120  MIKU WITH YOU 2026
--   VocaDB names the Shanghai event `MIKU WITH YOU 2026` with no city, because until 2026 the
--   series had a single stop. The series now also plays Chengdu (3000000001), so the 上海 stop
--   needs its city in the name to stay distinguishable; 2024 and 2025 stops follow the same
--   `MIKU WITH YOU <year> in <city>` shape upstream.
--   Sources: https://vocadb.net/E/13120 (upstream name), https://w.atwiki.jp/hmiku/pages/79886.html
--            (上海静安体育中心, 2 days x day/night)
UPDATE performances
   SET name = 'MIKU WITH YOU 2026 in Shanghai',
       name_ja = '初音未来·未来有你2026演唱会 上海站',
       series_suffix = 'in Shanghai'
 WHERE id = 13120;

-- Drops the VocaDB Short version of ハジメテノオト (389595) from the catalog.
--
-- Why: the song only entered the catalog through the 初音ミクシンフォニー album tracklists.
-- `scripts/vocadb/album-setlists.ts` follows `originalVersionId` to the chain root, and that root
-- is the 136 s Short version. Every シンフォニー setlist page on 初音ミク Wiki lists the full song
-- (e.g. https://w.atwiki.jp/hmiku/pages/80167.html), and no other 演出 ever played the Short
-- version, so the entry has no performance to describe. Merge it into 10951 and remove it.
--
-- 0004 rewrites these rows on every `pnpm collect:albums`, so this file runs last and is
-- idempotent: after the first run the UPDATEs match nothing and the DELETEs are no-ops.
UPDATE setlist_item_songs SET song_id = 10951 WHERE song_id = 389595;
UPDATE performance_show_setlist_items SET song_id = 10951 WHERE song_id = 389595;
DELETE FROM song_producers WHERE song_id = 389595;
DELETE FROM song_vocalists WHERE song_id = 389595;
DELETE FROM videos WHERE song_id = 389595;
DELETE FROM songs WHERE id = 389595;

-- Drops the VocaDB entry `初音ミクの消失 -DEAD END-` (2925) and points every reference at the
-- performed version (295872, the 110 s Short version).
--
-- Why: concerts never played -DEAD END-. MIKU EXPO 2016 Tokyo, マジカルミライ 2023
-- (about 2 min 40 s after the live arrangement) and 初音ミク×鼓童 2017 all perform the Short
-- version, and `performance_show_setlist_items` has 0 rows for 2925. The 9 rows that do point at
-- 2925 are the VocaDB songLists and the 39's Giving Day / 鼓童 increments, which the 百科 curation
-- overwrote anyway; repointing them keeps the listed-song layer consistent.
--
-- 0001, 0004 and 0005 rewrite the 2925 rows every time they run, so this file runs last and is
-- idempotent: after the first run the UPDATEs match nothing and the DELETEs are no-ops.
UPDATE setlist_items SET listed_song_id = 295872 WHERE listed_song_id = 2925;
UPDATE setlist_item_songs SET song_id = 295872 WHERE song_id = 2925;
UPDATE performance_show_setlist_items SET song_id = 295872 WHERE song_id = 2925;
DELETE FROM song_producers WHERE song_id = 2925;
DELETE FROM song_vocalists WHERE song_id = 2925;
DELETE FROM videos WHERE song_id = 2925;
DELETE FROM songs WHERE id = 2925;

-- 799  初音ミク JAPAN LIVE TOUR 2025 〜BLOOMING〜
--   VocaDB names the series and its events `JAPAN TOUR 2025` and leaves every venue empty.
--   The official site, the atwiki setlist page and the ticket listings all write
--   `JAPAN LIVE TOUR 2025`; the venues below are from the same atwiki schedule. Display-only
--   correction, runs after 0001 rewrites the rows and is idempotent.
--   Sources: https://piapro.net/japantour2025/
--            https://w.atwiki.jp/hmiku/pages/67158.html (schedule and venues)
UPDATE series
   SET name = '初音ミク JAPAN LIVE TOUR 2025 ～BLOOMING～',
       name_ja = '初音ミク JAPAN LIVE TOUR 2025 ～BLOOMING～'
 WHERE id = 799;
UPDATE performances
   SET name = REPLACE(REPLACE(name, 'JAPAN TOUR 2025', 'JAPAN LIVE TOUR 2025'), '〜', '～'),
       name_ja = REPLACE(REPLACE(name_ja, 'JAPAN TOUR 2025', 'JAPAN LIVE TOUR 2025'), '〜', '～'),
       country_code = 'JP'
 WHERE series_id = 799;
UPDATE performances SET venue_name = 'Zepp Namba' WHERE id = 8380;
UPDATE performances SET venue_name = 'Zepp Nagoya' WHERE id = 8381;
UPDATE performances SET venue_name = 'Zepp Fukuoka' WHERE id = 8382;
UPDATE performances SET venue_name = 'Zepp Haneda' WHERE id = 8383;
UPDATE performances SET venue_name = 'レクザムホール 大ホール' WHERE id = 8384;
UPDATE performances SET venue_name = 'Zepp Sapporo' WHERE id = 8385;
UPDATE performances SET venue_name = '那覇文化芸術劇場なはーと 大劇場' WHERE id = 8386;

-- 2520  ミクの日感謝祭39's Giving Day
--   VocaDB links the venue entity whose current name is `Zepp Haneda`, but the 2010 concert was at
--   Zepp Tokyo in Odaiba (the venue closed in 2022; the entity was later reused/renamed). The wiki
--   schedule and the official archive both name Zepp Tokyo, so the display name follows them.
--   Sources: https://w.atwiki.jp/hmiku/pages/67147.html
--            http://miku.sega.jp/39/mikufes.html
UPDATE performances SET venue_name = 'Zepp Tokyo' WHERE id = 2520;

-- 1619  HATSUNE MIKU with YOU 2017 CHINA FESTIVAL
--   VocaDB still carries the old `HATSUNE MIKU with YOU 2017 CHINA FESTIVAL` branding. The name
--   does not contain the series label `MIKU WITH YOU`, so the zh-CN display never swaps in
--   `未来有你` and the row stays English while every other stop reads `未来有你 <year> <city>`.
--   Rename it to the same shape as 2018-2026 (`MIKU WITH YOU <year> in <city>`), keeping the
--   official Chinese name in name_ja. Display-only; venue, date and song list stay untouched.
--   Sources: https://vocadb.net/E/1619
--            https://zh.moegirl.org.cn/未来有你·初音未来2017演唱会 (上海新国际博览中心, 2017-11-25)
UPDATE performances
   SET name = 'MIKU WITH YOU 2017 in Shanghai'
 WHERE id = 1619;

-- 13209 / 13210  初音ミクシンフォニー 2027 featuring 39ch
--   VocaDB created both stops as Draft with only `初音ミクシンフォニー 2027 <city>` and left
--   Tokyo's start_date empty. The official tour page and the 2026-12-01 announcement publish
--   the full `2027 featuring 39ch` branding and both dates, so the display names and Tokyo's
--   date follow them. Venue and upstream `vocadb_status` stay untouched.
--   Sources: https://sp.wmg.jp/mikusymphony/2027featuring39ch/
--            https://x.com/mikusymphony/status/2127704411732598901
UPDATE performances
   SET name = '初音ミクシンフォニー 2027 featuring 39ch 横浜',
       name_ja = '初音ミクシンフォニー 2027 featuring 39ch 横浜'
 WHERE id = 13209;
UPDATE performances
   SET name = '初音ミクシンフォニー 2027 featuring 39ch 東京',
       name_ja = '初音ミクシンフォニー 2027 featuring 39ch 東京',
       start_date = '2027-04-10'
 WHERE id = 13210;
-- VocaDB artist credits for the YOZORA songs added by 0009.
INSERT OR IGNORE INTO song_vocalists (song_id, name, role) VALUES
(683964, '初音ミク', 'lead'), (839298, '初音ミク', 'lead'), (1036302, '初音ミク', 'lead');
INSERT OR IGNORE INTO song_producers (song_id, artist_id, name, roles) VALUES
(683964, 494, 'まらしぃ', 'producer, composer'),
(683964, 59029, 'KOUICHI', 'producer, arranger'),
(683964, 5658, 'びび', 'producer, voicemanipulator'),
(839298, 445, 'かめりあ', 'producer'),
(1036302, 179, 'emon(Tes.)', 'producer');
-- Symphony schedules, local opening times of the performances (not doors).
UPDATE performances SET name = '初音ミクシンフォニー 2018-2019 横浜市',
  name_ja = '初音ミクシンフォニー 2018-2019 横浜市' WHERE id = 2504;
UPDATE performances SET showtime_local = '19:00', timezone = 'Asia/Tokyo',
  time_evidence = 'https://x.com/mikusymphony/status/1960300856122716609' WHERE id = 2957;
UPDATE performances SET showtime_local = '19:00', timezone = 'Asia/Tokyo',
  time_evidence = 'https://wmg.jp/hatsune-miku-symphony/news/79165' WHERE id = 2958;
UPDATE performances SET showtime_local = '19:00', timezone = 'Asia/Tokyo',
  time_evidence = 'https://x.com/mikusymphony/status/935693687937384448' WHERE id = 2959;
UPDATE performances SET showtime_local = '18:00', timezone = 'Asia/Tokyo',
  time_evidence = 'https://x.com/mikusymphony/status/1066122486708764672' WHERE id = 2504;
UPDATE performances SET showtime_local = '19:00', timezone = 'Asia/Tokyo',
  time_evidence = 'https://x.com/mikusymphony/status/1039821495172624384' WHERE id = 2960;
UPDATE edition_premieres SET premiere_showtime_local =
  (SELECT showtime_local FROM performances WHERE id = premiere_performance_id)
WHERE premiere_performance_id IN (2957, 2958, 2959, 2504, 2960);
-- The 2019 programme lists Nostalogic without a mix suffix. Keep the existing catalog link.
UPDATE performance_show_setlist_items SET performed_title = 'Nostalogic'
WHERE performance_id IN (2870, 2871) AND song_id = 63663;
-- Miku Symphony 2019 and 2020. See docs/symphony-2019-2020.md for discrepancies.
UPDATE performances SET timezone = 'Asia/Tokyo',
  time_evidence = 'https://github.com/zhongyun-mikufan/mikuonly-data/pull/43',
  showtime_local = CASE id WHEN 2870 THEN '18:00' ELSE '19:00' END
WHERE id IN (2870, 2871);
UPDATE performances SET timezone = 'Asia/Tokyo',
  time_evidence = 'https://github.com/zhongyun-mikufan/mikuonly-data/pull/44',
  showtime_local = CASE WHEN id = 2956 THEN '19:00' END
WHERE id IN (2954, 2955, 2956);
UPDATE performances SET start_date = '2020-11-27' WHERE id = 2956;
UPDATE performance_show_setlists SET showtime_local = CASE
  WHEN half = 'night' THEN '18:00'
  WHEN performance_id = 2954 THEN '13:30'
  ELSE '14:00' END
WHERE performance_id IN (2954, 2955) AND half IN ('day', 'night');
UPDATE edition_premieres SET premiere_showtime_local = CASE premiere_performance_id
  WHEN 2870 THEN '18:00' WHEN 2954 THEN '13:30' END
WHERE premiere_performance_id IN (2870, 2954);
-- Symphony 2021. One 18:00 show per city, confirmed against the reviewed event records.
UPDATE performances SET showtime_local = '18:00', timezone = 'Asia/Tokyo',
  time_evidence = 'mikuonly-data: ' || CASE id
    WHEN 3710 THEN 'EVT-SYMPHONY-20210920-N' ELSE 'EVT-SYMPHONY-20211120' END
WHERE id IN (3710, 3869);
UPDATE edition_premieres SET premiere_showtime_local = '18:00'
WHERE premiere_performance_id IN (3710, 3869);
-- The upload label describes the video. Use the song title from mikuonly-data SONG-0571.
UPDATE songs SET name = '怪人', name_ja = '怪人', name_en = 'The Phantom'
WHERE id = 381464;
-- Symphony 2022–2026-2027, mikuonly-data PRs #46–51 (JST).
UPDATE performances SET start_date = '2023-12-23' WHERE id = 4879;
UPDATE performances SET showtime_local = NULL, timezone = 'Asia/Tokyo', time_evidence = 'mikuonly-data: EVT-SYMPHONY-20220702' WHERE id = 4322;
UPDATE edition_premieres SET premiere_showtime_local = '14:00' WHERE premiere_performance_id = 4322;
UPDATE performance_show_setlists SET showtime_local = '14:00' WHERE performance_id = 4322 AND half = 'day';
UPDATE performance_show_setlists SET showtime_local = '18:30' WHERE performance_id = 4322 AND half = 'night';
UPDATE performances SET showtime_local = '18:00', timezone = 'Asia/Tokyo', time_evidence = 'mikuonly-data: EVT-SYMPHONY-20220925' WHERE id = 4808;
UPDATE edition_premieres SET premiere_showtime_local = '18:00' WHERE premiere_performance_id = 4808;
UPDATE performances SET showtime_local = '15:30', timezone = 'Asia/Tokyo', time_evidence = 'mikuonly-data: EVT-SYMPHONY-20221123' WHERE id = 4814;
UPDATE edition_premieres SET premiere_showtime_local = '15:30' WHERE premiere_performance_id = 4814;
UPDATE performances SET showtime_local = '19:00', timezone = 'Asia/Tokyo', time_evidence = 'mikuonly-data: EVT-SYMPHONY-20230829' WHERE id = 4877;
UPDATE edition_premieres SET premiere_showtime_local = '19:00' WHERE premiere_performance_id = 4877;
UPDATE performances SET showtime_local = '18:00', timezone = 'Asia/Tokyo', time_evidence = 'mikuonly-data: EVT-SYMPHONY-20231014' WHERE id = 4878;
UPDATE edition_premieres SET premiere_showtime_local = '18:00' WHERE premiere_performance_id = 4878;
UPDATE performances SET showtime_local = '18:00', timezone = 'Asia/Tokyo', time_evidence = 'mikuonly-data: EVT-SYMPHONY-20231223' WHERE id = 4879;
UPDATE edition_premieres SET premiere_showtime_local = '18:00' WHERE premiere_performance_id = 4879;
UPDATE performances SET showtime_local = NULL, timezone = 'Asia/Tokyo', time_evidence = 'mikuonly-data: EVT-SYMPHONY-20240427' WHERE id = 12709;
UPDATE edition_premieres SET premiere_showtime_local = '14:00' WHERE premiere_performance_id = 12709;
UPDATE performance_show_setlists SET showtime_local = '14:00' WHERE performance_id = 12709 AND half = 'day';
UPDATE performance_show_setlists SET showtime_local = '18:30' WHERE performance_id = 12709 AND half = 'night';
UPDATE performances SET showtime_local = '18:00', timezone = 'Asia/Tokyo', time_evidence = 'mikuonly-data: EVT-SYMPHONY-20241005' WHERE id = 8033;
UPDATE edition_premieres SET premiere_showtime_local = '18:00' WHERE premiere_performance_id = 8033;
UPDATE performances SET showtime_local = '18:00', timezone = 'Asia/Tokyo', time_evidence = 'mikuonly-data: EVT-SYMPHONY-20241229' WHERE id = 8035;
UPDATE edition_premieres SET premiere_showtime_local = '18:00' WHERE premiere_performance_id = 8035;
UPDATE performances SET showtime_local = NULL, timezone = 'Asia/Tokyo', time_evidence = 'mikuonly-data: EVT-SYMPHONY-20250211' WHERE id = 8037;
UPDATE edition_premieres SET premiere_showtime_local = '14:00' WHERE premiere_performance_id = 8037;
UPDATE performance_show_setlists SET showtime_local = '14:00' WHERE performance_id = 8037 AND half = 'day';
UPDATE performance_show_setlists SET showtime_local = '18:30' WHERE performance_id = 8037 AND half = 'night';
UPDATE performances SET showtime_local = '16:00', timezone = 'Asia/Tokyo', time_evidence = 'mikuonly-data: EVT-SYMPHONY-20250412' WHERE id = 8710;
UPDATE edition_premieres SET premiere_showtime_local = '16:00' WHERE premiere_performance_id = 8710;
UPDATE performances SET showtime_local = '19:00', timezone = 'Asia/Tokyo', time_evidence = 'mikuonly-data: EVT-SYMPHONY-20250706' WHERE id = 8711;
UPDATE edition_premieres SET premiere_showtime_local = '19:00' WHERE premiere_performance_id = 8711;
UPDATE performances SET showtime_local = '18:00', timezone = 'Asia/Tokyo', time_evidence = 'mikuonly-data: EVT-SYMPHONY-20251004' WHERE id = 9267;
UPDATE edition_premieres SET premiere_showtime_local = '18:00' WHERE premiere_performance_id = 9267;
UPDATE performance_show_setlist_items SET performed_title = 'ぽっぴっぽー（Grand Finale）' WHERE performance_id = 9267 AND position = 29;
UPDATE performances SET showtime_local = '18:00', timezone = 'Asia/Tokyo', time_evidence = 'mikuonly-data: EVT-SYMPHONY-20251227' WHERE id = 9276;
UPDATE edition_premieres SET premiere_showtime_local = '18:00' WHERE premiere_performance_id = 9276;
UPDATE performance_show_setlist_items SET performed_title = 'ぽっぴっぽー（Grand Finale）' WHERE performance_id = 9276 AND position = 29;
UPDATE performances SET showtime_local = '14:00', timezone = 'Asia/Tokyo', time_evidence = 'mikuonly-data: EVT-SYMPHONY-20260620' WHERE id = 12713;
UPDATE edition_premieres SET premiere_showtime_local = '14:00' WHERE premiere_performance_id = 12713;
UPDATE performance_show_setlist_items SET performed_title = 'ピアノ協奏曲 第5番「皇帝」第1楽章（短縮版）' WHERE performance_id = 12713 AND position = 7;
UPDATE performances SET showtime_local = '19:00', timezone = 'Asia/Tokyo', time_evidence = 'mikuonly-data: EVT-SYMPHONY-20260705' WHERE id = 12714;
UPDATE edition_premieres SET premiere_showtime_local = '19:00' WHERE premiere_performance_id = 12714;
UPDATE performances SET showtime_local = '18:00', timezone = 'Asia/Tokyo', time_evidence = 'mikuonly-data: EVT-SYMPHONY-20261010' WHERE id = 12739;
UPDATE edition_premieres SET premiere_showtime_local = '18:00' WHERE premiere_performance_id = 12739;
COMMIT;
