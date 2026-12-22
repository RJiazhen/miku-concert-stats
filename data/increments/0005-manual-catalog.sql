-- Hand-maintained catalog rows for concerts and series VocaDB does not carry.
--
-- 0001 deletes and rewrites every VocaDB catalog row, so this file runs after it.
-- Every INSERT is INSERT OR IGNORE: once `pnpm collect` writes the same upstream row into
-- 0001, the matching statement becomes a no-op and the row is not duplicated.
--
-- Sections, in file order:
--   1. ミクの日感謝祭39's Giving Day (VocaDB event 2520, standalone upstream event)
--   2. 初音ミク×鼓童 (VocaDB series 255)
--   3. MIKU WITH YOU 2026 in Chengdu (no VocaDB event)
--   4. デコミク LIVE starring 初音ミク『Hello』 (VocaDB event 9401, no series upstream)
--   5. Standalone lives with no VocaDB event at all
--   6. 初音ミクコンサート 最後のミクの日感謝祭 (no VocaDB event, filed under series 219)
--
-- Ids from 3,000,000,000 up are reserved for 演出 VocaDB does not list
-- (shared/repertoire.ts: LOCAL_PERFORMANCE_ID_BASE); local series ids start at 900,000,000.
-- Sources and per-row notes travel with each section below.


BEGIN;
-- Standalone VocaDB event that the collector now files under a recorded series.
-- Event 2520 has no series upstream; scripts/vocadb/collect.ts STANDALONE_EVENTS maps it to 219:2010.
-- Sources: https://vocadb.net/E/2520 and https://vocadb.net/L/3952. License: https://wiki.vocadb.net/docs/license
-- Retrieved: 2026-11-04T06:10:03.729Z
-- INSERT OR IGNORE makes this file a no-op once 0001 already carries the same rows.
INSERT OR IGNORE INTO performances (id, series_id, name, name_ja, venue_name, country_code, start_date, end_date, showtime_local, timezone, time_precision, time_evidence, role, series_number, series_suffix, song_list_id, vocadb_status, source_url, retrieved_at) VALUES
(2520, 219, 'ミクの日感謝祭39''s Giving Day', 'ミクの日感謝祭39''s Giving Day', 'Zepp Haneda', 'JP', '2010-03-09', NULL, NULL, NULL, 'day', NULL, 'show', 2010, NULL, 3952, 'Finished', 'https://vocadb.net/E/2520', '2026-11-04T06:10:03.729Z');
INSERT OR IGNORE INTO performance_links (performance_id, url, description) VALUES
(2520, 'http://miku.sega.jp/39/mikufes.html', 'Official website'),
(2520, 'https://dic.nicovideo.jp/a/%E3%83%9F%E3%82%AF%E3%81%AE%E6%97%A5%E6%84%9F%E8%AC%9D%E7%A5%AD', 'NicoNicoPedia'),
(2520, 'https://vocaloid.fandom.com/wiki/Miku_no_Hi_Kanshasai_39%27s_Giving_Day', 'Vocaloid Wiki');
INSERT OR IGNORE INTO edition_premieres (series_id, series_number, premiere_performance_id, premiere_date, premiere_showtime_local, rule) VALUES
(219, 2010, 2520, '2010-03-09', NULL, 'Earliest start_date among role=show for the same series_id and series_number. role=broadcast is excluded. Equal dates prefer the lower performance id. VocaDB dates are day precision and are not replaced by later livestream dates.');
INSERT OR IGNORE INTO song_lists (id, name, featured_category, source_url, retrieved_at, announced_at) VALUES
(3952, 'ミクの日感謝祭 39''s Giving Day Project DIVA presents 初音ミク・ソロコンサート～こんばんは、初音ミクです。〜', 'Concerts', 'https://vocadb.net/L/3952', '2026-11-04T06:10:03.729Z', NULL);
INSERT OR IGNORE INTO songs (id, name, name_ja, name_en, artist_string, song_type, publish_date, length_seconds, source_url, retrieved_at) VALUES
(10951, 'ハジメテノオト', 'ハジメテノオト', 'The First Sound', 'malo feat. 初音ミク', 'Remix', '2007-10-13', 314, 'https://vocadb.net/S/10951', '2026-11-04T06:10:03.729Z'),
(2321, 'Project Diva desu.', NULL, NULL, 'うたたP, ProjectDIVAチャンネル feat. 初音ミク', 'Original', '2009-10-31', 178, 'https://vocadb.net/S/2321', '2026-11-04T06:10:03.729Z'),
(1326, 'ワールドイズマイン', 'ワールドイズマイン', 'World is Mine', 'ryo, supercell feat. 初音ミク', 'Original', '2008-05-31', 255, 'https://vocadb.net/S/1326', '2026-11-04T06:10:03.729Z'),
(2915, 'えれくとりっく・えんじぇぅ', 'えれくとりっく・えんじぇぅ', 'Electric Angel', 'ヤスオ feat. 初音ミク', 'Remix', '2007-10-10', 196, 'https://vocadb.net/S/2915', '2026-11-04T06:10:03.729Z'),
(1340, 'サウンド', 'サウンド', 'sound', 'baker feat. 初音ミク', 'Remaster', '2007-11-21', 188, 'https://vocadb.net/S/1340', '2026-11-04T06:10:03.729Z'),
(7839, '恋スルVOC@LOID', '恋スルVOC@LOID', 'VOC@LOID in Love', 'OSTER project feat. 初音ミク', 'Remaster', '2007-09-13', 298, 'https://vocadb.net/S/7839', '2026-11-04T06:10:03.729Z'),
(2943, 'Dear cocoa girls', NULL, 'Dear cocoa girls', '神前暁, デッドボールP feat. 初音ミク', 'Original', '2009-07-02', 188, 'https://vocadb.net/S/2943', '2026-11-04T06:10:03.729Z'),
(2922, 'StargazeR', NULL, 'StargazeR', '骨盤P feat. 初音ミク', 'Original', '2008-01-20', 189, 'https://vocadb.net/S/2922', '2026-11-04T06:10:03.729Z'),
(2942, 'The secret garden', NULL, 'The secret garden', '神前暁, Otomania feat. 初音ミク', 'Original', '2009-06-23', 196, 'https://vocadb.net/S/2942', '2026-11-04T06:10:03.729Z'),
(3658, 'ミラクルペイント', 'ミラクルペイント', 'Miracle Paint', 'OSTER project feat. 初音ミク', 'Original', '2007-11-22', 260, 'https://vocadb.net/S/3658', '2026-11-04T06:10:03.729Z'),
(3027, 'Innocence', NULL, 'Innocence', 'KazuP feat. 初音ミク', 'Original', '2007-12-19', 140, 'https://vocadb.net/S/3027', '2026-11-04T06:10:03.729Z'),
(108735, 'ハト', 'ハト', 'White Dove', '秦野P feat. 初音ミク', 'Original', '2007-12-20', 232, 'https://vocadb.net/S/108735', '2026-11-04T06:10:03.729Z'),
(35377, 'みくみく菌にご注意♪', 'みくみく菌にご注意♪', 'Beware of the Miku Miku Germs♪', 'はやや feat. 初音ミク', 'Remix', '2007-11-06', 193, 'https://vocadb.net/S/35377', '2026-11-04T06:10:03.729Z'),
(4083, 'ぽっぴっぽー', 'ぽっぴっぽー', 'Vegetable Juice', 'ラマーズP feat. 初音ミク', 'Original', '2008-12-11', 334, 'https://vocadb.net/S/4083', '2026-11-04T06:10:03.729Z'),
(2652, 'サヨナラ・グッバイ', 'サヨナラ・グッバイ', 'Sayonara Goodbye', 'のぼる↑, ProjectDIVAチャンネル feat. 初音ミク', 'Original', '2009-10-27', 175, 'https://vocadb.net/S/2652', '2026-11-04T06:10:03.729Z'),
(1032, 'ロミオとシンデレラ', 'ロミオとシンデレラ', 'Romeo and Cinderella', 'doriko feat. 初音ミク', 'Original', '2009-04-06', 280, 'https://vocadb.net/S/1032', '2026-11-04T06:10:03.729Z'),
(3478, 'Dear', NULL, 'Dear', '19''s Sound Factory feat. 初音ミク', 'Original', '2008-03-15', 268, 'https://vocadb.net/S/3478', '2026-11-04T06:10:03.729Z'),
(1508, '裏表ラバーズ', '裏表ラバーズ', 'Two-Sided Lovers', 'wowaka feat. 初音ミク', 'Original', '2009-08-30', 189, 'https://vocadb.net/S/1508', '2026-11-04T06:10:03.729Z'),
(1319, 'パズル', 'パズル', 'Puzzle', 'クワガタP feat. 初音ミク', 'Remaster', '2009-09-05', 259, 'https://vocadb.net/S/1319', '2026-11-04T06:10:03.729Z'),
(11877, 'VOiCE', NULL, 'VOiCE', 'ラヴリーP feat. 初音ミク', 'Original', '2008-08-13', 267, 'https://vocadb.net/S/11877', '2026-11-04T06:10:03.729Z'),
(8246, '1/6 -out of the gravity-', NULL, '1/6 -out of the gravity-', 'ぼーかりおどP feat. 初音ミク', 'Original', '2009-05-06', 267, 'https://vocadb.net/S/8246', '2026-11-04T06:10:03.729Z'),
(1047, '星屑ユートピア', '星屑ユートピア', 'Stardust Utopia', 'otetsu feat. 巡音ルカ', 'Original', '2009-01-30', 263, 'https://vocadb.net/S/1047', '2026-11-04T06:10:03.729Z'),
(3129, 'ダブルラリアット', 'ダブルラリアット', 'Double Lariat', 'アゴアニキ feat. 巡音ルカ', 'Original', '2009-02-05', 207, 'https://vocadb.net/S/3129', '2026-11-04T06:10:03.729Z'),
(1360, 'Just Be Friends', NULL, 'Just Be Friends', 'Dixie Flatline feat. 巡音ルカ', 'Original', '2009-07-04', 304, 'https://vocadb.net/S/1360', '2026-11-04T06:10:03.729Z'),
(5166, 'magnet', NULL, 'magnet', '湊貴大 feat. 初音ミク, 巡音ルカ', 'Original', '2009-05-01', 240, 'https://vocadb.net/S/5166', '2026-11-04T06:10:03.729Z'),
(4051, 'Alice', NULL, 'Alice', '古川P, 眉墨LYNUSICO feat. 初音ミク', 'Original', '2009-08-07', 272, 'https://vocadb.net/S/4051', '2026-11-04T06:10:03.729Z'),
(2917, 'あなたの歌姫', 'あなたの歌姫', 'Your Diva', 'azuma feat. 初音ミク', 'Remix', '2007-09-18', 188, 'https://vocadb.net/S/2917', '2026-11-04T06:10:03.729Z'),
(5701, 'moon', NULL, 'moon', 'iroha(sasaki) feat. 初音ミク', 'Remaster', '2007-10-29', 335, 'https://vocadb.net/S/5701', '2026-11-04T06:10:03.729Z'),
(2925, '初音ミクの消失 -DEAD END-', '初音ミクの消失 -DEAD END-', 'The Disappearance of Hatsune Miku -DEAD END-', 'cosMo@暴走P feat. 初音ミク', 'Remix', '2008-04-09', 287, 'https://vocadb.net/S/2925', '2026-11-04T06:10:03.729Z'),
(3022, '炉心融解', '炉心融解', 'Meltdown', 'iroha(sasaki) feat. 鏡音リン', 'Original', '2008-12-19', 333, 'https://vocadb.net/S/3022', '2026-11-04T06:10:03.729Z'),
(1357, 'ココロ', 'ココロ', 'Heart', 'トラボルタ feat. 鏡音リン', 'Original', '2008-03-02', 290, 'https://vocadb.net/S/1357', '2026-11-04T06:10:03.729Z'),
(1949, '右肩の蝶', '右肩の蝶', 'Butterfly on Your Right Shoulder', 'のりぴー feat. 鏡音レン', 'Remix', '2009-05-03', 265, 'https://vocadb.net/S/1949', '2026-11-04T06:10:03.729Z'),
(1437, 'Promise', 'プロミス', 'Promise', 'samfree feat. 鏡音リン, 初音ミク', 'Original', '2008-01-06', 262, 'https://vocadb.net/S/1437', '2026-11-04T06:10:03.729Z'),
(4230, 'from Y to Y', NULL, 'from Y to Y', 'ジミーサムP feat. 初音ミク', 'Original', '2009-03-23', 330, 'https://vocadb.net/S/4230', '2026-11-04T06:10:03.729Z'),
(459, 'サイハテ', 'サイハテ', 'The Farthest Ends', '小林オニキス feat. 初音ミク', 'Original', '2008-01-16', 166, 'https://vocadb.net/S/459', '2026-11-04T06:10:03.729Z'),
(2442, 'ストロボナイツ', 'ストロボナイツ', 'Strobo Nights', 'kz, livetune feat. 初音ミク', 'Original', '2007-11-30', 345, 'https://vocadb.net/S/2442', '2026-11-04T06:10:03.729Z'),
(1516, 'SPiCa', NULL, 'SPiCa', 'とくP feat. 初音ミク', 'Original', '2009-07-27', 218, 'https://vocadb.net/S/1516', '2026-11-04T06:10:03.729Z'),
(3019, '愛言葉', '愛言葉', 'Love Words', 'DECO*27 feat. 初音ミク', 'Original', '2009-07-20', 263, 'https://vocadb.net/S/3019', '2026-11-04T06:10:03.729Z'),
(1322, 'メルト', 'メルト', 'Melt', 'ryo feat. 初音ミク', 'Original', '2007-12-07', 256, 'https://vocadb.net/S/1322', '2026-11-04T06:10:03.729Z');
INSERT OR IGNORE INTO setlist_items (song_list_id, position, listed_song_id, notes) VALUES
(3952, 1, 10951, ''),
(3952, 2, 2321, ''),
(3952, 3, 1326, ''),
(3952, 4, 2915, ''),
(3952, 5, 1340, ''),
(3952, 6, 7839, ''),
(3952, 7, 2943, ''),
(3952, 8, 2922, ''),
(3952, 9, 2942, ''),
(3952, 10, 3658, ''),
(3952, 11, 3027, ''),
(3952, 12, 108735, ''),
(3952, 13, 35377, ''),
(3952, 14, 4083, ''),
(3952, 15, 2652, ''),
(3952, 16, 3658, ''),
(3952, 17, 1032, ''),
(3952, 18, 3478, ''),
(3952, 19, 1508, ''),
(3952, 20, 1319, ''),
(3952, 21, 11877, ''),
(3952, 22, 8246, ''),
(3952, 23, 1047, ''),
(3952, 24, 3129, ''),
(3952, 25, 1360, ''),
(3952, 26, 5166, ''),
(3952, 27, 4051, ''),
(3952, 28, 2917, ''),
(3952, 29, 5701, ''),
(3952, 30, 2925, ''),
(3952, 31, 3022, ''),
(3952, 32, 1357, ''),
(3952, 33, 1949, ''),
(3952, 34, 1437, ''),
(3952, 35, 4230, ''),
(3952, 36, 459, ''),
(3952, 37, 2442, ''),
(3952, 38, 1516, ''),
(3952, 39, 3019, ''),
(3952, 40, 1322, '');
INSERT OR IGNORE INTO setlist_item_songs (song_list_id, position, song_id, role) VALUES
(3952, 1, 10951, 'listed'),
(3952, 2, 2321, 'listed'),
(3952, 3, 1326, 'listed'),
(3952, 4, 2915, 'listed'),
(3952, 5, 1340, 'listed'),
(3952, 6, 7839, 'listed'),
(3952, 7, 2943, 'listed'),
(3952, 8, 2922, 'listed'),
(3952, 9, 2942, 'listed'),
(3952, 10, 3658, 'listed'),
(3952, 11, 3027, 'listed'),
(3952, 12, 108735, 'listed'),
(3952, 13, 35377, 'listed'),
(3952, 14, 4083, 'listed'),
(3952, 15, 2652, 'listed'),
(3952, 16, 3658, 'listed'),
(3952, 17, 1032, 'listed'),
(3952, 18, 3478, 'listed'),
(3952, 19, 1508, 'listed'),
(3952, 20, 1319, 'listed'),
(3952, 21, 11877, 'listed'),
(3952, 22, 8246, 'listed'),
(3952, 23, 1047, 'listed'),
(3952, 24, 3129, 'listed'),
(3952, 25, 1360, 'listed'),
(3952, 26, 5166, 'listed'),
(3952, 27, 4051, 'listed'),
(3952, 28, 2917, 'listed'),
(3952, 29, 5701, 'listed'),
(3952, 30, 2925, 'listed'),
(3952, 31, 3022, 'listed'),
(3952, 32, 1357, 'listed'),
(3952, 33, 1949, 'listed'),
(3952, 34, 1437, 'listed'),
(3952, 35, 4230, 'listed'),
(3952, 36, 459, 'listed'),
(3952, 37, 2442, 'listed'),
(3952, 38, 1516, 'listed'),
(3952, 39, 3019, 'listed'),
(3952, 40, 1322, 'listed');
INSERT OR IGNORE INTO videos (vocadb_pv_id, song_id, platform, platform_video_id, url, title, author, pv_type, publish_date, disabled) VALUES
(104307, 10951, 'youtube', 'qLtorJEs9Hc', 'https://youtu.be/qLtorJEs9Hc', '初音ミクオリジナル曲 「ハジメテノオト（Fullバージョン）」', 'Dreameow', 'Reprint', '2014-05-30', 0),
(109062, 10951, 'niconico', 'sm1274898', 'http://www.nicovideo.jp/watch/sm1274898', '初音ミクオリジナル曲 「ハジメテノオト（Fullバージョン）」', 'mok', 'Original', '2007-10-13', 0),
(209011, 10951, 'youtube', 'gWegxty6Pvw', 'https://youtu.be/gWegxty6Pvw', '初音ミク 「ハジメテノオト｣ Fullver.', 'sumika0614', 'Reprint', '2009-01-02', 0),
(453390, 10951, 'youtube', 'Cl1OuhQN9zM', 'https://youtu.be/Cl1OuhQN9zM', '初音ミク ハジメテノオト', 'hatunemikulove', 'Reprint', '2008-12-01', 0),
(509287, 10951, 'youtube', 'lyMrKFS_qls', 'https://youtu.be/lyMrKFS_qls', 'ハジメテノオト (feat. Hatsune Miku)', 'malo - Topic', 'Original', '2020-04-04', 0),
(107364, 2321, 'niconico', 'sm8665949', 'http://www.nicovideo.jp/watch/sm8665949', '【初音ミク】　Project Diva desu.　【オリジナル】', '', 'Original', '2009-10-31', 0),
(299516, 2321, 'youtube', 'yBQIZIlQcJc', 'https://youtu.be/yBQIZIlQcJc', '【初音ミク】 Project Diva desu. 【オリジナル】中文字幕(？)', 'Hatsune Miku', 'Other', '2011-06-19', 0),
(1205115, 2321, 'youtube', 'hZKQuKJR3Q0', 'https://youtu.be/hZKQuKJR3Q0', 'VOCALOID 01 Hatsune Miku Project Diva desu HD', 'Welcome Hell', 'Reprint', '2014-05-06', 0),
(43113, 1326, 'youtube', 'JW-bFg06Qgc', 'https://youtu.be/JW-bFg06Qgc', 'Miku''s "ワールドイズマイン" with English Lyric Cleaned up ver', 'soundares', 'Other', NULL, 0),
(89787, 1326, 'niconico', 'sm3504435', 'http://www.nicovideo.jp/watch/sm3504435', '初音ミク　が　オリジナル曲を歌ってくれたよ「ワールドイズマイン」', 'ryo', 'Original', '2008-05-31', 0),
(454539, 1326, 'youtube', 'BrzIGkhF2Ak', 'https://youtu.be/BrzIGkhF2Ak', '初音ミク ワールドイズマイン', 'hatunemikulove', 'Reprint', '2008-10-29', 0),
(102892, 2915, 'niconico', 'sm1249071', 'http://www.nicovideo.jp/watch/sm1249071', '初音ミクオリジナル『えれくとりっく・えんじぇぅ』Full ver.', 'ヤスオ', 'Original', '2007-10-10', 0),
(102893, 2915, 'youtube', '-l7jmxpqLmY', 'https://youtu.be/-l7jmxpqLmY', '初音ミクオリジナル『えれくとりっく・えんじぇぅ』Full ver', 'VocalSCommunity', 'Reprint', '2009-11-07', 0),
(493933, 2915, 'youtube', 'uh3wTAuUHig', 'https://youtu.be/uh3wTAuUHig', '初音ミク えれくとりっく・えんじぇぅ', 'hatunemikulove', 'Reprint', '2008-11-08', 0),
(672808, 2915, 'youtube', 'jVp91z9fEMo', 'https://youtu.be/jVp91z9fEMo', 'えれくとりっく・えんじぇぅ (feat. Hatsune Miku)', 'yasuo - Topic', 'Original', '2020-04-03', 0),
(106705, 1340, 'niconico', 'sm1583280', 'http://www.nicovideo.jp/watch/sm1583280', '「サウンド」　song by 初音ミク', 'baker', 'Original', '2007-11-21', 0),
(753457, 1340, 'youtube', '6xj70esQvKw', 'https://youtu.be/6xj70esQvKw', '「サウンド」SONG by 初音ミク', 'yukkie1969', 'Reprint', '2007-11-22', 0),
(1080957, 1340, 'youtube', '78x3Tie3w0U', 'https://youtu.be/78x3Tie3w0U', '「サウンド」 song by 初音ミク', 'deadnendo', 'Reprint', '2008-02-24', 0),
(1512888, 1340, 'niconico', 'sm1582930', 'http://www.nicovideo.jp/watch/sm1582930', 'test', 'baker', 'Original', '2007-11-21', 1),
(1512889, 1340, 'niconico', 'sm1583163', 'http://www.nicovideo.jp/watch/sm1583163', 'test', 'baker', 'Original', '2007-11-21', 1),
(67456, 7839, 'youtube', 'Emt20uQzyuU', 'https://youtu.be/Emt20uQzyuU', '【初音ミク】恋スルVOC@LOID（修正版）', 'ten tyoo', 'Reprint', NULL, 0),
(108565, 7839, 'niconico', 'sm1050729', 'http://www.nicovideo.jp/watch/sm1050729', '【初音ミク】恋スルVOC@LOID （修正版）【オリジナル曲】', 'OSTER project', 'Original', '2007-09-13', 0),
(155442, 7839, 'youtube', '5dq7vM0hQok', 'https://youtu.be/5dq7vM0hQok', '【Miku Hatsune''s Birthday Special PV】 VOC@LOID in Love【VOCALOID Animation】', 'reddevils500a', 'Reprint', '2009-09-01', 0),
(423711, 7839, 'youtube', '-cT1zaotfuU', 'https://youtu.be/-cT1zaotfuU', '【official】 恋スルVOC@LOID feat. 初音ミク - OSTER project', 'OSTER projectテスロ&ロゼット', 'Original', '2020-08-31', 0),
(497235, 7839, 'youtube', 'N9cXtddt5tw', 'https://youtu.be/N9cXtddt5tw', 'Hatsune Miku: Project DIVA Future Tone - [PV] "VOC@LOID in Love" (Romaji/English Subs)', 'Karin''s Channel', 'Other', '2017-04-14', 0),
(752270, 7839, 'youtube', 'JEiK5h7HU6U', 'https://youtu.be/JEiK5h7HU6U', '初音ミク 恋スルVOC@LOID', 'hatunemikulove', 'Reprint', '2008-10-24', 0),
(1420327, 7839, 'youtube', 'y2oTcAtAsNc', 'https://youtu.be/y2oTcAtAsNc', '[ミクの日感謝祭 39''s Giving Day] 恋スルVOC@LOID (feat. 初音ミク) / OSTER Project', 'Hatsune Miku', 'Original', '2011-12-15', 0),
(703253, 2943, 'niconico', 'so11520122', 'http://www.nicovideo.jp/watch/so11520122', '【初音ミク】「Dear cocoa girls」PV スペシャルモジュールバージョン2nd！【Project DIVA】', '', 'Original', '2010-07-26', 0),
(703254, 2943, 'niconico', 'so7387765', 'http://www.nicovideo.jp/watch/so7387765', '【初音ミク】「Dear cocoa girls」PV スペシャルモジュールver.（女性編）【Project DIVA】', '', 'Original', '2009-06-19', 0),
(703255, 2943, 'niconico', 'so7387733', 'http://www.nicovideo.jp/watch/so7387733', '【初音ミク】「Dear cocoa girls」PV スペシャルモジュールver.（男性編）【Project DIVA】', '', 'Original', '2009-06-19', 0),
(703256, 2943, 'niconico', 'so7640842', 'http://www.nicovideo.jp/watch/so7640842', '【初音ミク】「Dear cocoa girls」PV スペシャルモジュールver.（男性編）【Project DIVA】', '', 'Original', '2009-07-22', 0),
(703257, 2943, 'youtube', '77cNbg1md-s', 'https://youtu.be/77cNbg1md-s', '【初音ミク】Dear cocoa girls【Project DIVA Future Tone】', 'KamJPCH', 'Reprint', '2016-06-25', 0),
(749569, 2943, 'youtube', 'iLlLcfvBgSI', 'https://youtu.be/iLlLcfvBgSI', '【初音ミク】Hatsune Miku -Project DIVA- OST ~ Dear Cocoa Girls', 'SlatorXVertigo', 'Other', '2010-04-10', 0),
(752265, 2943, 'youtube', 'gSLExu0WG0M', 'https://youtu.be/gSLExu0WG0M', '初音ミク Dear cocoa girls 男性編', 'hatunemikulove', 'Reprint', '2009-09-06', 0),
(752266, 2943, 'youtube', 'HVKjyMgDulw', 'https://youtu.be/HVKjyMgDulw', '初音ミク Dear cocoa girls PV', 'hatunemikulove', 'Reprint', '2009-09-06', 0),
(107503, 2922, 'niconico', 'sm2090149', 'http://www.nicovideo.jp/watch/sm2090149', '【初音ミク】 Stargazer 【オリジナル曲】', 'ナカジマ', 'Original', '2008-01-20', 0),
(191489, 2922, 'youtube', 'ZuaAzmBHpc8', 'https://youtu.be/ZuaAzmBHpc8', '【初音ミク】 StargazeR 【オリジナル曲】', 'VocalSCommunity', 'Reprint', '2009-11-06', 0),
(261133, 2942, 'niconico', '1245724257', 'http://www.nicovideo.jp/watch/1245724257', '【初音ミク】「The secret garden」を歌ってみて（お手本編）【Project DIVA】', '', 'Original', '2009-06-23', 0),
(710900, 2942, 'youtube', 'ftQysxYArUE', 'https://youtu.be/ftQysxYArUE', '【初音ミク】The secret garden【Project DIVA Future Tone】', 'KamJPCH', 'Other', '2016-06-25', 0),
(427326, 3658, 'youtube', 'gqPWXe0dCC4', 'https://youtu.be/gqPWXe0dCC4', 'official MV ミラクルペイント feat. 初音ミク -OSTER project', 'OSTER projectテスロ&ロゼット', 'Original', '2020-08-22', 0),
(427327, 3658, 'niconico', 'sm1588476', 'http://www.nicovideo.jp/watch/sm1588476', '【初音ミク】ミラクルペイント【オリジナル曲】', 'OSTER project', 'Original', '2007-11-22', 0),
(427328, 3658, 'youtube', 'UEnYvYYtjEo', 'https://youtu.be/UEnYvYYtjEo', 'Miku "ミラクルペイント" with English Lyric', 'soundares', 'Other', '2008-11-01', 0),
(451765, 3658, 'youtube', 'FeUW17xRymA', 'https://youtu.be/FeUW17xRymA', '【初音ミク】ミラクルペイント【ＰＶ】-STEREO', 'yukkie1969', 'Reprint', '2008-04-22', 0),
(452303, 3658, 'youtube', '_sVkNITccWY', 'https://youtu.be/_sVkNITccWY', '初音ミク ミラクルペイント', 'hatunemikulove', 'Reprint', '2009-06-26', 0),
(753456, 3658, 'youtube', 'MZq9mb6omk0', 'https://youtu.be/MZq9mb6omk0', '【初音ミク】ミラクルペイント【オリジナル曲】', 'yukkie1969', 'Reprint', '2007-11-22', 0),
(886347, 3658, 'niconico', 'sm3064132', 'http://www.nicovideo.jp/watch/sm3064132', '【初音ミク】ミラクルペイント【ＰＶ】', 'fla3', 'Other', '2008-04-21', 0),
(889335, 3658, 'youtube', 'KiimNDa9BCk', 'https://youtu.be/KiimNDa9BCk', '【初音ミク】ミラクルペイント【オリジナル曲】 ［STEREO］', 'niconicotensai', 'Reprint', '2008-01-20', 0),
(626, 3027, 'niconico', 'sm1811770', 'http://www.nicovideo.jp/watch/sm1811770', '【初音ミク】Innocence【オリジナル】', 'KAZU P/源屋', 'Original', NULL, 0),
(161662, 108735, 'youtube', 'gEXd4gHb2Y8', 'https://youtu.be/gEXd4gHb2Y8', '【初音ミク】ハト【オリジナル】', 'Ebimukiya', 'Reprint', '2007-12-20', 0),
(752273, 108735, 'youtube', 'l2qkatVwRsk', 'https://youtu.be/l2qkatVwRsk', '初音ミク ハト', 'hatunemikulove', 'Reprint', '2008-10-24', 0),
(889336, 108735, 'youtube', 'fiRzv2x_y-8', 'https://youtu.be/fiRzv2x_y-8', '【初音ミク】ハト【オリジナル】 ［STEREO］', 'niconicotensai', 'Reprint', '2008-01-08', 0),
(943523, 108735, 'niconico', 'sm1817563', 'http://www.nicovideo.jp/watch/sm1817563', '【初音ミク】ハト【オリジナル】', '', 'Original', '2007-12-20', 1),
(26572, 35377, 'youtube', 'vZywQshRM0k', 'https://youtu.be/vZywQshRM0k', 'みくみく菌にご注意♪（フルver）', 'mlcy2', 'Reprint', NULL, 0),
(92326, 35377, 'youtube', '91M5DQ9SmuY', 'https://youtu.be/91M5DQ9SmuY', 'Hatsune Miku "Miku Miku kin ni gochuui ♪" (Caution! Miku Miku Bacteria♪) English subtitles', 'damesukekun', 'Other', '2009-07-27', 0),
(113839, 35377, 'niconico', 'sm1464024', 'http://www.nicovideo.jp/watch/sm1464024', '【初音ミクオリジナル】みくみく菌にご注意♪（フルver）', 'はやや / Hayaya', 'Original', '2007-11-06', 0),
(223253, 35377, 'youtube', '6gCWeqlAyKo', 'https://youtu.be/6gCWeqlAyKo', '【Project DIVA 2nd】Beware Of Miku Miku Bacteria♪ by Hayaya w/Hatsune Miku (JPCSP/Fraps 720p HD)', '', 'Other', '2011-10-28', 0),
(498672, 35377, 'youtube', '91M5DQ9SmuY', 'https://youtu.be/91M5DQ9SmuY', 'Hatsune Miku "Miku Miku kin ni gochuui ♪" (Caution! Miku Miku Bacteria♪) English subtitles', 'damesukekun', 'Other', '2009-07-27', 0),
(889324, 35377, 'youtube', 'lTVb9vioMvM', 'https://youtu.be/lTVb9vioMvM', '【初音ミクオリジナル】みくみく菌にご注意♪（フルver） ［STEREO］', 'niconicotensai', 'Reprint', '2008-03-19', 0),
(1190603, 35377, 'youtube', 'njLwHIR3I08', 'https://youtu.be/njLwHIR3I08', 'みくみく菌にご注意♪ / はやや feat.初音ミク', 'はやや / Hayaya', 'Original', '2025-04-09', 0),
(107911, 4083, 'niconico', 'sm5508956', 'http://www.nicovideo.jp/watch/sm5508956', '【初音ミク】ぽっぴっぽー【本店だよ！！】', '名無し', 'Original', '2008-12-10', 0),
(190907, 4083, 'youtube', '7jN_RkBm2ao', 'https://youtu.be/7jN_RkBm2ao', '(with English Sub) PoPiPo-', 'deadbullz', 'Other', '2009-01-14', 0),
(1156154, 4083, 'youtube', '_1zRycWf6QY', 'https://youtu.be/_1zRycWf6QY', '初音ミク　 ぽっぴっぽー　野菜ジュース', 'pumoo milk', 'Reprint', '2009-11-05', 0),
(107425, 2652, 'niconico', 'sm8637248', 'http://www.nicovideo.jp/watch/sm8637248', '【初音ミク】　サヨナラ・グッバイ　【です☆めた】', '', 'Original', '2009-10-27', 0),
(749297, 2652, 'youtube', 'ypCxkvrlBKw', 'https://youtu.be/ypCxkvrlBKw', 'サヨナラ・グッバイ', 'のぼる↑ - Topic', 'Original', '2023-03-23', 0),
(1434627, 2652, 'youtube', 'SMsY71_xvso', 'https://youtu.be/SMsY71_xvso', '【初音ミク】　サヨナラ・グッバイ　【です☆めた】', 'KazearashiP', 'Reprint', '2009-11-06', 0),
(427326, 3658, 'youtube', 'gqPWXe0dCC4', 'https://youtu.be/gqPWXe0dCC4', 'official MV ミラクルペイント feat. 初音ミク -OSTER project', 'OSTER projectテスロ&ロゼット', 'Original', '2020-08-22', 0),
(427327, 3658, 'niconico', 'sm1588476', 'http://www.nicovideo.jp/watch/sm1588476', '【初音ミク】ミラクルペイント【オリジナル曲】', 'OSTER project', 'Original', '2007-11-22', 0),
(427328, 3658, 'youtube', 'UEnYvYYtjEo', 'https://youtu.be/UEnYvYYtjEo', 'Miku "ミラクルペイント" with English Lyric', 'soundares', 'Other', '2008-11-01', 0),
(451765, 3658, 'youtube', 'FeUW17xRymA', 'https://youtu.be/FeUW17xRymA', '【初音ミク】ミラクルペイント【ＰＶ】-STEREO', 'yukkie1969', 'Reprint', '2008-04-22', 0),
(452303, 3658, 'youtube', '_sVkNITccWY', 'https://youtu.be/_sVkNITccWY', '初音ミク ミラクルペイント', 'hatunemikulove', 'Reprint', '2009-06-26', 0),
(753456, 3658, 'youtube', 'MZq9mb6omk0', 'https://youtu.be/MZq9mb6omk0', '【初音ミク】ミラクルペイント【オリジナル曲】', 'yukkie1969', 'Reprint', '2007-11-22', 0),
(886347, 3658, 'niconico', 'sm3064132', 'http://www.nicovideo.jp/watch/sm3064132', '【初音ミク】ミラクルペイント【ＰＶ】', 'fla3', 'Other', '2008-04-21', 0),
(889335, 3658, 'youtube', 'KiimNDa9BCk', 'https://youtu.be/KiimNDa9BCk', '【初音ミク】ミラクルペイント【オリジナル曲】 ［STEREO］', 'niconicotensai', 'Reprint', '2008-01-20', 0),
(86120, 1032, 'niconico', 'sm6666016', 'http://www.nicovideo.jp/watch/sm6666016', '「ロミオとシンデレラ」　オリジナル曲　vo.初音ミク', 'doriko', 'Original', NULL, 0),
(86121, 1032, 'youtube', 'rrCpDYC1P4s', 'https://youtu.be/rrCpDYC1P4s', '「ロミオとシンデレラ」　オリジナル曲　vo.初音ミク', 'KazearashiP', 'Reprint', NULL, 0),
(86122, 1032, 'youtube', '0f3FZYM76M0', 'https://youtu.be/0f3FZYM76M0', 'Miku Hatsune - Romeo and Cinderella [HD] - English Subs', 'Team Miku', 'Other', NULL, 0),
(104191, 1032, 'youtube', 'kp-plPYAPq8', 'https://youtu.be/kp-plPYAPq8', 'doriko「ロミオとシンデレラ」PV', '', 'Original', '2015-09-03', 1),
(539283, 1032, 'niconico', 'sm24610756', 'http://www.nicovideo.jp/watch/sm24610756', '(エロ注意)【PDA-FT】ロミオとシンデレラ【PV／720p】【ハニーウィップ】', 'ATLAS@台北駅の水着兄', 'Other', '2014-10-04', 0),
(777461, 1032, 'youtube', '9HrOqmiEsN8', 'https://youtu.be/9HrOqmiEsN8', '「ロミオとシンデレラ」doriko feat.初音ミク', 'doriko', 'Original', '2023-06-10', 0),
(777670, 1032, 'youtube', 'x64etY04Cvo', 'https://youtu.be/x64etY04Cvo', 'ロミオとシンデレラ', 'doriko - Topic', 'Original', '2022-10-06', 0),
(965005, 1032, 'youtube', 'fTz2a9gGRRg', 'https://youtu.be/fTz2a9gGRRg', 'Hatsune Miku - Romeo & Cinderella +mp3', 'Bgh73', 'Other', '2010-04-30', 0),
(1345867, 1032, 'bilibili', '11787782', 'https://www.bilibili.com/video/av11787782', '【初音ミク】罗密欧与辛德瑞拉【doriko】', 'Hanaeko', 'Reprint', '2017-07-01', 0),
(107616, 3478, 'niconico', 'sm2651288', 'http://www.nicovideo.jp/watch/sm2651288', ' 【初音ミク】First Sound Story005 『Dear』', '19 -iku-', 'Original', '2008-03-14', 0),
(876550, 3478, 'youtube', 'bBXMczoUDLM', 'https://youtu.be/bBXMczoUDLM', '【初音ミク】First Sound Story#005 『Dear』', 's11223369', 'Reprint', '2009-01-23', 0),
(876551, 3478, 'youtube', 'HCDwK561B2I', 'https://youtu.be/HCDwK561B2I', '初音ミク Dear', 'hatunemikulove', 'Reprint', '2009-04-04', 0),
(1153771, 3478, 'youtube', 'PfpE43nIE5o', 'https://youtu.be/PfpE43nIE5o', 'Hatsune Miku singing Dear 【初音ミク】『Dear』【オリジナル】', 'mikufan', 'Reprint', '2008-03-15', 0),
(1592552, 3478, 'youtube', 'ubjWZ3R1018', 'https://youtu.be/ubjWZ3R1018', '~★Hatsune Miku: 『Dear』 (Romaji/Eng Subs)★~', 'yukibeari', 'Other', '2011-06-24', 0),
(102674, 1508, 'niconico', 'sm8082467', 'http://www.nicovideo.jp/watch/sm8082467', '初音ミク　オリジナル曲　「裏表ラバーズ」', 'wowaka', 'Original', '2009-08-30', 0),
(241951, 1508, 'youtube', 'b_cuMcDWwsI', 'https://youtu.be/b_cuMcDWwsI', 'wowaka 『裏表ラバーズ』feat. 初音ミク / wowaka - Ura-Omote Lovers (Official Video) ft. Hatsune Miku', 'ヒトリエ / wowaka', 'Original', '2017-09-05', 0),
(1167748, 1508, 'bilibili', '661', 'https://www.bilibili.com/video/av661', 'VOCALOID 初音ミク「裏表ラバーズ」', '折射', 'Reprint', '2009-10-16', 0),
(1434687, 1508, 'youtube', 'cE5vZ7ReRUA', 'https://youtu.be/cE5vZ7ReRUA', '初音ミク　オリジナル曲　「裏表ラバーズ」', 'KazearashiP', 'Reprint', '2009-09-07', 0),
(96770, 1319, 'niconico', 'sm8139134', 'http://www.nicovideo.jp/watch/sm8139134', '初音ミクオリジナル曲「パズル」', 'クワガタP | apple41', 'Original', '2009-09-05', 0),
(96771, 1319, 'youtube', 'pp_-Xk-RmDc', 'https://youtu.be/pp_-Xk-RmDc', '初音ミクオリジナル曲「パズル」', 'KazearashiP', 'Reprint', '2009-09-15', 0),
(103333, 1319, 'youtube', 'STbj31OfEko', 'https://youtu.be/STbj31OfEko', '【初音ミク】パズル / Puzzle by クワガタP【Hatsune Miku】', 'クワガタP', 'Original', '2010-12-01', 0),
(880225, 1319, 'youtube', 'u75gjVDxcUw', 'https://youtu.be/u75gjVDxcUw', 'パズル (feat. Hatsune Miku)', 'apple41 - Topic', 'Original', '2020-04-04', 0),
(1056446, 11877, 'niconico', 'sm4271779', 'http://www.nicovideo.jp/watch/sm4271779', '【初音ミク】VOiCE【オリジナル】', 'ラヴリーP', 'Original', '2008-08-13', 0),
(1056448, 11877, 'youtube', 'xbmkZGHJRMI', 'https://youtu.be/xbmkZGHJRMI', 'Vocaloid 【初音ミク】VOiCE【オリジナル】', 'mizu éclairer', 'Reprint', '2010-06-24', 0),
(1496186, 11877, 'youtube', 'AgpU1gL1Py4', 'https://youtu.be/AgpU1gL1Py4', '【初音ミク】VOiCE【オリジナル】', 'ラヴリーPのチャンネル', 'Original', '2026-06-08', 0),
(108617, 8246, 'niconico', 'nm6971638', 'http://www.nicovideo.jp/watch/nm6971638', '【おどP】1/6 -out of the gravity-【初音ミク】', 'ぼーかりおどP(noa)', 'Original', '2009-05-06', 0),
(441309, 8246, 'youtube', 'EUsU8kDOv_g', 'https://youtu.be/EUsU8kDOv_g', '1/6 -out of the gravity-/noa+HATSUNE MIKU 【1/6 -out of the gravity-/ぼーかりおどP】', 'ぼーかりおどP(noa) / vocaliod-P', 'Original', '2020-11-30', 0),
(710978, 8246, 'youtube', 'UaxrbwFcm8Q', 'https://youtu.be/UaxrbwFcm8Q', '1/6 -out of the gravity-', 'vocaliod-P(noa) - Topic', 'Original', '2023-01-05', 0),
(137664, 1047, 'niconico', 'nm5988510', 'http://www.nicovideo.jp/watch/nm5988510', '【巡音ルカ】 星屑ユートピア 【オリジナル】', 'otetsu', 'Original', '2009-01-30', 0),
(989378, 1047, 'youtube', 'PffdnXIRjf8', 'https://youtu.be/PffdnXIRjf8', '星屑ユートピア (feat. Megurine Luka)', 'otetsu - Topic', 'Original', '2021-06-21', 0),
(989379, 1047, 'youtube', 'eT2Qj0JWv8Y', 'https://youtu.be/eT2Qj0JWv8Y', '星屑ユートピア (feat. Megurine Luka)', 'otetsu - Topic', 'Original', '2021-06-21', 0),
(1102527, 1047, 'youtube', 'zuGvmN7WkYA', 'https://youtu.be/zuGvmN7WkYA', '13. Star rubbish utopia', 'HymnAndHarmony', 'Other', '2011-06-28', 0),
(317730, 3129, 'niconico', 'nm6049209', 'http://www.nicovideo.jp/watch/nm6049209', '【巡音ルカ】ダブルラリアット【オリジナル】', 'アゴアニキ', 'Original', '2009-02-05', 0),
(317731, 3129, 'youtube', 'hC8KrIY8qT4', 'https://youtu.be/hC8KrIY8qT4', '【巡音ルカ】ダブルラリアット【Double Lariat】【HD】', 'アゴアニキ', 'Original', '2009-10-24', 0),
(964963, 3129, 'youtube', 'qrabz1QtbZY', 'https://youtu.be/qrabz1QtbZY', 'Megurine Luka - Double Lariat +mp3', 'Bgh73', 'Reprint', '2011-02-01', 0),
(1102518, 3129, 'youtube', 'dCxqJ-AGMYI', 'https://youtu.be/dCxqJ-AGMYI', '06. Dabururariatsuto', 'HymnAndHarmony', 'Other', '2011-06-28', 0),
(1135840, 3129, 'niconico', 'sm6145002', 'http://www.nicovideo.jp/watch/sm6145002', '【h.264】巡音ルカオリジナル曲　ダブルラリアット【保存用】', 'DUM', 'Reprint', '2009-02-14', 0),
(106695, 1360, 'niconico', 'sm7528841', 'http://www.nicovideo.jp/watch/sm7528841', '【巡音ルカ】Just Be Friends【オリジナルPV】', 'Dixie', 'Original', '2009-07-03', 0),
(871057, 1360, 'youtube', 'li1WjKl2boY', 'https://youtu.be/li1WjKl2boY', '【巡音ルカ】Just Be Friends【オリジナルPV】', 'dixie flatline', 'Original', '2023-12-30', 0),
(871059, 1360, 'youtube', 'rLYtecBVHrs', 'https://youtu.be/rLYtecBVHrs', 'Just Be Friends (feat. Megurine Luka)', 'Dixie Flatline - Topic', 'Original', '2020-04-04', 0),
(871060, 1360, 'youtube', 'VoPzP-MwcLI', 'https://youtu.be/VoPzP-MwcLI', '[Luka][360p][Eng sub] Just Be Friends', 'Vocalochu', 'Other', '2009-07-08', 0),
(871061, 1360, 'niconico', 'sm11620696', 'http://www.nicovideo.jp/watch/sm11620696', '【巡音ルカ】Just Be Friends【オリジナルPV】', '', 'Other', '2010-08-03', 0),
(965004, 1360, 'youtube', 'dhMjVNEyv7M', 'https://youtu.be/dhMjVNEyv7M', 'Megurine Luka - Just Be Friends +mp3', 'Bgh73', 'Reprint', '2010-05-07', 0),
(1432131, 1360, 'youtube', 'ZRI_zzY7rsY', 'https://youtu.be/ZRI_zzY7rsY', '巡音ルカ Just Be Friends', 'hatunemikulove', 'Reprint', '2009-09-06', 0),
(1434696, 1360, 'youtube', 'rR_ZDyhi7Eg', 'https://youtu.be/rR_ZDyhi7Eg', '【巡音ルカ】Just Be Friends【オリジナルPV】', 'KazearashiP', 'Reprint', '2009-09-03', 0),
(368778, 5166, 'niconico', 'sm6909505', 'http://www.nicovideo.jp/watch/sm6909505', 'magnet【初音ミク・巡音ルカオリジナル】', '湊 貴大(流星P) / トゥライ', 'Original', '2009-05-01', 0),
(368779, 5166, 'youtube', 'egxSBhfjcTU', 'https://youtu.be/egxSBhfjcTU', '[Miku][Luka] magnet [Eng subs]', 'Vocalochu', 'Other', '2009-05-01', 0),
(451760, 5166, 'youtube', 'K_is6LWTYv4', 'https://youtu.be/K_is6LWTYv4', 'magnet【初音ミク・巡音ルカオリジナル】', 'KazearashiP', 'Reprint', '2009-09-03', 0),
(964998, 5166, 'niconico', 'sm13672767', 'http://www.nicovideo.jp/watch/sm13672767', 'magnet【初音ミク・巡音ルカオリジナル】', 'パンプキン好き', 'Reprint', '2011-02-22', 0),
(964999, 5166, 'youtube', 'eOfHoITF8lA', 'https://youtu.be/eOfHoITF8lA', 'Megurine Luka & Miku - Magnet +mp3', 'Bgh73', 'Other', '2010-12-19', 0),
(123168, 4051, 'niconico', 'nm7869327', 'http://www.nicovideo.jp/watch/nm7869327', '【古川本舗】Alice【初音ミク】', '', 'Original', '2009-08-07', 1),
(733716, 4051, 'youtube', 'CmA56YpUcho', 'https://youtu.be/CmA56YpUcho', 'Hatsune Miku - Alice (English & Romaji Subs)', 'ikuy398', 'Other', '2009-08-12', 0),
(1395297, 4051, 'youtube', 'PXU_U9SWmOk', 'https://youtu.be/PXU_U9SWmOk', '【古川本舗】Alice【初音ミク】中文字幕', 'Yiting Liu (海牛)', 'Other', '2011-10-15', 0),
(1395299, 4051, 'youtube', 'q0FWnn67LMs', 'https://youtu.be/q0FWnn67LMs', '【古川本舗】Alice【初音ミク】', 'syuka komodo', 'Other', '2015-11-19', 0),
(107505, 2917, 'niconico', 'sm1085336', 'http://www.nicovideo.jp/watch/sm1085336', 'あなたの歌姫／初音ミク＿ｆｕｌｌver.', 'azuma', 'Original', '2007-09-17', 0),
(153763, 2917, 'youtube', 'fJJ1hTULv74', 'https://youtu.be/fJJ1hTULv74', 'あなたの歌姫／初音ミクｆｕｌｌver.説明覧簡易英訳Lyrics付', 'izumoiwami', 'Other', '2007-09-18', 0),
(728480, 2917, 'youtube', '9RMew79dSH4', 'https://youtu.be/9RMew79dSH4', 'あなたの歌姫／初音ミク＿ｆｕｌｌver.', 's11223369', 'Reprint', '2008-12-06', 0),
(752324, 2917, 'youtube', 'UIGiGTbQY2Y', 'https://youtu.be/UIGiGTbQY2Y', '初音ミク　あなたの歌姫', 'hatunemikulove', 'Reprint', '2008-10-19', 0),
(805765, 2917, 'youtube', 'K7KqyXfb4qg', 'https://youtu.be/K7KqyXfb4qg', '04.あなたの歌姫 (full ver.)', 'GeniusChiruno', 'Other', '2012-02-20', 0),
(134417, 5701, 'niconico', 'sm1400559', 'http://www.nicovideo.jp/watch/sm1400559', '【初音ミク】moon(Fullver.)【オリジナル】', 'iroha(sasaki)', 'Original', '2007-10-29', 0),
(321057, 5701, 'youtube', 'vWgZ57Nzx0w', 'https://youtu.be/vWgZ57Nzx0w', '【初音ミク】　moon　Fullver.　（320kb　高音質）', '皐月闇現', 'Other', '2011-04-05', 0),
(547231, 5701, 'youtube', 'XvXaCt8iKko', 'https://youtu.be/XvXaCt8iKko', 'moon (feat. Hatsune Miku)', 'iroha (sasaki) - Topic', 'Original', '2020-04-03', 0),
(1307568, 5701, 'youtube', 'PGoIn8ZkS14', 'https://youtu.be/PGoIn8ZkS14', '初音ミク / moon', 'Ichigo0016', 'Reprint', '2011-12-30', 0),
(1391716, 2925, 'niconico', 'sm2937784', 'http://www.nicovideo.jp/watch/sm2937784', '初音ミクオリジナル曲　「初音ミクの消失（LONG VERSION）」', 'cosMo＠暴走P', 'Original', '2008-04-08', 0),
(1391717, 2925, 'youtube', 'FxgjwFX4uSY', 'https://youtu.be/FxgjwFX4uSY', '初音ミクの消失-DEAD END-.wmv', 'noranyan64', 'Reprint', '2010-07-21', 0),
(1391718, 2925, 'youtube', '4tx9w6dYpyw', 'https://youtu.be/4tx9w6dYpyw', '初音ミク　初音ミクの消失 LONG VERSION', 'hatunemikulove', 'Reprint', '2008-10-27', 0),
(241773, 3022, 'niconico', 'sm5602903', 'http://www.nicovideo.jp/watch/sm5602903', '【鏡音リン】炉心融解【オリジナル】', '', 'Original', NULL, 1),
(241774, 3022, 'niconico', 'sm8089993', 'http://www.nicovideo.jp/watch/sm8089993', '【鏡音リン】炉心融解【オリジナル】 ', 'nagimiso', 'Original', '2009-08-30', 0),
(241776, 3022, 'youtube', 'LGxLbCQQkjI', 'https://youtu.be/LGxLbCQQkjI', '【鏡音リン】炉心融解【オリジナル】', 'kuroneko420', 'Reprint', '2008-12-24', 0),
(538473, 3022, 'youtube', 'dSw8CucthGc', 'https://youtu.be/dSw8CucthGc', '[MV] 炉心融解 feat.鏡音リン  /  Meltdown feat.Kagamine Rin', 'iroha(sasaki)', 'Original', '2021-10-19', 0),
(538474, 3022, 'youtube', '1PObCzBxWt0', 'https://youtu.be/1PObCzBxWt0', '炉心融解 (feat. Kagamine Rin)', 'iroha (sasaki) - Topic', 'Original', '2020-04-03', 0),
(952569, 3022, 'youtube', '7D6oLoJPs8c', 'https://youtu.be/7D6oLoJPs8c', '【鏡音リン】炉心融解 Kagamine Rin Meltdown English Sub', 'KiokuSubsII', 'Other', '2012-04-28', 0),
(965006, 3022, 'youtube', 'ru9Q9iF6krc', 'https://youtu.be/ru9Q9iF6krc', 'Kagamine Rin - Meltdown +mp3', 'Bgh73', 'Other', '2010-04-22', 0),
(1187803, 3022, 'youtube', 'Y0vZi0qPH3k', 'https://youtu.be/Y0vZi0qPH3k', 'Meltdown (炉心融解) Roshin Yuukai ~ Rin Kagamine', 'CV02rinxlen', 'Reprint', '2012-03-29', 0),
(1364662, 3022, 'bilibili', '10309810', 'https://www.bilibili.com/video/av10309810', '【鏡音リン】炉心融解【iroha(sasaki)】[ 转载中文字幕 ]', 'SenaRinka_Tao', 'Other', '2017-05-04', 0),
(106696, 1357, 'niconico', 'sm2500648', 'http://www.nicovideo.jp/watch/sm2500648', '【鏡音リン】　ココロ　【オリジナル曲】', 'トラボルタ', 'Original', '2008-03-02', 0),
(191385, 1357, 'youtube', 'DxvVR63KAcM', 'https://youtu.be/DxvVR63KAcM', 'Rin''s "ココロ" with English Lyric', 'soundares', 'Other', '2008-04-23', 0),
(355497, 1357, 'youtube', '0h8sqfo3QJ4', 'https://youtu.be/0h8sqfo3QJ4', 'kokoro (feat. Kagamine Rin)', 'Toraboruta - Topic', 'Original', '2015-01-07', 0),
(452348, 1357, 'youtube', 'rFOxtCPvDVE', 'https://youtu.be/rFOxtCPvDVE', '鏡音リン　ココロ', 'hatunemikulove', 'Reprint', '2009-04-04', 0),
(716855, 1357, 'youtube', 't-Ho-uSbxZg', 'https://youtu.be/t-Ho-uSbxZg', 'ココロ (feat. Kagamine Rin)', 'Toraboruta - Topic', 'Original', '2020-04-04', 0),
(1122631, 1357, 'youtube', 'gHYBLM3OdL4', 'https://youtu.be/gHYBLM3OdL4', '【鏡音リン】ココロ【オリジナル曲】', 'strayshape', 'Reprint', '2008-03-03', 0),
(25039, 1949, 'youtube', '9gRWXcyAfBI', 'https://youtu.be/9gRWXcyAfBI', '鏡音レンオリジナル曲　「右肩の蝶」', 'KazearashiP', 'Reprint', NULL, 0),
(137755, 1949, 'niconico', 'sm6928368', 'http://www.nicovideo.jp/watch/sm6928368', '鏡音レンオリジナル曲　「右肩の蝶」', 'のりぴー', 'Original', '2009-05-02', 0),
(452317, 1949, 'youtube', 'yOyz-dM5C_g', 'https://youtu.be/yOyz-dM5C_g', '鏡音レン　右肩の蝶', 'hatunemikulove', 'Reprint', '2009-05-27', 0),
(797922, 1949, 'youtube', 'HhOK1-whpsc', 'https://youtu.be/HhOK1-whpsc', '「右肩の蝶」　鏡音レン', 'noripy', 'Original', '2023-07-12', 0),
(106931, 1437, 'niconico', 'sm1961633', 'http://www.nicovideo.jp/watch/sm1961633', '初音ミク・鏡音リン「Promise」【オリジナル曲】', 'samfree', 'Original', '2008-01-05', 0),
(816019, 1437, 'youtube', 'w3RBNI6kz-4', 'https://youtu.be/w3RBNI6kz-4', '【初音ミク・鏡音リン】Promise (附中文字幕)', 'shield000', 'Other', '2008-03-18', 0),
(140708, 4230, 'niconico', 'sm6529016', 'http://www.nicovideo.jp/watch/sm6529016', '初音ミクオリジナル曲 「from Y to Y」', 'ジミーサムP / OneRoom', 'Original', '2009-03-23', 0),
(246882, 4230, 'youtube', '9pQR4a5sisE', 'https://youtu.be/9pQR4a5sisE', 'Hatsune Miku - "from Y to Y" (English & romaji subs)', 'ikuy398', 'Other', '2009-04-01', 0),
(452339, 4230, 'youtube', 'CDTiyUm5ggM', 'https://youtu.be/CDTiyUm5ggM', '初音ミク from Y to Y', 'hatunemikulove', 'Reprint', '2009-04-04', 0),
(888851, 4230, 'youtube', 'b9KgADc-vOQ', 'https://youtu.be/b9KgADc-vOQ', '初音ミクオリジナル曲 「from Y to Y」', 'MonkeeATC', 'Reprint', '2009-03-31', 0),
(1434867, 4230, 'youtube', 'jTm6Q5Pj_Jo', 'https://youtu.be/jTm6Q5Pj_Jo', 'Hatsune Miku - "from Y to Y" (subbed again)', 'ikuy398', 'Reprint', '2009-11-25', 0),
(137610, 459, 'niconico', 'sm2053548', 'http://www.nicovideo.jp/watch/sm2053548', '【初音ミク】 サイハテ 【アニメ風PV・オリジナル曲】', '小林オニキス', 'Original', '2008-01-16', 0),
(193510, 459, 'youtube', 'ZM_rzQx4p5Q', 'https://youtu.be/ZM_rzQx4p5Q', 'Miku''s "サイハテ" in English Lyric', 'soundares', 'Other', '2008-04-27', 0),
(752306, 459, 'youtube', 'TYhjnpLbKaA', 'https://youtu.be/TYhjnpLbKaA', '初音ミク サイハテ', 'hatunemikulove', 'Reprint', '2008-10-21', 0),
(1180717, 459, 'youtube', 'WRAT8o8cSVs', 'https://youtu.be/WRAT8o8cSVs', 'Hatsune Miku - サイハテ - Saihate - The Farthest End - Vocaloid 初音ミク', 'JackOverkill', 'Reprint', '2013-05-26', 0),
(137810, 2442, 'youtube', 'l62uUZqz0Z8', 'https://youtu.be/l62uUZqz0Z8', 'livetune - ストロボナイツ', 'kz-livetune', 'Original', '2011-12-15', 0),
(446108, 2442, 'youtube', '98FXzJzk8d4', 'https://youtu.be/98FXzJzk8d4', 'Strobo Nights', 'kz(livetune) - Topic', 'Original', '2018-07-10', 0),
(1138696, 2442, 'niconico', 'sm1657814', 'http://www.nicovideo.jp/watch/sm1657814', '初音ミクがオリジナル曲を歌ってくれました「ストロボナイツ」', 'kz', 'Original', '2007-11-30', 0),
(1138697, 2442, 'youtube', 'aijIGJeXP-o', 'https://youtu.be/aijIGJeXP-o', '【初音ミク】ストロボナイツ', 'yukkie1969', 'Reprint', '2007-12-01', 0),
(1172, 1516, 'niconico', 'sm7756597', 'http://www.nicovideo.jp/watch/sm7756597', '【初音ミク(とく)】SPiCa【オリジナル曲】', 'toku', 'Original', NULL, 0),
(49009, 1516, 'youtube', 'orbCMnvvNwI', 'https://youtu.be/orbCMnvvNwI', 'SPiCa  - Headphone-Tokyo feat. miku [Official]', 'GARNiDELiA', 'Original', NULL, 0),
(964983, 1516, 'youtube', 'sf5igfcIw4A', 'https://youtu.be/sf5igfcIw4A', 'Hatsune Miku - SPiCa +mp3', 'Bgh73', 'Reprint', '2010-05-22', 0),
(986262, 1516, 'youtube', 'ec3V80b0S2c', 'https://youtu.be/ec3V80b0S2c', 'SPiCa (feat. Hatsune Miku)', 'tokuP - Topic', 'Original', '2020-04-03', 0),
(107556, 3019, 'niconico', 'sm7696158', 'http://www.nicovideo.jp/watch/sm7696158', '[初音ミク]  愛言葉  [オリジナル曲]', 'DECO*27', 'Original', '2009-07-20', 0),
(334570, 3019, 'youtube', 'qUuK1rdmuv4', 'https://youtu.be/qUuK1rdmuv4', '[30fps Full風] Love Words  愛言葉 "AI KOTOBA" - 初音ミク Hatsune Miku DIVA English Romaji subtitles', 'googoo888', 'Other', '2012-01-21', 0),
(593202, 3019, 'youtube', 'I0eeS5wYGzI', 'https://youtu.be/I0eeS5wYGzI', '愛言葉', 'DECO*27 - Topic', 'Original', '2018-11-14', 0),
(1031865, 3019, 'youtube', 'Uc-xJaJhP0I', 'https://youtu.be/Uc-xJaJhP0I', '愛言葉 Remastered Version (feat. 初音ミク)', 'DECO*27 - Topic', 'Original', '2018-11-14', 0),
(1180719, 3019, 'youtube', 'kUlU_2wpjAk', 'https://youtu.be/kUlU_2wpjAk', '【Hatsune Miku】Ai Kotoba (愛言葉) - 2009/07/21', 'Trinoune', 'Reprint', '2025-04-23', 0),
(106710, 1322, 'niconico', 'sm1715919', 'http://www.nicovideo.jp/watch/sm1715919', '初音ミク　が　オリジナル曲を歌ってくれたよ「メルト」', 'ryo', 'Original', '2007-12-07', 0),
(191000, 1322, 'youtube', 'BDDYKsNRW3k', 'https://youtu.be/BDDYKsNRW3k', 'Hatsune Miku sings us the original「Melt」   Niconico Video GINZA', 'Suavis Station', 'Reprint', '2014-11-24', 0),
(454543, 1322, 'youtube', 'sV1fYSyQre4', 'https://youtu.be/sV1fYSyQre4', '初音ミク メルト', 'hatunemikulove', 'Reprint', '2008-10-29', 0),
(1601022, 1322, 'youtube', 'o1jAMSQyVPc', 'https://youtu.be/o1jAMSQyVPc', '初音ミク「メルト」', 'singtur', 'Reprint', '2007-12-12', 0);

-- Hatsune Miku x Kodo series (VocaDB release-event series 255).
-- Series and events: https://vocadb.net/Event/SeriesDetails/255 . Song lists: https://vocadb.net/L/7024, /L/8961, /L/13030 .
-- Placeholder song 15591 (Kodo taiko interludes) is dropped by shared/placeholder-song.ts, so these lists carry 60 lines, not 74.
-- License: https://wiki.vocadb.net/docs/license
-- Retrieved: 2026-11-04T06:16:33.715Z
-- INSERT OR IGNORE makes this file a no-op once 0001 already carries the same rows.
INSERT OR IGNORE INTO series (id, name, name_ja, description, source_url, retrieved_at) VALUES
(255, '初音ミク×鼓童', '初音ミク×鼓童', 'A collaboration concert between [Hatsune Miku (初音ミク)](http://vocadb.net/Ar/1) and professional drumming troupe [Kodō (鼓童)](http://vocadb.net/Ar/56929).', 'https://vocadb.net/Event/SeriesDetails/255', '2026-11-04T06:16:33.715Z');
INSERT OR IGNORE INTO performances (id, series_id, name, name_ja, venue_name, country_code, start_date, end_date, showtime_local, timezone, time_precision, time_evidence, role, series_number, series_suffix, song_list_id, vocadb_status, source_url, retrieved_at) VALUES
(2947, 255, '初音ミク×鼓童スペシャルライブ', '初音ミク×鼓童スペシャルライブ', 'NHK Hall', 'JP', '2017-03-04', '2017-03-05', NULL, NULL, 'day', NULL, 'show', 2017, NULL, 7024, 'Finished', 'https://vocadb.net/E/2947', '2026-11-04T06:16:33.715Z'),
(2948, 255, '初音ミク×鼓童スペシャルライブ２０１８', '初音ミク×鼓童スペシャルライブ２０１８', 'NHK Hall', 'JP', '2018-06-02', '2018-06-03', NULL, NULL, 'day', NULL, 'show', 2018, NULL, 8961, 'Finished', 'https://vocadb.net/E/2948', '2026-11-04T06:16:33.715Z'),
(2886, 255, '初音ミク×鼓童スペシャルライブ２０２０～結～', '初音ミク×鼓童スペシャルライブ２０２０～結～', 'NHK Hall', 'JP', NULL, NULL, NULL, NULL, 'day', NULL, 'show', 2020, NULL, NULL, 'Finished', 'https://vocadb.net/E/2886', '2026-11-04T06:16:33.715Z'),
(5910, 255, '初音ミク×鼓童スペシャルライブ２０２３ ～結～', '初音ミク×鼓童スペシャルライブ２０２３ ～結～', 'NHK Hall', 'JP', '2023-06-03', '2023-06-04', NULL, NULL, 'day', NULL, 'show', 2023, NULL, 13030, 'Finished', 'https://vocadb.net/E/5910', '2026-11-04T06:16:33.715Z'),
(12940, 255, '初音ミク×鼓童スペシャルライブ～響演～', '初音ミク×鼓童スペシャルライブ～響演～', 'NHK Hall', 'JP', '2026-11-20', '2026-11-21', NULL, NULL, 'day', NULL, 'show', 2026, NULL, NULL, 'Finished', 'https://vocadb.net/E/12940', '2026-11-04T06:16:33.715Z');
INSERT OR IGNORE INTO performance_links (performance_id, url, description) VALUES
(2947, 'https://kodo-miku.com/2017/index.html', 'Website'),
(2948, 'https://kodo-miku.com/2018/index.html', 'Website'),
(2886, 'https://kodo-miku.com/', 'Website  '),
(2886, 'https://twitter.com/kodo_miku/status/1254637364887949312?s=19', 'Twitter (Postponement)'),
(2886, 'https://twitter.com/kodo_miku/status/1353583380097507333', 'Twitter (Cancellation)'),
(5910, 'https://blog.piapro.net/2023/02/mon2302151.html', 'HATSUNE MIKU OFFICIAL BLOG'),
(5910, 'https://w.pia.jp/t/kodo-miku-t/', 'Ticket PIA'),
(5910, 'https://kodo-miku.com/', 'Website'),
(5910, 'https://prtimes.jp/main/html/rd/p/000000183.000052709.html', 'PR TIMES'),
(5910, 'https://twitter.com/kodo_miku/status/1625676398202617858', 'Twitter (Announcement)'),
(12940, 'https://www.event.nhk.or.jp/e-portal/detail.html?id=4460', 'NHK'),
(12940, 'https://kyouen-kodo-miku.com/', 'Website');
INSERT OR IGNORE INTO edition_premieres (series_id, series_number, premiere_performance_id, premiere_date, premiere_showtime_local, rule) VALUES
(255, 2017, 2947, '2017-03-04', NULL, 'Earliest start_date among role=show for the same series_id and series_number. role=broadcast is excluded. Equal dates prefer the lower performance id. VocaDB dates are day precision and are not replaced by later livestream dates.'),
(255, 2018, 2948, '2018-06-02', NULL, 'Earliest start_date among role=show for the same series_id and series_number. role=broadcast is excluded. Equal dates prefer the lower performance id. VocaDB dates are day precision and are not replaced by later livestream dates.'),
(255, 2023, 5910, '2023-06-03', NULL, 'Earliest start_date among role=show for the same series_id and series_number. role=broadcast is excluded. Equal dates prefer the lower performance id. VocaDB dates are day precision and are not replaced by later livestream dates.'),
(255, 2026, 12940, '2026-11-20', NULL, 'Earliest start_date among role=show for the same series_id and series_number. role=broadcast is excluded. Equal dates prefer the lower performance id. VocaDB dates are day precision and are not replaced by later livestream dates.');
INSERT OR IGNORE INTO song_lists (id, name, featured_category, source_url, retrieved_at, announced_at) VALUES
(7024, 'Hatsune Miku × Kodō Special Live', 'Concerts', 'https://vocadb.net/L/7024', '2026-11-04T06:16:33.715Z', NULL),
(8961, 'Hatsune Miku × Kodō Special Live 2018', 'Concerts', 'https://vocadb.net/L/8961', '2026-11-04T06:16:33.715Z', NULL),
(13030, 'Hatsune Miku × Kodō Special Live 2023 ~Yui~', 'Concerts', 'https://vocadb.net/L/13030', '2026-11-04T06:16:33.715Z', NULL);
INSERT OR IGNORE INTO songs (id, name, name_ja, name_en, artist_string, song_type, publish_date, length_seconds, source_url, retrieved_at) VALUES
(8394, '千本桜', '千本桜', 'A Thousand Cherry Blossoms', '黒うさP feat. 初音ミク', 'Original', '2011-09-17', 246, 'https://vocadb.net/S/8394', '2026-11-04T06:16:33.715Z'),
(2925, '初音ミクの消失 -DEAD END-', '初音ミクの消失 -DEAD END-', 'The Disappearance of Hatsune Miku -DEAD END-', 'cosMo@暴走P feat. 初音ミク', 'Remix', '2008-04-09', 287, 'https://vocadb.net/S/2925', '2026-11-04T06:16:33.715Z'),
(106773, 'エイリアンエイリアン', 'エイリアンエイリアン', 'Alien Alien', 'ナユタン星人 feat. 初音ミク', 'Remaster', '2016-04-05', 182, 'https://vocadb.net/S/106773', '2026-11-04T06:16:33.715Z'),
(20, 'ワールズエンド・ダンスホール', 'ワールズエンド・ダンスホール', 'World''s End Dancehall', 'wowaka feat. 初音ミク, 巡音ルカ', 'Original', '2010-05-18', 218, 'https://vocadb.net/S/20', '2026-11-04T06:16:33.715Z'),
(1363, 'からくりピエロ', 'からくりピエロ', 'Clockwork Clown', '40mP feat. 初音ミク', 'Original', '2011-07-15', 295, 'https://vocadb.net/S/1363', '2026-11-04T06:16:33.715Z'),
(1508, '裏表ラバーズ', '裏表ラバーズ', 'Two-Sided Lovers', 'wowaka feat. 初音ミク', 'Original', '2009-08-30', 189, 'https://vocadb.net/S/1508', '2026-11-04T06:16:33.715Z'),
(1013335, '峰の風', '峰の風', 'Peak Wind', '鼓童 feat. 初音ミク', 'Cover', '2017-04-07', 275, 'https://vocadb.net/S/1013335', '2026-11-04T06:16:33.715Z'),
(3387, 'リモコン', 'リモコン', 'Remote Control', 'じーざすP, WONDERFUL★OPPORTUNITY! feat. 鏡音リン, 鏡音レン', 'Original', '2011-02-16', 312, 'https://vocadb.net/S/3387', '2026-11-04T06:16:33.715Z'),
(149312, 'いーあるふぁんくらぶ', 'いーあるふぁんくらぶ', '1, 2 Fanclub', 'みきとP feat. 鏡音リン, 鏡音レン', 'Cover', '2016-06-25', 238, 'https://vocadb.net/S/149312', '2026-11-04T06:16:33.715Z'),
(2879, '積乱雲グラフィティ', '積乱雲グラフィティ', 'Cumulonimbus Graffiti', 'ryo feat. 初音ミク', 'Original', '2011-08-15', 216, 'https://vocadb.net/S/2879', '2026-11-04T06:16:33.715Z'),
(1326, 'ワールドイズマイン', 'ワールドイズマイン', 'World is Mine', 'ryo, supercell feat. 初音ミク', 'Original', '2008-05-31', 255, 'https://vocadb.net/S/1326', '2026-11-04T06:16:33.715Z'),
(2927, '初音ミクの激唱', '初音ミクの激唱', 'The Intense Voice of Hatsune Miku', 'cosMo@暴走P, Storyteller feat. 初音ミク', 'Remix', '2010-07-28', 166, 'https://vocadb.net/S/2927', '2026-11-04T06:16:33.715Z'),
(14480, '39', '39', NULL, 'sasakure.UK, DECO*27 feat. 初音ミク', 'Original', '2012-07-27', 220, 'https://vocadb.net/S/14480', '2026-11-04T06:16:33.715Z'),
(8395, 'Tell Your World', NULL, 'Tell Your World', 'kz feat. 初音ミク', 'Remix', '2012-01-18', 257, 'https://vocadb.net/S/8395', '2026-11-04T06:16:33.715Z'),
(8741, '桜ノ雨', '桜ノ雨', 'Sakura Rain', 'halyosy, is, absorb feat. 初音ミク', 'Original', '2008-02-22', 401, 'https://vocadb.net/S/8741', '2026-11-04T06:16:33.715Z'),
(6489, 'celluloid', NULL, 'celluloid', 'baker feat. 初音ミク', 'Remix', '2007-10-04', 240, 'https://vocadb.net/S/6489', '2026-11-04T06:16:33.715Z'),
(112085, 'ゴーストルール', 'ゴーストルール', 'Ghost Rule', 'DECO*27, Naoki Itai feat. 初音ミク V4X (Original)', 'Original', '2016-01-08', 206, 'https://vocadb.net/S/112085', '2026-11-04T06:16:33.715Z'),
(1032, 'ロミオとシンデレラ', 'ロミオとシンデレラ', 'Romeo and Cinderella', 'doriko feat. 初音ミク', 'Original', '2009-04-06', 280, 'https://vocadb.net/S/1032', '2026-11-04T06:16:33.715Z'),
(8734, '紅一葉', '紅一葉', 'Red Leaf', '黒うさP feat. 巡音ルカ', 'Remix', '2009-05-25', 259, 'https://vocadb.net/S/8734', '2026-11-04T06:16:33.715Z'),
(16943, 'みんなみくみくにしてあげる♪ ', 'みんなみくみくにしてあげる♪ ', 'I''ll Miku Miku You♪ ', 'ika_mo, MOSAIC.TUNE feat. 初音ミク', 'Remaster', '2012-10-07', 308, 'https://vocadb.net/S/16943', '2026-11-04T06:16:33.715Z'),
(28549, 'ラズベリー＊モンスター', 'ラズベリー＊モンスター', 'Raspberry＊Monster', 'Gom, HoneyWorks feat. 初音ミク', 'Cover', '2013-04-27', 176, 'https://vocadb.net/S/28549', '2026-11-04T06:16:33.715Z'),
(63276, 'ヒビカセ', 'ヒビカセ', 'Resonate', 'Giga feat. 初音ミク V3 (Solid)', 'Original', '2014-08-17', 250, 'https://vocadb.net/S/63276', '2026-11-04T06:16:33.715Z'),
(35603, 'ビバハピ', 'ビバハピ', 'Viva Happy', 'Mitchie M feat. 初音ミク', 'Original', '2013-07-26', 216, 'https://vocadb.net/S/35603', '2026-11-04T06:16:33.715Z'),
(269364, 'ロキ', 'ロキ', NULL, 'みきとP feat. 鏡音リン V4X (Power), 鏡音レン V4X (Power)', 'Cover', '2020-02-13', 232, 'https://vocadb.net/S/269364', '2026-11-04T06:16:33.715Z'),
(1013337, '南部牛追歌', '南部牛追歌', NULL, '鼓童 feat. 初音ミク', 'Cover', '2018-06-02', 252, 'https://vocadb.net/S/1013337', '2026-11-04T06:16:33.715Z'),
(18479, '独りんぼエンヴィー', '独りんぼエンヴィー', 'Solitary Envy', 'koyori feat. 初音ミク Append (Dark)', 'Original', '2012-11-29', 202, 'https://vocadb.net/S/18479', '2026-11-04T06:16:33.715Z'),
(2982, '結ンデ開イテ羅刹ト骸', '結ンデ開イテ羅刹ト骸', 'Close and Open, Demons and the Dead', 'ハチ feat. 初音ミク', 'Original', '2009-07-05', 269, 'https://vocadb.net/S/2982', '2026-11-04T06:16:33.715Z'),
(1435, 'ルカルカ★ナイトフィーバー', 'ルカルカ★ナイトフィーバー', 'Luka Luka★Night Fever', 'samfree feat. 巡音ルカ', 'Original', '2009-02-12', 239, 'https://vocadb.net/S/1435', '2026-11-04T06:16:33.715Z'),
(9210, '8HIT', NULL, '8HIT', 'じーざすP, WONDERFUL★OPPORTUNITY! feat. 鏡音リン, 鏡音レン', 'Original', '2011-09-04', 235, 'https://vocadb.net/S/9210', '2026-11-04T06:16:33.715Z'),
(10951, 'ハジメテノオト', 'ハジメテノオト', 'The First Sound', 'malo feat. 初音ミク', 'Remix', '2007-10-13', 314, 'https://vocadb.net/S/10951', '2026-11-04T06:16:33.715Z'),
(121110, 'Satisfaction', NULL, 'Satisfaction', 'kz feat. 初音ミク', 'Original', '2016-06-07', 201, 'https://vocadb.net/S/121110', '2026-11-04T06:16:33.715Z'),
(1322, 'メルト', 'メルト', 'Melt', 'ryo feat. 初音ミク', 'Original', '2007-12-07', 256, 'https://vocadb.net/S/1322', '2026-11-04T06:16:33.715Z'),
(480845, 'NEPPUU〜熱風〜', 'NEPPUU〜熱風〜', 'NEPPUU ~Blistering Wind~', 'みきとP feat. 初音ミク V4X (Solid)', 'Original', '2023-03-07', 276, 'https://vocadb.net/S/480845', '2026-11-04T06:16:33.715Z'),
(1383, 'Sweet Devil', NULL, 'Sweet Devil', '八王子P feat. 初音ミク', 'Original', '2010-02-14', 237, 'https://vocadb.net/S/1383', '2026-11-04T06:16:33.715Z'),
(164074, 'ヒバナ', 'ヒバナ', 'SPARKS', 'DECO*27, Rockwell feat. 初音ミク, 初音ミク V4 (English)', 'Original', '2017-08-04', 202, 'https://vocadb.net/S/164074', '2026-11-04T06:16:33.715Z'),
(129109, '太陽系デスコ', '太陽系デスコ', 'Solar System Disco', 'ナユタン星人 feat. 初音ミク', 'Remaster', '2016-12-31', 209, 'https://vocadb.net/S/129109', '2026-11-04T06:16:33.715Z'),
(1013343, 'いのちもやしてたたけよ', 'いのちもやしてたたけよ', NULL, '鼓童 feat. 初音ミク', 'Cover', '2023-06-03', 0, 'https://vocadb.net/S/1013343', '2026-11-04T06:16:33.715Z'),
(99595, '祭りだヘイカモン', '祭りだヘイカモン', 'It’s a Festival, Hey Come On!', 'ピノキオピー feat. 初音ミク', 'Original', '2015-08-26', 238, 'https://vocadb.net/S/99595', '2026-11-04T06:16:33.715Z'),
(47401, 'どりーみんチュチュ', 'どりーみんチュチュ', 'Dreamin Chuchu', 'emon(Tes.) feat. 巡音ルカ', 'Original', '2014-02-28', 241, 'https://vocadb.net/S/47401', '2026-11-04T06:16:33.715Z'),
(164109, '大江戸ジュリアナイト', '大江戸ジュリアナイト', NULL, 'Mitchie M feat. 初音ミク, KAITO V3 (Straight)', 'Original', '2017-08-30', 228, 'https://vocadb.net/S/164109', '2026-11-04T06:16:33.715Z'),
(121116, 'Amazing Dolce', NULL, 'Amazing Dolce', 'ひとしずくP, やま△ feat. various', 'Original', '2016-12-31', 239, 'https://vocadb.net/S/121116', '2026-11-04T06:16:33.715Z'),
(1797, 'glow', NULL, 'glow', 'keeno feat. 初音ミク Append (Dark)', 'Original', '2010-06-28', 283, 'https://vocadb.net/S/1797', '2026-11-04T06:16:33.715Z'),
(207476, '僕が夢を捨てて大人になるまで', '僕が夢を捨てて大人になるまで', 'Until I Throw My Dreams Away and Become an Adult', '傘村トータ feat. 初音ミク V4X (Original)', 'Original', '2018-10-10', 216, 'https://vocadb.net/S/207476', '2026-11-04T06:16:33.715Z'),
(192291, '劣等上等', '劣等上等', 'BRING IT ON', 'Giga feat. 鏡音リン, 鏡音レン', 'Original', '2018-07-13', 235, 'https://vocadb.net/S/192291', '2026-11-04T06:16:33.715Z'),
(186877, 'グリーンライツ・セレナーデ', 'グリーンライツ・セレナーデ', 'Greenlights Serenade', 'Kimura, Sakurai, Omoi feat. 初音ミク', 'Original', '2018-07-05', 245, 'https://vocadb.net/S/186877', '2026-11-04T06:16:33.715Z'),
(423456, 'Blessing', NULL, 'Blessing', 'halyosy feat. various', 'Remaster', '2022-07-20', 271, 'https://vocadb.net/S/423456', '2026-11-04T06:16:33.715Z'),
(89726, 'Hand in Hand', NULL, 'Hand in Hand', 'kz feat. 初音ミク', 'Original', '2015-07-08', 320, 'https://vocadb.net/S/89726', '2026-11-04T06:16:33.715Z');
INSERT OR IGNORE INTO setlist_items (song_list_id, position, listed_song_id, notes) VALUES
(7024, 2, 8394, ''),
(7024, 3, 2925, ''),
(7024, 4, 106773, ''),
(7024, 5, 20, ''),
(7024, 6, 1363, ''),
(7024, 7, 1508, ''),
(7024, 9, 1013335, ''),
(7024, 10, 3387, ''),
(7024, 11, 149312, ''),
(7024, 12, 2879, ''),
(7024, 14, 1326, ''),
(7024, 15, 2927, ''),
(7024, 16, 14480, ''),
(7024, 17, 8395, ''),
(7024, 18, 8741, ''),
(7024, 19, 6489, ''),
(7024, 20, 112085, ''),
(7024, 21, 1032, ''),
(7024, 22, 8734, ''),
(8961, 1, 16943, ''),
(8961, 2, 28549, ''),
(8961, 3, 63276, ''),
(8961, 4, 35603, ''),
(8961, 5, 269364, ''),
(8961, 6, 149312, ''),
(8961, 8, 1013337, ''),
(8961, 9, 18479, ''),
(8961, 10, 2982, ''),
(8961, 11, 20, ''),
(8961, 12, 1435, ''),
(8961, 16, 2927, ''),
(8961, 17, 9210, ''),
(8961, 18, 3387, ''),
(8961, 20, 1326, ''),
(8961, 21, 8395, ''),
(8961, 22, 10951, ''),
(8961, 23, 121110, ''),
(8961, 24, 8394, ''),
(8961, 25, 8741, ''),
(8961, 26, 1322, ''),
(13030, 2, 480845, ''),
(13030, 3, 1383, ''),
(13030, 4, 164074, ''),
(13030, 5, 129109, ''),
(13030, 6, 1013343, ''),
(13030, 9, 99595, ''),
(13030, 10, 47401, ''),
(13030, 11, 164109, ''),
(13030, 12, 121116, ''),
(13030, 14, 1797, ''),
(13030, 15, 207476, ''),
(13030, 17, 192291, ''),
(13030, 18, 3387, ''),
(13030, 19, 149312, ''),
(13030, 21, 1326, ''),
(13030, 22, 186877, ''),
(13030, 23, 8395, ''),
(13030, 24, 8394, ''),
(13030, 25, 423456, ''),
(13030, 26, 89726, '');
INSERT OR IGNORE INTO setlist_item_songs (song_list_id, position, song_id, role) VALUES
(7024, 2, 8394, 'listed'),
(7024, 3, 2925, 'listed'),
(7024, 4, 106773, 'listed'),
(7024, 5, 20, 'listed'),
(7024, 6, 1363, 'listed'),
(7024, 7, 1508, 'listed'),
(7024, 9, 1013335, 'listed'),
(7024, 10, 3387, 'listed'),
(7024, 11, 149312, 'listed'),
(7024, 12, 2879, 'listed'),
(7024, 14, 1326, 'listed'),
(7024, 15, 2927, 'listed'),
(7024, 16, 14480, 'listed'),
(7024, 17, 8395, 'listed'),
(7024, 18, 8741, 'listed'),
(7024, 19, 6489, 'listed'),
(7024, 20, 112085, 'listed'),
(7024, 21, 1032, 'listed'),
(7024, 22, 8734, 'listed'),
(8961, 1, 16943, 'listed'),
(8961, 2, 28549, 'listed'),
(8961, 3, 63276, 'listed'),
(8961, 4, 35603, 'listed'),
(8961, 5, 269364, 'listed'),
(8961, 6, 149312, 'listed'),
(8961, 8, 1013337, 'listed'),
(8961, 9, 18479, 'listed'),
(8961, 10, 2982, 'listed'),
(8961, 11, 20, 'listed'),
(8961, 12, 1435, 'listed'),
(8961, 16, 2927, 'listed'),
(8961, 17, 9210, 'listed'),
(8961, 18, 3387, 'listed'),
(8961, 20, 1326, 'listed'),
(8961, 21, 8395, 'listed'),
(8961, 22, 10951, 'listed'),
(8961, 23, 121110, 'listed'),
(8961, 24, 8394, 'listed'),
(8961, 25, 8741, 'listed'),
(8961, 26, 1322, 'listed'),
(13030, 2, 480845, 'listed'),
(13030, 3, 1383, 'listed'),
(13030, 4, 164074, 'listed'),
(13030, 5, 129109, 'listed'),
(13030, 6, 1013343, 'listed'),
(13030, 9, 99595, 'listed'),
(13030, 10, 47401, 'listed'),
(13030, 11, 164109, 'listed'),
(13030, 12, 121116, 'listed'),
(13030, 14, 1797, 'listed'),
(13030, 15, 207476, 'listed'),
(13030, 17, 192291, 'listed'),
(13030, 18, 3387, 'listed'),
(13030, 19, 149312, 'listed'),
(13030, 21, 1326, 'listed'),
(13030, 22, 186877, 'listed'),
(13030, 23, 8395, 'listed'),
(13030, 24, 8394, 'listed'),
(13030, 25, 423456, 'listed'),
(13030, 26, 89726, 'listed');
INSERT OR IGNORE INTO videos (vocadb_pv_id, song_id, platform, platform_video_id, url, title, author, pv_type, publish_date, disabled) VALUES
(140817, 8394, 'niconico', 'sm15630734', 'http://www.nicovideo.jp/watch/sm15630734', '『初音ミク』千本桜『オリジナル曲PV』', '黒うさ', 'Original', '2011-09-17', 0),
(165724, 8394, 'youtube', 'HjXbSf-9lMM', 'https://youtu.be/HjXbSf-9lMM', '[Eng+Karaoke]【Hatsune Miku】 千本桜 / Thousand Sakura (黒うさP)', 'puddi', 'Other', '2011-09-19', 0),
(237140, 8394, 'youtube', 'shs0rAiwsGQ', 'https://youtu.be/shs0rAiwsGQ', '「ＭＶ」　千本桜　WhiteFlame feat 初音ミク', 'WhiteFlame official', 'Original', '2014-12-02', 0),
(325231, 8394, 'youtube', '8VEQZseJO8Y', 'https://youtu.be/8VEQZseJO8Y', 'Kurousa-P feat. Hatsune Miku: Senbonzakura [Malay/English/Romaji] Sub', 'Ikhwan-san EQ-01', 'Other', '2017-06-11', 0),
(509301, 8394, 'youtube', 'nHGW_wUfqkQ', 'https://youtu.be/nHGW_wUfqkQ', '千本桜 (feat. Hatsune Miku)', 'WhiteFlame - Topic', 'Original', '2020-04-03', 0),
(600148, 8394, 'youtube', 'PJFNE9YiYX8', 'https://youtu.be/PJFNE9YiYX8', '「千本桜」　WhiteFlame feat 初音ミク', 'syana2010', 'Reprint', '2011-12-09', 0),
(1391716, 2925, 'niconico', 'sm2937784', 'http://www.nicovideo.jp/watch/sm2937784', '初音ミクオリジナル曲　「初音ミクの消失（LONG VERSION）」', 'cosMo＠暴走P', 'Original', '2008-04-08', 0),
(1391717, 2925, 'youtube', 'FxgjwFX4uSY', 'https://youtu.be/FxgjwFX4uSY', '初音ミクの消失-DEAD END-.wmv', 'noranyan64', 'Reprint', '2010-07-21', 0),
(1391718, 2925, 'youtube', '4tx9w6dYpyw', 'https://youtu.be/4tx9w6dYpyw', '初音ミク　初音ミクの消失 LONG VERSION', 'hatunemikulove', 'Reprint', '2008-10-27', 0),
(178251, 106773, 'niconico', 'sm28576299', 'http://www.nicovideo.jp/watch/sm28576299', 'エイリアンエイリアン / 初音ミク', 'ナユタン星人', 'Original', '2016-04-05', 0),
(182592, 106773, 'youtube', 'vRpbtf8_7XM', 'https://youtu.be/vRpbtf8_7XM', '【Miku Hatsune】Alien Alien - Eng Sub【Nayutalien】', 'Forgetfulsubs', 'Other', '2016-04-27', 0),
(185054, 106773, 'youtube', '-odm18Ghl7U', 'https://youtu.be/-odm18Ghl7U', '[VIỆT SUB] ALIEN ALIEN - Hatsune Miku [Yoroyuza★Team]', 'Luna★Dreamer ヽ(´・ω・)ノ', 'Other', '2016-05-30', 0),
(388220, 106773, 'youtube', '2t1NMRse6aI', 'https://youtu.be/2t1NMRse6aI', 'ナユタン星人 - エイリアンエイリアン (ft.初音ミク) OFFICIAL MUSIC VIDEO', 'ナユタン星人Official / NayutalieN', 'Original', '2020-01-30', 0),
(504952, 106773, 'youtube', '-GqkIivCsfQ', 'https://youtu.be/-GqkIivCsfQ', 'エイリアンエイリアン', 'NayutalieN - Topic', 'Original', '2021-07-09', 0),
(1201758, 106773, 'bilibili', '114273627936195', 'https://www.bilibili.com/video/av114273627936195', 'ナユタン星人 - エイリアンエイリアン/Alien Alien(ft.初音未来) OFFICIAL MUSIC VIDEO', 'ナユタン星人_官方', 'Original', '2025-04-04', 0),
(208541, 20, 'niconico', 'sm10759623', 'http://www.nicovideo.jp/watch/sm10759623', '初音ミク・巡音ルカ　オリジナル曲　「ワールズエンド・ダンスホール」', 'wowaka', 'Original', '2010-05-18', 0),
(241978, 20, 'youtube', 'ZB75e7vzX0I', 'https://youtu.be/ZB75e7vzX0I', 'wowaka 『ワールズエンド・ダンスホール』feat. 初音ミク＆巡音ルカ', 'ヒトリエ / wowaka', 'Original', '2017-09-05', 0),
(148051, 1363, 'niconico', 'sm15022913', 'http://www.nicovideo.jp/watch/sm15022913', '【初音ミク（40㍍）】 からくりピエロ 【オリジナルPV】', '40mP', 'Original', '2011-07-15', 0),
(202537, 1363, 'youtube', 'xxFkW3PCT5M', 'https://youtu.be/xxFkW3PCT5M', '【初音ミク(40㍍)】 からくりピエロ Karakuri Pierrot【オリジナル】', '40meterP', 'Original', '2011-12-02', 0),
(227160, 1363, 'youtube', 'DDjcqu9uvUE', 'https://youtu.be/DDjcqu9uvUE', '[60fps Full風] からくりピエロ Puppet Clown, Pierrot  - Hatsune Miku 初音ミク Project DIVA Arcade English Romaji', 'googoo888', 'Other', '2015-11-23', 0),
(409753, 1363, 'bilibili', '711068977', 'https://www.bilibili.com/video/av711068977', '【40mP】からくりピエロ Karakuri Pierrot【初音ミク】', '40mP_公式', 'Original', '2020-06-19', 0),
(102674, 1508, 'niconico', 'sm8082467', 'http://www.nicovideo.jp/watch/sm8082467', '初音ミク　オリジナル曲　「裏表ラバーズ」', 'wowaka', 'Original', '2009-08-30', 0),
(241951, 1508, 'youtube', 'b_cuMcDWwsI', 'https://youtu.be/b_cuMcDWwsI', 'wowaka 『裏表ラバーズ』feat. 初音ミク / wowaka - Ura-Omote Lovers (Official Video) ft. Hatsune Miku', 'ヒトリエ / wowaka', 'Original', '2017-09-05', 0),
(1167748, 1508, 'bilibili', '661', 'https://www.bilibili.com/video/av661', 'VOCALOID 初音ミク「裏表ラバーズ」', '折射', 'Reprint', '2009-10-16', 0),
(1434687, 1508, 'youtube', 'cE5vZ7ReRUA', 'https://youtu.be/cE5vZ7ReRUA', '初音ミク　オリジナル曲　「裏表ラバーズ」', 'KazearashiP', 'Reprint', '2009-09-07', 0),
(1537052, 1013335, 'youtube', 'DHKETQtMM_w', 'https://youtu.be/DHKETQtMM_w', '【1080p60】Peak Wind「峰の風」【初音ミク x KODO】', 'TokyoMiku39 (Christian Charles)', 'Other', '2017-04-26', 0),
(137885, 3387, 'niconico', 'sm13612500', 'http://www.nicovideo.jp/watch/sm13612500', '【鏡音リンレン】リモコン【オリジナル/ワンオポ】', 'ワンオポ', 'Original', '2011-02-15', 0),
(168091, 3387, 'youtube', '1st0XSY0VKQ', 'https://youtu.be/1st0XSY0VKQ', '【鏡音リンレン】リモコン【MV】/ Remote Control', 'WONDERFUL★OPPORTUNITY!', 'Original', '2013-12-02', 0),
(168092, 3387, 'youtube', 'xdXlrrFw-xQ', 'https://youtu.be/xdXlrrFw-xQ', '[Rin, Len] Remote Controller (english & romaji subbed) [lyrics in the description]', 'blacksaingrain', 'Other', '2011-03-02', 0),
(325232, 3387, 'youtube', 'SgItj2HBEvo', 'https://youtu.be/SgItj2HBEvo', 'Jesus P feat Rin, Len: Rimokon (Remote Control) [English/Romaji/Malay] Sub', 'Ikhwan-san EQ-01', 'Other', '2017-06-17', 0),
(504059, 3387, 'youtube', 'ugX0EEq17qA', 'https://youtu.be/ugX0EEq17qA', 'リモコン', 'WONDERFUL★OPPORTUNITY! - Topic', 'Original', '2018-07-23', 0),
(504060, 3387, 'youtube', 'eXzj6AAbURI', 'https://youtu.be/eXzj6AAbURI', 'リモコン-オリジナル ver.- (feat. Kagamine Rin & Kagamine Len)', 'WONDERFUL★OPPORTUNITY! - Topic', 'Original', '2020-04-04', 0),
(1231824, 3387, 'youtube', 'N4UfoDdGk9U', 'https://youtu.be/N4UfoDdGk9U', 'リモコン (feat. 鏡音リン & 鏡音レン)', 'WONDERFUL★OPPORTUNITY! - Topic', 'Original', '2020-04-03', 0),
(409619, 149312, 'youtube', '9x3ADFf9Ads', 'https://youtu.be/9x3ADFf9Ads', '【Kagamine Rin & Len】1, 2 Fanclub【Sub Español/English】Magical Mirai 2018 Tokyo MX', 'Stemmi Ichiba Mazuki', 'Other', '2019-07-01', 0),
(409620, 149312, 'youtube', '-6WZk9IoKvk', 'https://youtu.be/-6WZk9IoKvk', 'Len & Rin Kagamine - 1 2 Fanclub | Magical Mirai 2017 English Subtitles', 'Vocaloid Vevo', 'Other', '2018-02-21', 0),
(284344, 2879, 'youtube', 'XKOoIAYSkZQ', 'https://youtu.be/XKOoIAYSkZQ', 'ryo(supercell) feat. Hatsune Miku - Sekiranun Graffiti feat. Hatsune Miku', '', 'Original', '2013-02-27', 1),
(668844, 2879, 'youtube', 'roABID20GjU', 'https://youtu.be/roABID20GjU', 'Sekiranun Graffiti (feat. Hatsune Miku) (US/CA)', 'Supercell - Topic', 'Original', '2021-09-27', 0),
(707552, 2879, 'youtube', 'FEmfBKZGTbY', 'https://youtu.be/FEmfBKZGTbY', '【初音ミク - Hatsune Miku 】 Sekiranun Graffiti (HD)', 'Loonatic-39', 'Reprint', '2016-08-02', 0),
(731016, 2879, 'niconico', 'sm16080219', 'http://www.nicovideo.jp/watch/sm16080219', '【初音ミク】積乱雲グラフィティ【HD_PV】', 'Sil', 'Reprint', '2011-11-05', 0),
(43113, 1326, 'youtube', 'JW-bFg06Qgc', 'https://youtu.be/JW-bFg06Qgc', 'Miku''s "ワールドイズマイン" with English Lyric Cleaned up ver', 'soundares', 'Other', NULL, 0),
(89787, 1326, 'niconico', 'sm3504435', 'http://www.nicovideo.jp/watch/sm3504435', '初音ミク　が　オリジナル曲を歌ってくれたよ「ワールドイズマイン」', 'ryo', 'Original', '2008-05-31', 0),
(454539, 1326, 'youtube', 'BrzIGkhF2Ak', 'https://youtu.be/BrzIGkhF2Ak', '初音ミク ワールドイズマイン', 'hatunemikulove', 'Reprint', '2008-10-29', 0),
(191038, 2927, 'youtube', 'wiR4dqslt_g', 'https://youtu.be/wiR4dqslt_g', '【初音ミク】初音ミクの激唱【Project DIVA F 2nd】', 'KamJPCH', 'Reprint', '2014-03-27', 0),
(191039, 2927, 'youtube', 'dvxW1ak1wYE', 'https://youtu.be/dvxW1ak1wYE', '【Project DIVA Arcade】初音ミクの激唱【PV/1080p】', 'myu10', 'Other', '2012-11-17', 0),
(249391, 2927, 'youtube', 'VFtJk-vgti4', 'https://youtu.be/VFtJk-vgti4', 'Hatsune Miku: Project DIVA F 2nd - [PV] "The Intense Voice of Hatsune Miku" (Eng Subs/Sub. Esp)', 'Karin''s Channel', 'Other', '2017-01-30', 0),
(957551, 2927, 'youtube', 'ngwfUWsOZdQ', 'https://youtu.be/ngwfUWsOZdQ', '初音-初音未來的激唱', '夜魅凜熙', 'Reprint', '2014-05-20', 0),
(141026, 14480, 'youtube', 'ecU_uJRzhfk', 'https://youtu.be/ecU_uJRzhfk', 'sasakure.UK x DECO*27 - 39 feat. Hatsune Miku', 'Inc. U/M/A/A', 'Original', '2012-07-31', 0),
(141027, 14480, 'niconico', 'so18274463', 'http://www.nicovideo.jp/watch/so18274463', '【sasakure.UK×DECO*27】39【Music Video】', '', 'Original', '2012-07-27', 0),
(325288, 14480, 'youtube', 'k1QRueelzAE', 'https://youtu.be/k1QRueelzAE', '[Hatsune Miku] 39 (English / Romaji / Malay Sub)', 'Ikhwan-san EQ-01', 'Other', '2017-12-08', 0),
(444769, 14480, 'niconico', '1341499584', 'http://www.nicovideo.jp/watch/1341499584', 'sasakure.UK×DECO*27 - 39 feat. 初音ミク', '', 'Original', '2012-07-27', 0),
(739573, 14480, 'youtube', 'FjoV28PF038', 'https://youtu.be/FjoV28PF038', '39 (feat. 初音ミク)', 'sasakure.UK - Topic', 'Original', '2018-11-14', 0),
(984545, 14480, 'youtube', 'sbPUmI4rgsY', 'https://youtu.be/sbPUmI4rgsY', '39', 'sasakure.UK - Topic', 'Original', '2018-11-14', 0),
(1434814, 14480, 'youtube', 'OqkPcFB3qg0', 'https://youtu.be/OqkPcFB3qg0', 'Deco*27 & sasakure.UK ft. 初音ミク　- 「３９」　(English Subtitles)', 'descentsubs @Vocaloid', 'Reprint', '2014-12-11', 0),
(341889, 8395, 'youtube', 'PqJNc9KVIZE', 'https://youtu.be/PqJNc9KVIZE', 'livetune feat. 初音ミク 『Tell Your World』Music Video', 'kz-livetune', 'Original', '2012-03-12', 0),
(356522, 8395, 'youtube', 'XgeICLjIf8Y', 'https://youtu.be/XgeICLjIf8Y', 'livetune feat. 初音ミク「Tell Your World」Music Video', 'TOYSFACTORYJP', 'Original', '2012-03-12', 0),
(898319, 8395, 'youtube', 'X3D7tm5PZIY', 'https://youtu.be/X3D7tm5PZIY', 'Tell Your World', 'kz(livetune) - Topic', 'Original', '2018-09-04', 0),
(1133744, 8395, 'youtube', 'GYTZAK7lF4g', 'https://youtu.be/GYTZAK7lF4g', 'Tell Your World', '陳彥叡', 'Other', '2016-06-11', 0),
(1183101, 8395, 'youtube', '4n94ukt15qg', 'https://youtu.be/4n94ukt15qg', 'Tell Your World', 'kz(livetune) - Topic', 'Original', '2018-09-04', 0),
(1423607, 8395, 'niconico', 'sm16550626', 'http://www.nicovideo.jp/watch/sm16550626', '【初音ミク】 livetune (kz) - Tell Your World - Full size Ver.【ラジオ音源】', 'ねるとん', 'Other', '2011-12-28', 0),
(1423608, 8395, 'youtube', 'GCuo9a6dVyo', 'https://youtu.be/GCuo9a6dVyo', '初音未來-Tell Your World(GOOGLE代言歌曲)中文字幕(sm16550626)', 'pchome282000', 'Other', '2012-01-15', 0),
(148132, 8741, 'youtube', '1UAkQP8tytM', 'https://youtu.be/1UAkQP8tytM', '桜ノ雨 / 初音ミク [  Sakura no Ame / halyosy feat. Hatsune Miku] [OriginalSong]', 'halyosy', 'Original', '2012-02-22', 0),
(148133, 8741, 'niconico', 'sm2406770', 'http://www.nicovideo.jp/watch/sm2406770', '【初音ミク】桜ノ雨【オリジナル曲】', 'halyosy', 'Original', '2008-02-22', 0),
(267083, 8741, 'youtube', '3iOduZjH2L8', 'https://youtu.be/3iOduZjH2L8', '【初音ミク】桜ノ雨【中日字幕】', 'CHAN GEMINI', 'Other', '2013-03-07', 0),
(708782, 8741, 'youtube', 'MCZwBbrC680', 'https://youtu.be/MCZwBbrC680', '桜ノ雨 absorb feat.初音ミク', 'absorb - Topic', 'Original', '2019-03-18', 0),
(752317, 8741, 'youtube', 'Bc283_Ic79g', 'https://youtu.be/Bc283_Ic79g', '歌詞付き　初音ミク　桜ノ雨　PV', 'hatunemikulove', 'Reprint', '2008-10-19', 0),
(138118, 6489, 'youtube', 'E-hlpvXNesU', 'https://youtu.be/E-hlpvXNesU', 'celluloid', 'baker', 'Original', '2008-01-19', 0),
(138119, 6489, 'niconico', 'sm1204327', 'http://www.nicovideo.jp/watch/sm1204327', '「celluloid」　song by 初音ミク', 'baker', 'Original', '2007-10-04', 0),
(452285, 6489, 'youtube', '_Mj3gqShR-8', 'https://youtu.be/_Mj3gqShR-8', '「celluloid」 song by 初音ミク', 'hatunemikulove', 'Reprint', '2009-09-10', 0),
(752320, 6489, 'youtube', '3eeqbqKGLPA', 'https://youtu.be/3eeqbqKGLPA', '初音ミク　celluloid', 'hatunemikulove', 'Reprint', '2008-10-19', 0),
(165888, 112085, 'niconico', 'sm27965309', 'http://www.nicovideo.jp/watch/sm27965309', '【初音ミク】ゴーストルール【オリジナル曲】', 'DECO*27', 'Original', '2016-01-08', 0),
(165889, 112085, 'youtube', 'KushW6zvazM', 'https://youtu.be/KushW6zvazM', 'DECO*27 - Ghost Rule feat. Hatsune Miku / ゴーストルール feat. 初音ミク', 'DECO*27', 'Original', '2016-01-08', 0),
(904942, 112085, 'youtube', 'WJDDhH9o7e4', 'https://youtu.be/WJDDhH9o7e4', 'ゴーストルール', 'DECO*27 - Topic', 'Original', '2018-11-13', 0),
(86120, 1032, 'niconico', 'sm6666016', 'http://www.nicovideo.jp/watch/sm6666016', '「ロミオとシンデレラ」　オリジナル曲　vo.初音ミク', 'doriko', 'Original', NULL, 0),
(86121, 1032, 'youtube', 'rrCpDYC1P4s', 'https://youtu.be/rrCpDYC1P4s', '「ロミオとシンデレラ」　オリジナル曲　vo.初音ミク', 'KazearashiP', 'Reprint', NULL, 0),
(86122, 1032, 'youtube', '0f3FZYM76M0', 'https://youtu.be/0f3FZYM76M0', 'Miku Hatsune - Romeo and Cinderella [HD] - English Subs', 'Team Miku', 'Other', NULL, 0),
(104191, 1032, 'youtube', 'kp-plPYAPq8', 'https://youtu.be/kp-plPYAPq8', 'doriko「ロミオとシンデレラ」PV', '', 'Original', '2015-09-03', 1),
(539283, 1032, 'niconico', 'sm24610756', 'http://www.nicovideo.jp/watch/sm24610756', '(エロ注意)【PDA-FT】ロミオとシンデレラ【PV／720p】【ハニーウィップ】', 'ATLAS@台北駅の水着兄', 'Other', '2014-10-04', 0),
(777461, 1032, 'youtube', '9HrOqmiEsN8', 'https://youtu.be/9HrOqmiEsN8', '「ロミオとシンデレラ」doriko feat.初音ミク', 'doriko', 'Original', '2023-06-10', 0),
(777670, 1032, 'youtube', 'x64etY04Cvo', 'https://youtu.be/x64etY04Cvo', 'ロミオとシンデレラ', 'doriko - Topic', 'Original', '2022-10-06', 0),
(965005, 1032, 'youtube', 'fTz2a9gGRRg', 'https://youtu.be/fTz2a9gGRRg', 'Hatsune Miku - Romeo & Cinderella +mp3', 'Bgh73', 'Other', '2010-04-30', 0);
INSERT OR IGNORE INTO videos (vocadb_pv_id, song_id, platform, platform_video_id, url, title, author, pv_type, publish_date, disabled) VALUES
(1345867, 1032, 'bilibili', '11787782', 'https://www.bilibili.com/video/av11787782', '【初音ミク】罗密欧与辛德瑞拉【doriko】', 'Hanaeko', 'Reprint', '2017-07-01', 0),
(109508, 8734, 'niconico', 'sm7155972', 'http://www.nicovideo.jp/watch/sm7155972', '『巡音ルカ』紅一葉『オリジナル曲・PV付』', '黒うさ', 'Original', '2009-05-25', 0),
(452309, 8734, 'youtube', 'S_bpbRon434', 'https://youtu.be/S_bpbRon434', '巡音ルカ 紅一葉', 'hatunemikulove', 'Reprint', '2009-06-26', 0),
(509292, 8734, 'youtube', 'u1XhZiPX3eI', 'https://youtu.be/u1XhZiPX3eI', '紅一葉 (feat. Megurine Luka)', 'Release - Topic', 'Original', '2020-04-04', 0),
(963994, 8734, 'youtube', 'UO52OoC0HhA', 'https://youtu.be/UO52OoC0HhA', '[Megurine Luka] Akahitoha (English Subs)', 'scezaria', 'Other', '2009-09-07', 0),
(964964, 8734, 'youtube', 'zKK5QyQzmh4', 'https://youtu.be/zKK5QyQzmh4', 'Megurine Luka - A Red Leaf +mp3', 'Bgh73', 'Reprint', '2011-01-21', 0),
(141139, 16943, 'youtube', 'Dx9m4jpocAc', 'https://youtu.be/Dx9m4jpocAc', '【初音ミク】みんなみくみくにしてあげる♪【オリジナル】', 'MOSAIC. WAV', 'Original', '2012-10-07', 0),
(141140, 16943, 'niconico', 'sm19069321', 'http://www.nicovideo.jp/watch/sm19069321', '【初音ミク】みんなみくみくにしてあげる♪【してやんよ】', 'ika', 'Original', '2012-10-07', 0),
(197200, 16943, 'youtube', 'iIzgYT2szEk', 'https://youtu.be/iIzgYT2szEk', '【Hatsune Miku】 Minna Miku Miku Ni Shite Ageru 【English + Romaji Subs】', '', 'Other', '2012-10-18', 0),
(892986, 16943, 'youtube', 'CjICVKod-nI', 'https://youtu.be/CjICVKod-nI', 'みんなみくみくにしてあげる♪', 'Tsuruta Kamo - Topic', 'Original', '2024-01-24', 1),
(1499383, 16943, 'youtube', 'dis33i6ET9c', 'https://youtu.be/dis33i6ET9c', 'Minna MikuMiku ni Shiteageru (feat. Hatsune Miku)', 'Tsuruta Kamo - Topic', 'Original', '2025-03-26', 0),
(141495, 28549, 'youtube', 'P4dhSf8pEeE', 'https://youtu.be/P4dhSf8pEeE', '┗|∵|┓ラズベリー＊モンスター／HoneyWorks feat.初音ミク', 'HoneyWorks OFFICIAL', 'Original', '2013-06-06', 0),
(141496, 28549, 'niconico', 'sm21051219', 'http://www.nicovideo.jp/watch/sm21051219', '┗|∵|┓ラズベリー＊モンスター／HoneyWorks feat.初音ミク', 'ゴム（HoneyWorks）', 'Original', '2013-06-06', 0),
(233883, 28549, 'youtube', 'YKxEHqQNrfo', 'https://youtu.be/YKxEHqQNrfo', 'Hatsune Miku - Raspberry＊Monster (ラズベリー＊モンスター)', 'AmeSubs', 'Other', '2013-06-08', 0),
(872542, 28549, 'youtube', 'TXBXZSRI9U0', 'https://youtu.be/TXBXZSRI9U0', 'ラズベリー＊モンスター (feat. 初音ミク)', 'HoneyWorks - Topic', 'Original', '2023-11-17', 0),
(1522790, 28549, 'youtube', 'Cgo9Yh6waPA', 'https://youtu.be/Cgo9Yh6waPA', 'Raspberry*Monster', 'HoneyWorks - Topic', 'Original', '2021-11-02', 0),
(144067, 63276, 'youtube', 'TkroHwQYpFE', 'https://youtu.be/TkroHwQYpFE', '【初音ミク】 ヒビカセ 【オリジナル】', 'Reol Official', 'Original', '2014-09-23', 0),
(144068, 63276, 'niconico', 'sm24536934', 'http://www.nicovideo.jp/watch/sm24536934', '【初音ミク】ヒビカセ【オリジナル】', 'ギガ', 'Original', '2014-09-23', 0),
(510248, 63276, 'bilibili', '1555577', 'https://www.bilibili.com/video/av1555577', '【初音ミク】让其响彻【ギガ】', '等待呢歌', 'Reprint', '2014-09-23', 0),
(1001778, 63276, 'youtube', 'f_2PqUwdijI', 'https://youtu.be/f_2PqUwdijI', 'ヒビカセ', 'Giga - Topic', 'Original', '2024-08-17', 0),
(140290, 35603, 'youtube', 'WiUjG9fF3zw', 'https://youtu.be/WiUjG9fF3zw', '[Hatsune Miku Anime PV] Viva Happy "ビバハピ" feat. 初音ミク', 'Mitchie M', 'Original', '2013-07-26', 0),
(140291, 35603, 'niconico', 'sm21443197', 'http://www.nicovideo.jp/watch/sm21443197', '初音ミクが声優のようにしゃべってラップして歌った！『ビバハピ』PV付', 'Mitchie M', 'Original', '2013-07-26', 0),
(165363, 35603, 'bilibili', '2556318', 'https://www.bilibili.com/video/av2556318', '【初音ミク】快乐万岁  (Viva Happy)【Mitchie M 正式音乐视频】', 'MitchieM', 'Original', '2015-07-11', 0),
(454292, 35603, 'youtube', 'GqLE4PjD9ek', 'https://youtu.be/GqLE4PjD9ek', 'ビバハピ feat. 初音ミク', 'Mitchie M - Topic', 'Original', '2020-07-21', 1),
(546794, 35603, 'youtube', 'YkHu49oq2po', 'https://youtu.be/YkHu49oq2po', 'Viva Happy', 'Mitchie M - Topic', 'Original', '2021-11-17', 1),
(854106, 35603, 'youtube', 'oyzcqZOhZdk', 'https://youtu.be/oyzcqZOhZdk', 'Viva Happy', 'Mitchie M - Topic', 'Original', '2021-12-16', 0),
(554295, 269364, 'youtube', 'SRxjRI61Cjk', 'https://youtu.be/SRxjRI61Cjk', 'ロキ', 'mikitoP - Topic', 'Original', '2021-12-14', 0),
(1537059, 1013337, 'youtube', 'aG47qjBqkBw', 'https://youtu.be/aG47qjBqkBw', '南部牛追歌 - Kodo feat. Hatsune Miku (Hatsune Miku X Kodo 2018 Live)', 'Thibaut T.', 'Other', '2020-01-24', 0),
(111050, 18479, 'niconico', 'sm19466301', 'http://www.nicovideo.jp/watch/sm19466301', '【初音ミク】「独りんぼエンヴィー」【オリジナル】', 'koyori(電ポルP)', 'Original', '2012-11-29', 0),
(193670, 18479, 'youtube', 'sUtgW36x448', 'https://youtu.be/sUtgW36x448', '【Karaoke】 Hitorinbo Envy ★on vocal★ koyori', 'karasutaa', 'Other', '2012-12-07', 0),
(201843, 18479, 'youtube', 'PXZmn1nf-7Q', 'https://youtu.be/PXZmn1nf-7Q', '【初音ミク】「独りんぼエンヴィー」【オリジナル】', 'koyokoyokoyori17', 'Original', '2012-11-29', 0),
(976816, 18479, 'youtube', 'p5AprZsHRGw', 'https://youtu.be/p5AprZsHRGw', '独りんぼエンヴィー', 'koyori(Denporu-P) - Topic', 'Original', '2024-06-30', 0),
(137864, 2982, 'youtube', 'AKffZySqQts', 'https://youtu.be/AKffZySqQts', 'ハチ MV「結ンデ開イテ羅刹ト骸」HACHI / Musunde Hiraite Rasetsu to Mukuro', 'Kenshi Yonezu  米津玄師', 'Original', '2013-10-06', 0),
(137865, 2982, 'niconico', 'sm7550182', 'http://www.nicovideo.jp/watch/sm7550182', '【オリジナル曲PV】結ンデ開イテ羅刹ト骸【初音ミク】', 'ハチ', 'Original', '2009-07-05', 0),
(257050, 2982, 'youtube', 'hEeb9rOKn3Y', 'https://youtu.be/hEeb9rOKn3Y', 'Hatsune Miku - "結ンデ開イテ羅刹ト骸(Hold, Release; Rakshasa and Carcasses)" Eng subbed', 'KataGatar', 'Other', '2009-07-09', 0),
(753837, 2982, 'youtube', 'f1qco6S0bYM', 'https://youtu.be/f1qco6S0bYM', '【オリジナル曲PV】結ンデ開イテ羅刹ト骸【初音ミク】', 'videoman190', 'Reprint', '2009-07-08', 0),
(964965, 2982, 'youtube', 'qdwB31431wE', 'https://youtu.be/qdwB31431wE', 'Hatsune Miku - 結ンデ開イテ羅刹ト骸 + mp3', 'Bgh73', 'Reprint', '2010-12-10', 0),
(282497, 1435, 'niconico', 'sm6119955', 'http://www.nicovideo.jp/watch/sm6119955', '巡音ルカ「ルカルカ★ナイトフィーバー」【オリジナル曲】', 'samfree', 'Original', '2009-02-12', 0),
(355180, 1435, 'youtube', 'v1iomlLD3jc', 'https://youtu.be/v1iomlLD3jc', '巡音ルカ「ルカルカ★ナイトフィーバー」【オリジナル曲】', 'LATprojectV3', 'Reprint', '2013-09-22', 0),
(355182, 1435, 'youtube', 'ScSW9C3DF18', 'https://youtu.be/ScSW9C3DF18', '[1080P Full風] Luka Luka★Night Fever ルカルカ★ナイトフィーバー 巡音ルカ Project DIVA English lyrics romaji subtitles', 'googoo888', 'Other', '2012-09-15', 0),
(452298, 1435, 'youtube', '5BJYOy6gp_8', 'https://youtu.be/5BJYOy6gp_8', '巡音ルカ ルカルカ★ナイトフィーバー', 'hatunemikulove', 'Reprint', '2009-09-06', 0),
(1420732, 1435, 'youtube', 'dvsPRlm4I_A', 'https://youtu.be/dvsPRlm4I_A', '巡音ルカ「ルカルカ★ナイトフィーバー」【オリジナル曲】', 'Mellow Mel', 'Reprint', '2009-04-16', 0),
(114573, 9210, 'niconico', 'sm15652907', 'http://www.nicovideo.jp/watch/sm15652907', '【鏡音リンレン】8HIT【オリジナル/ワンオポ】', 'ワンオポ', 'Original', '2011-09-19', 0),
(257275, 9210, 'youtube', 'UDskSD_F9KA', 'https://youtu.be/UDskSD_F9KA', '【kagamine Rin Len】8HIT 【original MV/ワンオポ】', 'WONDERFUL★OPPORTUNITY!', 'Original', '2017-12-19', 0),
(974437, 9210, 'youtube', 'xQq5kLrD1jM', 'https://youtu.be/xQq5kLrD1jM', '8HIT (feat. Kagamine Rin & Kagamine Len)', 'WONDERFUL★OPPORTUNITY! - Topic', 'Original', '2020-04-03', 0),
(974438, 9210, 'youtube', 'eBkDzvMawZ8', 'https://youtu.be/eBkDzvMawZ8', '8HIT (feat. Kagamine Rin & Kagamine Len)', 'WONDERFUL★OPPORTUNITY! - Topic', 'Original', '2020-04-03', 0),
(1334585, 9210, 'youtube', 'gvWmqwhtERY', 'https://youtu.be/gvWmqwhtERY', '8HIT', 'WONDERFUL★OPPORTUNITY! - Topic', 'Original', '2018-07-23', 0),
(104307, 10951, 'youtube', 'qLtorJEs9Hc', 'https://youtu.be/qLtorJEs9Hc', '初音ミクオリジナル曲 「ハジメテノオト（Fullバージョン）」', 'Dreameow', 'Reprint', '2014-05-30', 0),
(109062, 10951, 'niconico', 'sm1274898', 'http://www.nicovideo.jp/watch/sm1274898', '初音ミクオリジナル曲 「ハジメテノオト（Fullバージョン）」', 'mok', 'Original', '2007-10-13', 0),
(209011, 10951, 'youtube', 'gWegxty6Pvw', 'https://youtu.be/gWegxty6Pvw', '初音ミク 「ハジメテノオト｣ Fullver.', 'sumika0614', 'Reprint', '2009-01-02', 0),
(453390, 10951, 'youtube', 'Cl1OuhQN9zM', 'https://youtu.be/Cl1OuhQN9zM', '初音ミク ハジメテノオト', 'hatunemikulove', 'Reprint', '2008-12-01', 0),
(509287, 10951, 'youtube', 'lyMrKFS_qls', 'https://youtu.be/lyMrKFS_qls', 'ハジメテノオト (feat. Hatsune Miku)', 'malo - Topic', 'Original', '2020-04-04', 0),
(433592, 121110, 'youtube', '8dLkrcmAA4g', 'https://youtu.be/8dLkrcmAA4g', 'Hatsune Miku: Project DIVA X OST - Satisfaction', 'Joule-EX', 'Other', '2016-09-05', 0),
(433593, 121110, 'youtube', '1rJTSaC4LsQ', 'https://youtu.be/1rJTSaC4LsQ', '【初音ミク】Satisfaction【Project DIVA X HD】', 'KamJPCH', 'Other', '2016-08-23', 0),
(433594, 121110, 'youtube', 'UxGSZiEIwWo', 'https://youtu.be/UxGSZiEIwWo', '【初音ミク】  Satisfaction 【Project DIVA X】', 'KamJPCH', 'Other', '2016-03-23', 0),
(975798, 121110, 'youtube', '4h6n6Q4BLVs', 'https://youtu.be/4h6n6Q4BLVs', 'Satisfaction feat.初音ミク', 'kz(livetune) - Topic', 'Original', '2024-06-27', 0),
(106710, 1322, 'niconico', 'sm1715919', 'http://www.nicovideo.jp/watch/sm1715919', '初音ミク　が　オリジナル曲を歌ってくれたよ「メルト」', 'ryo', 'Original', '2007-12-07', 0),
(191000, 1322, 'youtube', 'BDDYKsNRW3k', 'https://youtu.be/BDDYKsNRW3k', 'Hatsune Miku sings us the original「Melt」   Niconico Video GINZA', 'Suavis Station', 'Reprint', '2014-11-24', 0),
(454543, 1322, 'youtube', 'sV1fYSyQre4', 'https://youtu.be/sV1fYSyQre4', '初音ミク メルト', 'hatunemikulove', 'Reprint', '2008-10-29', 0),
(1601022, 1322, 'youtube', 'o1jAMSQyVPc', 'https://youtu.be/o1jAMSQyVPc', '初音ミク「メルト」', 'singtur', 'Reprint', '2007-12-12', 0),
(737543, 480845, 'youtube', 'DmACzPgHYjQ', 'https://youtu.be/DmACzPgHYjQ', 'NEPPUU〜熱風〜 / みきとP feat.初音ミク', 'Hatsune Miku', 'Original', '2023-03-07', 0),
(737544, 480845, 'niconico', 'so41876213', 'http://www.nicovideo.jp/watch/so41876213', 'NEPPUU〜熱風〜 / みきとP feat.初音ミク', '', 'Original', '2023-03-07', 0),
(737545, 480845, 'bilibili', '438039554', 'https://www.bilibili.com/video/av438039554', 'NEPPU〜熱風〜 / みきとP feat.初音未来', '初音未来_Crypton', 'Original', '2023-03-07', 0),
(991879, 480845, 'youtube', 'YxTSW_u4774', 'https://youtu.be/YxTSW_u4774', 'NEPPUU～熱風～ (feat. Hatsune Miku)', 'Mikito-P - Topic', 'Original', '2023-06-05', 0),
(106687, 1383, 'niconico', 'sm9711503', 'http://www.nicovideo.jp/watch/sm9711503', '【初音ミク】Sweet Devil【オリジナル】', '八王子P', 'Original', '2010-02-14', 0),
(232071, 1383, 'youtube', 'Gu0luN8SrIs', 'https://youtu.be/Gu0luN8SrIs', '[60fps Full風] Sweet Devil - Hatsune Miku 初音ミク Project DIVA Arcade English lyrics Romaji subtitles', 'googoo888', 'Other', '2014-11-02', 0),
(232072, 1383, 'youtube', 'e3qMJNrCUz0', 'https://youtu.be/e3qMJNrCUz0', '【初音ミク】Sweet Devil【オリジナル】【中文字幕】', 'azusanipa0204', 'Other', '2010-02-16', 0),
(290831, 1383, 'youtube', '1PuQ-J0cwMk', 'https://youtu.be/1PuQ-J0cwMk', '【Hatsune Miku】 Sweet Devil 【初音ミク】', 'TheMusicARiA', 'Reprint', '2010-06-26', 0),
(730334, 1383, 'youtube', '97CWvcA7iPo', 'https://youtu.be/97CWvcA7iPo', 'Sweet Devil feat. 初音ミク', 'Hachiouji P - Topic', 'Original', '2022-10-05', 0),
(237422, 164074, 'niconico', 'sm31685272', 'http://www.nicovideo.jp/watch/sm31685272', '【初音ミク】ヒバナ【オリジナル曲】', 'DECO*27', 'Original', '2017-08-04', 0),
(237432, 164074, 'youtube', 'hxSg2Ioz3LM', 'https://youtu.be/hxSg2Ioz3LM', 'DECO*27 - HIBANA feat. Hatsune Miku / ヒバナ feat. 初音ミク', 'DECO*27', 'Original', '2017-08-04', 0),
(237577, 164074, 'bilibili', '12965661', 'https://www.bilibili.com/video/av12965661', '【正式】【初音miku】　火花　【DECO*27】', 'DECO27_Official', 'Original', '2017-08-05', 0),
(238150, 164074, 'youtube', 'EIq-DOrYWx4', 'https://youtu.be/EIq-DOrYWx4', '【Hatsune Miku】HIBANA - eng sub【DECO*27】', 'Forgetfulsubs', 'Other', '2017-08-06', 0),
(211341, 129109, 'niconico', 'sm30469574', 'http://www.nicovideo.jp/watch/sm30469574', '太陽系デスコ / 初音ミク', 'ナユタン星人', 'Original', '2017-01-20', 0),
(389343, 129109, 'youtube', 'Ja9qmYjXk6U', 'https://youtu.be/Ja9qmYjXk6U', 'ナユタン星人 - 太陽系デスコ (ft.初音ミク) OFFICIAL MUSIC VIDEO', 'ナユタン星人Official / NayutalieN', 'Original', '2020-02-08', 0),
(504958, 129109, 'youtube', 'oTQUont8VhQ', 'https://youtu.be/oTQUont8VhQ', '太陽系デスコ', 'NayutalieN - Topic', 'Original', '2021-07-09', 0),
(1171477, 129109, 'bilibili', '114273611159625', 'https://www.bilibili.com/video/av114273611159625', 'ナユタン星人 - 太陽系デスコ/太阳系Disco (ft.初音未来) OFFICIAL MUSIC VIDEO', 'ナユタン星人_官方', 'Original', '2025-04-04', 0),
(1415258, 129109, 'youtube', 'EoyU6FvgbJ4', 'https://youtu.be/EoyU6FvgbJ4', '太陽系デスコ - ナユタン星人 feat 初音ミク / Solar System Disco - Nayutalien feat.Miku Hatsune', '', 'Original', NULL, 1),
(103204, 99595, 'niconico', 'sm27017220', 'http://www.nicovideo.jp/watch/sm27017220', '【初音ミク】祭りだヘイカモン【オリジナルPV】', 'ピノキオピー', 'Original', '2015-08-26', 0),
(103219, 99595, 'youtube', 'FDd3m_Tr0m0', 'https://youtu.be/FDd3m_Tr0m0', 'PinocchioP - It’s Matsuri, Hey Come On! feat.Hatsune Miku / ピノキオピー - 祭りだヘイカモン', 'ピノキオピー PINOCCHIOP OFFICIAL CHANNEL', 'Original', '2015-08-26', 0);
INSERT OR IGNORE INTO videos (vocadb_pv_id, song_id, platform, platform_video_id, url, title, author, pv_type, publish_date, disabled) VALUES
(333344, 99595, 'youtube', 'qUCDUpo8RXw', 'https://youtu.be/qUCDUpo8RXw', '【Hatsune Miku】It''s Matsuri, Hey Come On! - Eng Sub 【Pinocchio-P】', 'Forgetfulsubs', 'Other', '2015-10-03', 0),
(527763, 99595, 'youtube', 'lo1mq33sU9s', 'https://youtu.be/lo1mq33sU9s', '祭りだヘイカモン (MV edit)', 'PinocchioP - Topic', 'Original', '2021-03-02', 0),
(44165, 47401, 'youtube', 'WdHRGH1Qv70', 'https://youtu.be/WdHRGH1Qv70', '【巡音ルカ】 " どりーみんチュチュ / Dreamin Chuchu " by emon 【MEGURINE LUKA】', 'Hatsune Miku', 'Original', NULL, 0),
(284528, 47401, 'youtube', 'tPp8s_5DjgM', 'https://youtu.be/tPp8s_5DjgM', '【巡音ルカ】Megurine Luka - Dreamin'' Chu Chu 【Eng Subs】', 'MisaoJins', 'Other', '2014-11-30', 0),
(458542, 47401, 'niconico', 'sm26557225', 'http://www.nicovideo.jp/watch/sm26557225', '【ニコカラ】どりーみんチュチュ   Dreamin Chuchu  by emon【on vocal】', '玲音@れいん', 'Other', '2015-06-24', 0),
(698319, 47401, 'bilibili', '53334200', 'https://www.bilibili.com/video/av53334200', '【巡音流歌】どりーみんチュチュ / Dreamin Chuchu by emon', '初音未来_Crypton', 'Original', '2019-05-23', 0),
(241476, 164109, 'youtube', 'y3yyYYLyVzw', 'https://youtu.be/y3yyYYLyVzw', '【イケボでラップ､和楽器あり】初音ミク KAITO『大江戸ジュリアナイト』MV', 'Mitchie M', 'Original', '2017-09-01', 0),
(241477, 164109, 'niconico', 'sm31812792', 'http://www.nicovideo.jp/watch/sm31812792', '【イケボラップ､和楽器あり】初音ミク KAITO『大江戸ジュリアナイト』MV', 'Mitchie M', 'Original', '2017-09-01', 0),
(241511, 164109, 'bilibili', '14065638', 'https://www.bilibili.com/video/av14065638', '【初音未来,KAITO】大江户Julia-Night【Mitchie M】', 'MitchieM', 'Original', '2017-09-01', 0),
(371631, 164109, 'youtube', 'g7kaPQirlKA', 'https://youtu.be/g7kaPQirlKA', 'Ooedo Junia Night (feat. Hatsune Miku) (with KAITO)', 'Mitchie M - Topic', 'Original', '2019-11-05', 0),
(453932, 121116, 'youtube', 'lnPnSVcrJfg', 'https://youtu.be/lnPnSVcrJfg', '【MEIKO＆鏡音リン・レン】Amazing Dolce【オリジナル曲】', 'ひとしずく×やま△ （Hitoshizuku_Yamasankakkei）', 'Original', '2021-01-22', 0),
(453933, 121116, 'niconico', 'sm38158162', 'http://www.nicovideo.jp/watch/sm38158162', '【MEIKO＆鏡音リン・レン】Amazing Dolce【オリジナル曲】', 'ひとしずくP', 'Original', '2021-01-22', 0),
(1125968, 121116, 'youtube', '3hCbkkfzF88', 'https://youtu.be/3hCbkkfzF88', 'Amazing Dolce (feat. 鏡音リン & 鏡音レン & MEIKO)', 'Hitoshizuku and Yama - Topic', 'Original', '2020-04-04', 0),
(98102, 1797, 'niconico', 'sm11209477', 'http://www.nicovideo.jp/watch/sm11209477', '【初音ミクDark】　glow　【オリジナル】', 'keeno', 'Original', '2010-06-28', 0),
(542545, 1797, 'youtube', 'YJAP8LU4keg', 'https://youtu.be/YJAP8LU4keg', '[Vocaloid] Glow - Miku Append Dark [Vietsub]', 'xichlotour', 'Other', '2012-09-25', 0),
(1179355, 1797, 'youtube', '6BHNFYk6w-M', 'https://youtu.be/6BHNFYk6w-M', '【初音ミクDark】　glow　【オリジナル】', 'Siriuslex', 'Reprint', '2012-04-17', 0),
(1592550, 1797, 'youtube', 'IzOVYbg1zJM', 'https://youtu.be/IzOVYbg1zJM', '【初音ミク】glow - English & Romaji', 'Alexandra Ionescu', 'Other', '2010-10-06', 0),
(298770, 207476, 'niconico', 'sm33997610', 'http://www.nicovideo.jp/watch/sm33997610', '僕が夢を捨てて大人になるまで　/  feat. 初音ミク', '傘村トータ', 'Original', '2018-10-10', 0),
(303345, 207476, 'youtube', 'sjGK_jWADRE', 'https://youtu.be/sjGK_jWADRE', '僕が夢を捨てて大人になるまで　/  feat. 初音ミク', '傘村トータ', 'Original', '2018-10-10', 0),
(319848, 207476, 'bilibili', '33551674', 'https://www.bilibili.com/video/av33551674', '【 初音ミク 】僕が夢を捨てて大人になるまで【 傘村トータ 】', '傘村トータ', 'Original', '2018-10-10', 0),
(554303, 207476, 'youtube', 'Skc1_eVgLSM', 'https://youtu.be/Skc1_eVgLSM', '僕が夢を捨てて大人になるまで', 'Tota Kasamura - Topic', 'Original', '2020-03-22', 0),
(554304, 207476, 'youtube', 'A0Cm9zkPwmo', 'https://youtu.be/A0Cm9zkPwmo', '僕が夢を捨てて大人になるまで', 'Tota Kasamura - Topic', 'Original', '2020-05-17', 0),
(554305, 207476, 'youtube', 'Imt3wcvyyQk', 'https://youtu.be/Imt3wcvyyQk', '僕が夢を捨てて大人になるまで', 'Tota Kasamura - Topic', 'Original', '2021-12-14', 0),
(286178, 192291, 'niconico', 'sm33510542', 'http://www.nicovideo.jp/watch/sm33510542', 'Giga - 劣等上等 ft.鏡音リン・レン【MV】', 'ギガ', 'Original', '2018-07-13', 0),
(286179, 192291, 'youtube', 'oEkGC2HV7rc', 'https://youtu.be/oEkGC2HV7rc', 'Giga - ''劣等上等''(BRING IT ON) ft.鏡音リン・レン【MV】', 'Giga', 'Original', '2018-07-13', 0),
(575187, 192291, 'youtube', 'IdekFd3D6q8', 'https://youtu.be/IdekFd3D6q8', '劣等上等 feat. 鏡音リン・レン', 'Giga - Topic', 'Original', '2020-10-22', 0),
(1200581, 192291, 'bilibili', '54139747', 'https://www.bilibili.com/video/av54139747', '【镜音铃・连】劣等上等 / BRING IT ON', '初音未来_Crypton', 'Original', '2019-06-01', 0),
(285441, 186877, 'niconico', 'sm33480697', 'http://www.nicovideo.jp/watch/sm33480697', '『グリーンライツ・セレナーデ』 / 初音ミク - Omoi', 'Omoi', 'Original', '2018-07-06', 0),
(285442, 186877, 'youtube', 'XSLhsjepelI', 'https://youtu.be/XSLhsjepelI', '【初音ミク】グリーンライツ・セレナーデ / Greenlights Serenade【オリジナルMV】', 'Hatsune Miku', 'Original', '2018-07-06', 0),
(325323, 186877, 'youtube', 'JH9qYKOEdWU', 'https://youtu.be/JH9qYKOEdWU', '[Omoi ft. Hatsune Miku] Greenlights Serenade (English/Romaji/Malay Subbed)', 'Ikhwan-san EQ-01', 'Other', '2018-07-31', 0),
(562419, 186877, 'youtube', 'maCGMEuOhXI', 'https://youtu.be/maCGMEuOhXI', 'グリーンライツ・セレナーデ (MV ver.)', 'Omoi - Topic', 'Original', '2018-11-17', 0),
(1232184, 186877, 'youtube', 'Ium_7HDVT_Y', 'https://youtu.be/Ium_7HDVT_Y', 'グリーンライツ・セレナーデ', 'Omoi - Topic', 'Original', '2020-03-24', 0),
(645914, 423456, 'youtube', 'mbYaJ4NLiFI', 'https://youtu.be/mbYaJ4NLiFI', 'Blessing (feat. Hatsune Miku & Kagamine Rin & Kagamine Len & Megurine Luka & KAITO & MEIKO)', 'Release - Topic', 'Original', '2022-07-19', 0),
(92904, 89726, 'youtube', 'RKtoreimcQ8', 'https://youtu.be/RKtoreimcQ8', '【初音ミク】 Hand in Hand (Magical Mirai ver.) 【マジカルミライ 2015】', 'Hatsune Miku', 'Original', '2015-07-08', 0),
(523991, 89726, 'youtube', 'a9kqq9P8fA0', 'https://youtu.be/a9kqq9P8fA0', 'Hand in Hand', 'kz(livetune) - Topic', 'Original', '2018-07-09', 0),
(698295, 89726, 'bilibili', '93656313', 'https://www.bilibili.com/video/av93656313', '【初音未来】 Hand in Hand (Magical Mirai ver.)【MAGICAL MIRAI 2015】', '初音未来_Crypton', 'Original', '2020-03-04', 0),
(731251, 89726, 'niconico', 'so26654381', 'http://www.nicovideo.jp/watch/so26654381', '【初音ミク】 Hand in Hand (Magical Mirai ver.) 【マジカルミライ 2015】', '', 'Original', '2015-07-08', 0);;

-- 演出 VocaDB does not list. Ids from 3,000,000,000 up are reserved for these
-- (shared/repertoire.ts: LOCAL_PERFORMANCE_ID_BASE), so they never collide with a releaseEvent id.
--
-- 3000000001  MIKU WITH YOU 2026 in Chengdu, 2026-12-26 19:00 at 成都金融城演艺中心.
--             The Shanghai run (13120) ended 2026-11-01 and the Chengdu date plus ticketing were
--             announced at that show; VocaDB still lists only the Shanghai event for series 173.
--             One show only, so it needs no day/night curation.
-- Sources: https://zh.moegirl.org.cn/初音未来·未来有你2026演唱会 (schedule, venue, 19:00 start)
--          https://hainan.ifeng.com/c/8xpNM43cRrr (ticketing announcement, 2026-11-06)
--
-- 0001 deletes and rewrites every catalog row, so this file has to run after it; INSERT OR IGNORE
-- makes it a no-op once the row is already there.
INSERT OR IGNORE INTO performances (id, series_id, name, name_ja, venue_name, country_code, start_date, end_date, showtime_local, timezone, time_precision, time_evidence, role, series_number, series_suffix, song_list_id, vocadb_status, source_url, retrieved_at) VALUES
(3000000001, 173, 'MIKU WITH YOU 2026 in Chengdu', '初音未来·未来有你2026演唱会 成都站', '成都金融城演艺中心', 'CN', '2026-12-26', NULL, '19:00', 'Asia/Shanghai', 'day', '萌娘百科与开票公告都写 2026-12-26 19:00 开演', 'show', 2026, 'in Chengdu', NULL, NULL, 'https://zh.moegirl.org.cn/初音未来·未来有你2026演唱会', '2026-11-06T08:52:00.000Z');
INSERT OR IGNORE INTO performance_links (performance_id, url, description) VALUES
(3000000001, 'https://hainan.ifeng.com/c/8xpNM43cRrr', 'Ticketing announcement'),
(3000000001, 'https://zh.moegirl.org.cn/初音未来·未来有你2026演唱会', 'Moegirlpedia');

-- VocaDB event 9401 (デコミク LIVE starring 初音ミク『Hello』) belongs to no release-event series
-- (seriesId is null), so `pnpm collect` — which walks SERIES_IDS — never reaches it. The event and
-- its (empty) song list 24530 are added here, together with a local series that groups the
-- デコミク LIVE line. The wiki table at data/wiki-raw/decomiku2026.json supplies the 27 songs.
--
-- 9401 is a real VocaDB id, so `source_url` stays https://vocadb.net/E/9401. The series id is a
-- local one (900,000,000) because VocaDB has no series for this event; it never collides with a
-- VocaDB series id.
--
-- VocaDB: https://vocadb.net/E/9401 (name, date, venue, status, web links)
--         https://vocadb.net/L/24530 (song list attached to the event: only the first 10 lines,
--         up to チェリーポップ, with `Daytime` on #5 and `Nighttime` on #6 — enough to corroborate
--         the day/night split, but not the full programme)
-- Wiki:   https://w.atwiki.jp/hmiku/pages/72956.html (setlist, 2026-02-14 昼 + 夜, 27 songs each)
-- 0001 rewrites every catalog row, so this file has to run after it; INSERT OR IGNORE keeps the
-- rows once they are there, and a future VocaDB collection of 9401 will not duplicate them.
INSERT OR IGNORE INTO series (id, name, name_ja, description, source_url, retrieved_at) VALUES
(900000000, 'デコミク LIVE starring 初音ミク', 'デコミク LIVE starring 初音ミク', 'DECO*27 与 OTOIRO 主办、初音ミク出演的 3D 演唱会系列。首场『Hello』于 2026-02-14 在国立代々木競技場第一体育館举行，昼・夜两场。', 'https://otoiro.co.jp/live/decomikulive2026', '2026-11-06T11:20:00.000Z');
INSERT OR IGNORE INTO performances (id, series_id, name, name_ja, venue_name, country_code, start_date, end_date, showtime_local, timezone, time_precision, time_evidence, role, series_number, series_suffix, song_list_id, vocadb_status, source_url, retrieved_at) VALUES
(9401, 900000000, 'デコミク LIVE starring 初音ミク『Hello』', 'デコミク LIVE starring 初音ミク『Hello』', '国立代々木競技場第一体育館', 'JP', '2026-02-14', NULL, NULL, NULL, 'day', NULL, 'show', 2026, NULL, 24530, 'Finished', 'https://vocadb.net/E/9401', '2026-11-06T11:20:00.000Z');
INSERT OR IGNORE INTO performance_links (performance_id, url, description) VALUES
(9401, 'https://otoiro.co.jp/live/decomikulive2026', 'Website'),
(9401, 'https://x.com/DecoMiku_Live', 'X (Twitter)');
INSERT OR IGNORE INTO song_lists (id, name, featured_category, source_url, retrieved_at, announced_at) VALUES
(24530, 'デコミク LIVE starring 初音ミク 『Hello』', 'Concerts', 'https://vocadb.net/L/24530', '2026-11-06T11:20:00.000Z', NULL);
INSERT OR IGNORE INTO edition_premieres (series_id, series_number, premiere_performance_id, premiere_date, premiere_showtime_local, rule) VALUES
(900000000, 2026, 9401, '2026-02-14', NULL, 'Manual: VocaDB event 9401 belongs to no recorded series and has a single date, so it is its own premiere.');

-- Standalone concerts that VocaDB's recorded series do not list. They are added by hand so the
-- catalog covers the whole Miku live history, not only the seven VocaDB series.
--
-- 0001 deletes and rewrites every catalog row, so this file has to run after it; INSERT OR IGNORE
-- keeps the rows once they are there. Ids from 3,000,000,000 up are reserved for 演出 VocaDB does
-- not list (shared/repertoire.ts: LOCAL_PERFORMANCE_ID_BASE), and local series ids start at
-- 900,000,000. Every row here comes from a setlist table or an official report, not from VocaDB.
--
-- Sources:
--   ミクFES '09（夏）          https://w.atwiki.jp/hmiku/pages/67185.html
--                            https://blog.piapro.net/2009/09/fes09.html
--   MIKU FES '24（春）        https://w.atwiki.jp/hmiku/pages/67186.html
--                            https://mikufes24spring.jp/
--   夏の終わりの39祭り         https://w.atwiki.jp/vocalive/pages/167.html
--                            https://dengekionline.com/elem/000/000/528/528109/index-2.html
--   夏祭初音鑑（大阪公演）     https://sanka-gets.hatenablog.com/entry/ar308119
--                            http://kc-i.jp/hatsuap/
--                            https://blog.piapro.net/2013/06/livehatsune-appeanrace.html
--   夏祭初音鑑（東京公演）     http://vocaloid.blog120.fc2.com/blog-entry-16607.html
--                            https://prtimes.jp/main/html/rd/p/000000106.000007006.html
--                            https://dengekionline.com/elem/000/000/671/671042/
--                            https://ascii.jp/elem/000/000/818/818660/
--   初音ミク GALAXY LIVE 2020  https://w.atwiki.jp/hmiku/pages/67209.html
--                            https://galaxy-live.net/
--   初音ミク GALAXY LIVE 2021  https://w.atwiki.jp/hmiku/pages/67211.html
--                            https://galaxy-live.net/
--   LAWSON 50th                https://w.atwiki.jp/hmiku/pages/68447.html
--                            https://l-tike.com/lawson50thmiku/
--   ポケモン feat. 初音ミク      https://www.project-voltage.jp/live2026/afterreport.html
--                            https://www.project-voltage.jp/live2026/
--   初音ミク×TOUCH！WOWOW2014   https://blog.piapro.net/2014/11/z1411081-1.html
--                            https://prtimes.jp/main/html/rd/p/000002279.000001355.html
INSERT OR IGNORE INTO series (id, name, name_ja, description, source_url, retrieved_at) VALUES
(900000001, 'ミクFES', 'ミクFES', '初音ミク的周年纪念演唱会系列：2009 年 8 月 31 日的首场单独公演，以及 2024 年 3 月 31 日的 16 周年公演。', 'https://w.atwiki.jp/hmiku/pages/67185.html', '2026-11-06T12:15:00.000Z'),
(900000002, '夏の終わりの39祭り', '夏の終わりの39祭り', '2012 年 8 月 29 日在横滨红砖仓库举行的初音ミク 5 周年水幕舞台活动，与 PlayStation Vita《初音ミク -Project DIVA- f》联动。', 'https://w.atwiki.jp/vocalive/pages/167.html', '2026-11-06T12:15:00.000Z'),
(900000003, '夏祭初音鑑', '夏祭初音鑑', '2013 年 8 月由 ANGEL Project 主办的 HATSUNE Appearance 迷你演唱会：大阪先行公演 8/3–8/7 在グランフロント大阪 ナレッジシアター（5 天 27 场），东京正式公演 8/21–8/29 在ベルサール秋葉原 B1F（9 天 38 场），两地合计 14 天 65 场。', 'http://kc-i.jp/hatsuap/', '2026-11-06T12:15:00.000Z'),
(900000004, '初音ミク GALAXY LIVE', '初音ミク GALAXY LIVE', '初音ミク的在线 3D 演唱会系列，2020 与 2021 年各办一次，以故事段落和专用 3D 模型为特色。', 'https://w.atwiki.jp/hmiku/pages/67209.html', '2026-11-06T12:15:00.000Z'),
(900000005, '初音ミク LAWSON 50th Anniversary Special LIVE', '初音ミク LAWSON 50th Anniversary Special LIVE', 'ローソン创业 50 周年纪念演唱会，2026 年 1 月 17–18 日在横浜アリーナ举行。', 'https://w.atwiki.jp/hmiku/pages/68447.html', '2026-11-06T12:15:00.000Z'),
(900000006, 'ポケモン feat. 初音ミク VOLTAGE Live！', 'ポケモン feat. 初音ミク VOLTAGE Live！', '宝可梦与初音ミク联动企划的首场线下演唱会，2026 年 3 月 20–22 日在 LaLa arena TOKYO-BAY 举行。', 'https://www.project-voltage.jp/live2026/', '2026-11-06T12:15:00.000Z');
INSERT OR IGNORE INTO performances (id, series_id, name, name_ja, venue_name, country_code, start_date, end_date, showtime_local, timezone, time_precision, time_evidence, role, series_number, series_suffix, song_list_id, vocadb_status, source_url, retrieved_at) VALUES
(3000000002, 900000001, 'ミクFES ''09（夏）', 'ミクFES ''09（夏）', '新木場STUDIO COAST', 'JP', '2009-08-31', NULL, NULL, NULL, 'day', NULL, 'show', 2009, 'in 東京', NULL, NULL, 'https://w.atwiki.jp/hmiku/pages/67185.html', '2026-11-06T12:15:00.000Z'),
(3000000003, 900000001, 'MIKU FES ''24（春）', 'MIKU FES ''24（春）', '日本武道館', 'JP', '2024-03-31', NULL, NULL, NULL, 'day', NULL, 'show', 2024, 'in 東京', NULL, NULL, 'https://w.atwiki.jp/hmiku/pages/67186.html', '2026-11-06T12:15:00.000Z'),
(3000000004, 900000002, '夏の終わりの39祭り', '夏の終わりの39祭り', '横浜赤レンガ倉庫 イベント広場', 'JP', '2012-08-29', NULL, '19:00', 'Asia/Tokyo', 'day', '初音ミク Wiki 与 PlayStation 官方活动页都写 2012-08-29 19:00 开演', 'show', 2012, 'in 横浜', NULL, NULL, 'https://w.atwiki.jp/vocalive/pages/167.html', '2026-11-06T12:15:00.000Z'),
(3000000005, 900000003, '「夏祭初音鑑」大阪公演', '「夏祭初音鑑」大阪公演', 'グランフロント大阪 北館4F ナレッジシアター', 'JP', '2013-08-03', '2013-08-07', NULL, NULL, 'day', NULL, 'show', 2013, 'in 大阪', NULL, NULL, 'https://blog.piapro.net/2013/06/livehatsune-appeanrace.html', '2026-11-06T12:15:00.000Z'),
(3000000010, 900000003, '「夏祭初音鑑」東京公演', '「夏祭初音鑑」東京公演', 'ベルサール秋葉原 B1F', 'JP', '2013-08-21', '2013-08-29', NULL, NULL, 'day', NULL, 'show', 2013, 'in 東京', NULL, NULL, 'https://prtimes.jp/main/html/rd/p/000000106.000007006.html', '2026-11-06T12:15:00.000Z'),
(3000000006, 900000004, '初音ミク GALAXY LIVE 2020', '初音ミク GALAXY LIVE 2020', 'オンライン', NULL, '2020-09-26', '2020-09-27', NULL, NULL, 'day', NULL, 'show', 2020, 'Online', NULL, NULL, 'https://w.atwiki.jp/hmiku/pages/67209.html', '2026-11-06T12:15:00.000Z'),
(3000000007, 900000004, '初音ミク GALAXY LIVE 2021', '初音ミク GALAXY LIVE 2021', 'オンライン', NULL, '2021-12-18', '2021-12-19', NULL, NULL, 'day', NULL, 'show', 2021, 'Online', NULL, NULL, 'https://w.atwiki.jp/hmiku/pages/67211.html', '2026-11-06T12:15:00.000Z'),
(3000000008, 900000005, '初音ミク LAWSON 50th Anniversary Special LIVE', '初音ミク LAWSON 50th Anniversary Special LIVE', '横浜アリーナ', 'JP', '2026-01-17', '2026-01-18', NULL, NULL, 'day', NULL, 'show', 2026, 'in 横浜', NULL, NULL, 'https://w.atwiki.jp/hmiku/pages/68447.html', '2026-11-06T12:15:00.000Z'),
(3000000009, 900000006, 'ポケモン feat. 初音ミク VOLTAGE Live！', 'ポケモン feat. 初音ミク VOLTAGE Live！', 'LaLa arena TOKYO-BAY', 'JP', '2026-03-20', '2026-03-22', NULL, NULL, 'day', NULL, 'show', 2026, 'in 千葉', NULL, NULL, 'https://www.project-voltage.jp/live2026/afterreport.html', '2026-11-06T12:15:00.000Z');
INSERT OR IGNORE INTO performance_links (performance_id, url, description) VALUES
(3000000002, 'https://blog.piapro.net/2009/09/fes09.html', 'After report (HATSUNE MIKU OFFICIAL BLOG)'),
(3000000003, 'https://mikufes24spring.jp/', 'Website'),
(3000000004, 'https://dengekionline.com/elem/000/000/528/528109/index-2.html', 'Event report (Dengeki Online)'),
(3000000005, 'http://kc-i.jp/hatsuap/', 'Website'),
(3000000005, 'https://blog.piapro.net/2013/06/livehatsune-appeanrace.html', 'Osaka announcement (HATSUNE MIKU OFFICIAL BLOG)'),
(3000000010, 'http://kc-i.jp/hatsuap/', 'Website'),
(3000000010, 'https://prtimes.jp/main/html/rd/p/000000106.000007006.html', 'Tokyo announcement'),
(3000000010, 'https://dengekionline.com/elem/000/000/671/671042/', 'Show schedule (Dengeki Online)'),
(3000000010, 'https://ascii.jp/elem/000/000/818/818660/', 'Show count (ASCII.jp)'),
(3000000006, 'https://galaxy-live.net/', 'Website'),
(3000000007, 'https://galaxy-live.net/', 'Website'),
(3000000008, 'https://l-tike.com/lawson50thmiku/', 'Website'),
(3000000009, 'https://www.project-voltage.jp/live2026/', 'Website');
INSERT OR IGNORE INTO edition_premieres (series_id, series_number, premiere_performance_id, premiere_date, premiere_showtime_local, rule) VALUES
(900000001, 2009, 3000000002, '2009-08-31', NULL, 'Manual: the only recorded ミクFES concert of 2009.'),
(900000001, 2024, 3000000003, '2024-03-31', NULL, 'Manual: the only recorded ミクFES concert of 2024.'),
(900000002, 2012, 3000000004, '2012-08-29', '19:00', 'Manual: a one-off event, so it is its own premiere.'),
(900000003, 2013, 3000000005, '2013-08-03', NULL, 'Manual: the Osaka run opened first; the Tokyo run started 2013-08-21.'),
(900000004, 2020, 3000000006, '2020-09-26', NULL, 'Manual: the first GALAXY LIVE.'),
(900000004, 2021, 3000000007, '2021-12-18', NULL, 'Manual: the second GALAXY LIVE.'),
(900000005, 2026, 3000000008, '2026-01-17', NULL, 'Manual: a one-off anniversary live.'),
(900000006, 2026, 3000000009, '2026-03-20', NULL, 'Manual: a one-off collaboration live.');

-- 3000000011  初音ミクコンサート 最後のミクの日感謝祭, 2012-03-09 at TOKYO DOME CITY HALL.
--             VocaDB has no release event for this concert: searching 感謝祭 returns only the 2010
--             event (2520) and the 2012 TV special (1413). It is the finale of the ミクの日感謝祭
--             line, so it is filed under the existing 初音ミクライブパーティー series (219), whose
--             2012 edition is the 2012-03-08 Live Party Tokyo. Local performance id, no VocaDB
--             page or song list; the wiki table at data/wiki-raw/mikuday2012.json supplies the
--             programme, and the show is 昼 + 夜 on one day.
-- Sources: https://w.atwiki.jp/hmiku/pages/67148.html (setlist, 29 songs, day/night)
--          https://miku.sega.jp/39/ (official site)
INSERT OR IGNORE INTO performances (id, series_id, name, name_ja, venue_name, country_code, start_date, end_date, showtime_local, timezone, time_precision, time_evidence, role, series_number, series_suffix, song_list_id, vocadb_status, source_url, retrieved_at) VALUES
(3000000011, 219, '初音ミクコンサート 最後のミクの日感謝祭', '初音ミクコンサート 最後のミクの日感謝祭', 'TOKYO DOME CITY HALL', 'JP', '2012-03-09', NULL, NULL, NULL, 'day', NULL, 'show', 2012, NULL, NULL, NULL, 'https://w.atwiki.jp/hmiku/pages/67148.html', '2026-11-07T14:55:00.000Z');
INSERT OR IGNORE INTO performance_links (performance_id, url, description) VALUES
(3000000011, 'https://w.atwiki.jp/hmiku/pages/67148.html', 'Setlist (Hatsune Miku Wiki)'),
(3000000011, 'https://miku.sega.jp/39/', 'Official website');

-- 900000007 / 3000000012  初音ミク×TOUCH！WOWOW2014 スペシャルライブ, 2014-11-01 at
--             チームスマイル／豊洲PIT. One-night Crypton × WOWOW subscriber special marking
--             WOWOW's exclusive broadcast of HATSUNE MIKU EXPO 2014 in New York. Not a
--             MIKU EXPO tour stop and not the 2014-11-22 WOWOW television programmes.
--             VocaDB event and series searches for "WOWOW 2014" and "TOUCH WOWOW" returned
--             no mapping, so this uses the next unused local ids.
-- Sources: https://prtimes.jp/main/html/rd/p/000002279.000001355.html (18:00 start, venue, lottery)
--          https://prtimes.jp/main/html/rd/p/000002339.000001355.html (main visual)
--          https://blog.piapro.net/2014/08/z1408293-1.html (Piapro collaboration announcement)
--          https://blog.piapro.net/2014/11/z1411081-1.html (official retrospective; held)
--          https://toyosu.pia-pit.jp/schedule-list/2014/11/index.html (venue schedule archive)
INSERT OR IGNORE INTO series (id, name, name_ja, description, source_url, retrieved_at) VALUES
(900000007, '初音ミク×TOUCH！WOWOW2014 スペシャルライブ', '初音ミク×TOUCH！WOWOW2014 スペシャルライブ', 'One-night Hatsune Miku × WOWOW subscriber special at Toyosu PIT on 2014-11-01, organized with Crypton to mark WOWOW''s exclusive broadcast of HATSUNE MIKU EXPO 2014 in New York. This catalog group is only that concert — not a MIKU EXPO stop, not the 2014-11-22 television programmes, and not a recurring series.', 'https://blog.piapro.net/2014/11/z1411081-1.html', '2026-11-20T16:24:00.000Z');
INSERT OR IGNORE INTO performances (id, series_id, name, name_ja, venue_name, country_code, start_date, end_date, showtime_local, timezone, time_precision, time_evidence, role, series_number, series_suffix, song_list_id, vocadb_status, source_url, retrieved_at) VALUES
(3000000012, 900000007, '初音ミク×TOUCH！WOWOW2014 スペシャルライブ', '初音ミク×TOUCH！WOWOW2014 スペシャルライブ', 'チームスマイル／豊洲PIT', 'JP', '2014-11-01', NULL, '18:00', 'Asia/Tokyo', 'day', 'WOWOW organizer announcement explicitly gives 2014-11-01 18:00 scheduled start; https://prtimes.jp/main/html/rd/p/000002279.000001355.html. The official retrospective confirms the concert was held at Toyosu PIT; https://blog.piapro.net/2014/11/z1411081-1.html.', 'show', 2014, NULL, NULL, NULL, 'https://blog.piapro.net/2014/11/z1411081-1.html', '2026-11-20T16:24:00.000Z');
INSERT OR IGNORE INTO performance_links (performance_id, url, description) VALUES
(3000000012, 'https://prtimes.jp/main/html/rd/p/000002279.000001355.html', 'Official organizer announcement (WOWOW)'),
(3000000012, 'https://prtimes.jp/main/html/rd/p/000002339.000001355.html', 'Official main visual announcement (WOWOW)'),
(3000000012, 'https://blog.piapro.net/2014/08/z1408293-1.html', 'Official collaboration announcement (Hatsune Miku Official Blog / Piapro)'),
(3000000012, 'https://blog.piapro.net/2014/11/z1411081-1.html', 'Official retrospective (Hatsune Miku Official Blog)'),
(3000000012, 'https://mikudoc.blogspot.com/2014/11/wowow_1.html', 'Attendee report and eight-song programme; recording variants not adjudicated');
INSERT OR IGNORE INTO edition_premieres (series_id, series_number, premiere_performance_id, premiere_date, premiere_showtime_local, rule) VALUES
(900000007, 2014, 3000000012, '2014-11-01', '18:00', 'Manual: this group contains one verified standalone concert, so the concert is its own edition premiere. No recurring series or tour is asserted.');
-- December VRChat programme, distinct from September's in-person event (E/12715).
INSERT OR IGNORE INTO series (id, name, name_ja, description, source_url, retrieved_at) VALUES
(908, '初音ミク 夜空プログラム', '初音ミク 夜空プログラム', 'Hatsune Miku YOZORA PROGRAM', 'https://vocadb.net/EventSeries/908', '2026-12-21T10:00:00Z');
INSERT OR IGNORE INTO performances (id, series_id, name, name_ja, venue_name, country_code, start_date, end_date, timezone, time_precision, time_evidence, role, series_number, series_suffix, source_url, retrieved_at) VALUES
(3000000013, 908, '初音ミク 夜空プログラム PLAYBACK LIVE in VRChat', '初音ミク 夜空プログラム PLAYBACK LIVE in VRChat', 'VRChat', 'ONLINE', '2026-12-05', '2026-12-19', 'Asia/Tokyo', 'day', '09:00, 14:00 and 22:00 JST each Saturday', 'show', 2026, 'PLAYBACK LIVE in VRChat', 'https://yozora39.com/playback-live', '2026-12-21T10:00:00Z');
INSERT OR IGNORE INTO performance_links (performance_id, url, description) VALUES
(3000000013, 'https://yozora39.com/playback-live', 'Official schedule and programme');
INSERT OR IGNORE INTO performances (id, series_id, name, name_ja, venue_name, country_code, start_date, end_date, timezone, time_precision, time_evidence, role, series_number, series_suffix, source_url, retrieved_at) VALUES
(9317, 908, '初音ミク 夜空プログラム 2023 音楽花火', '初音ミク 夜空プログラム 2023 音楽花火', '新潟市 信濃川河畔', 'JP', '2023-08-06', '2023-08-06', 'Asia/Tokyo', 'day', 'Date of the musical fireworks only.', 'show', 2023, '音楽花火', 'https://blog.piapro.net/2023/06/mo20230616.html', '2026-12-22T00:00:00Z');
INSERT OR IGNORE INTO performance_links (performance_id, url, description) VALUES
(9317, 'https://blog.piapro.net/2023/06/mo20230616.html', 'Official event information');
INSERT OR IGNORE INTO edition_premieres (series_id, series_number, premiere_performance_id, premiere_date, premiere_showtime_local, rule) VALUES
(908, 2023, 9317, '2023-08-06', NULL, 'First performance of the annual programme.');
INSERT OR IGNORE INTO performances (id, series_id, name, name_ja, venue_name, country_code, start_date, end_date, timezone, time_precision, time_evidence, role, series_number, series_suffix, source_url, retrieved_at) VALUES
(7704, 908, '初音ミク 夜空プログラム 2024 音楽花火', '初音ミク 夜空プログラム 2024 音楽花火', '新潟市 信濃川河畔', 'JP', '2024-08-11', '2024-08-11', 'Asia/Tokyo', 'day', 'Date of the musical fireworks only.', 'show', 2024, '音楽花火', 'https://blog.piapro.net/2024/08/mo20240802.html', '2026-12-22T00:00:00Z');
INSERT OR IGNORE INTO performance_links (performance_id, url, description) VALUES
(7704, 'https://blog.piapro.net/2024/08/mo20240802.html', 'Official event information');
INSERT OR IGNORE INTO edition_premieres (series_id, series_number, premiere_performance_id, premiere_date, premiere_showtime_local, rule) VALUES
(908, 2024, 7704, '2024-08-11', NULL, 'First performance of the annual programme.');
INSERT OR IGNORE INTO performances (id, series_id, name, name_ja, venue_name, country_code, start_date, end_date, timezone, time_precision, time_evidence, role, series_number, series_suffix, source_url, retrieved_at) VALUES
(9123, 908, '初音ミク 夜空プログラム 2025 音楽花火', '初音ミク 夜空プログラム 2025 音楽花火', '阿賀野市 サントピアワールド', 'JP', '2025-09-15', '2025-09-15', 'Asia/Tokyo', 'day', 'Date of the musical fireworks only.', 'show', 2025, '音楽花火', 'https://prtimes.jp/main/html/rd/p/000000263.000074603.html', '2026-12-22T00:00:00Z');
INSERT OR IGNORE INTO performance_links (performance_id, url, description) VALUES
(9123, 'https://prtimes.jp/main/html/rd/p/000000263.000074603.html', 'Official event information');
INSERT OR IGNORE INTO edition_premieres (series_id, series_number, premiere_performance_id, premiere_date, premiere_showtime_local, rule) VALUES
(908, 2025, 9123, '2025-09-15', NULL, 'First performance of the annual programme.');
INSERT OR IGNORE INTO performances (id, series_id, name, name_ja, venue_name, country_code, start_date, end_date, timezone, time_precision, time_evidence, role, series_number, series_suffix, source_url, retrieved_at) VALUES
(12715, 908, '初音ミク 夜空プログラム 2026 音楽花火', '初音ミク 夜空プログラム 2026 音楽花火', '新潟市 信濃川やすらぎ堤緑地', 'JP', '2026-09-21', '2026-09-21', 'Asia/Tokyo', 'day', 'Date of the musical fireworks only.', 'show', 2026, '音楽花火', 'https://prtimes.jp/main/html/rd/p/000000384.000074603.html', '2026-12-22T00:00:00Z');
INSERT OR IGNORE INTO performance_links (performance_id, url, description) VALUES
(12715, 'https://prtimes.jp/main/html/rd/p/000000384.000074603.html', 'Official event information');
INSERT OR IGNORE INTO performances (id, series_id, name, name_ja, venue_name, country_code, start_date, end_date, timezone, time_precision, time_evidence, role, series_number, series_suffix, source_url, retrieved_at) VALUES
(3000000014, 908, '初音ミク 夜空プログラム 2026 萬代橋スペシャルライブ in VRChat', '初音ミク 夜空プログラム 2026 萬代橋スペシャルライブ in VRChat', 'VRChat', 'ONLINE', '2026-09-21', '2026-10-30', 'Asia/Tokyo', 'day', 'Hourly from midnight JST. Count the looping stage programme once.', 'show', 2026, '萬代橋スペシャルライブ in VRChat', 'https://yozora39.com/events/virtualworld2026', '2026-12-22T00:00:00Z');
INSERT OR IGNORE INTO performance_links (performance_id, url, description) VALUES
(3000000014, 'https://yozora39.com/events/virtualworld2026', 'Official event information');
INSERT OR IGNORE INTO edition_premieres (series_id, series_number, premiere_performance_id, premiere_date, premiere_showtime_local, rule) VALUES
(908, 2026, 3000000014, '2026-09-21', '00:00', 'First performance of the annual programme.');
COMMIT;
