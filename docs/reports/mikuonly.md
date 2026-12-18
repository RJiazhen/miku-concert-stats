# MikuOnly audit • 2026-12-18

[Issue 66](https://github.com/RJiazhen/miku-concert-stats/issues/66) compares the [public archive](https://mikuonly.com/setlists) with this catalog. The [data page](https://mikuonly.com/about/data) identified revision v44, [8320c73](https://github.com/zhongyun-mikufan/mikuonly-data/tree/8320c73a7b713dafc015be4ce3eb59fbc918c377). We used the published files offline. The [comparison CSV](mikuonly.csv) gives each event page, date, location, source scope, candidate local show, track counts and differing positions.

## Coverage after corrections

All 435 archive records (10,158 track rows) were checked against 469 local shows across 234 stops. 413 records map to 402 distinct show keys at 183 stops. The 11 excess records reflect different counting units. The 67 local shows without a candidate include Symphony and cancelled stops. No local show was removed.

| Comparison | Archive records | Interpretation |
| --- | ---: | --- |
| Same titles in order | 114 | Includes the two corrected Tokyo shows |
| Same length, different titles | 247 | Includes mix names, translations, aliases and possible substitutions |
| Different length | 44 | Check medleys, omissions and scope before changing songs |
| No local tracks | 1 | Barcelona 2020 |
| No reference tracks on a matched date | 7 | Six SNOW MIKU shows and Chengdu |
| Archive only | 22 | Guest slots, festivals and other appearances awaiting scope and evidence review |

The 405 paired, nonempty sequences have no remaining order-only differences under this title comparison. A matching sequence does not establish independent verification. Of 413 paired records, MikuOnly labels 345 exact, 61 shared and seven without a programme.

## Changes since ba6dea0

- [New Taipei](https://mikuonly.com/lives/EVT-0044) and [Hong Kong](https://mikuonly.com/lives/EVT-0045) each have two 2019 shows. The [official Taiwan booking plan](https://mikuexpo.com/twhk2019/images/twhk2019_accommodation_en.pdf) and [Crypton announcement](https://blog.piapro.net/2019/07/fm1907031-1.html) establish the schedules. Stops 2489 and 2490 retain their respective 25-song city programmes for both halves. Separate recordings remain unverified.
- [SNOW MIKU 2027](https://mikuonly.com/lives/EVT-SNOW27-0205-D) has six [official shows](https://snowmiku.com/2027/event-live.html) at Zepp Sapporo, February 5–7. Stop 13226 gains three scheduled shows and no inferred songs.
- [Magical Mirai Tokyo day three](https://mikuonly.com/lives/EVT-0141-D) and its [evening show](https://mikuonly.com/lives/EVT-0141-N) agree with the [wiki table](https://w.atwiki.jp/hmiku/pages/67123.html). Corrected slots 7–10 and 15–16 for both September 1 shows at stop 2516, preserving source positions and song IDs.
- Site counts rose from 464 to 469 shows. Shows with setlists rose from 456 to 458 and song rows from 11,001 to 11,051. No new stop or song ID was required. Earlier [PR 69](https://github.com/RJiazhen/miku-concert-stats/pull/69) changes are in the baseline.

## Open evidence and grouping questions

- [Barcelona](https://mikuonly.com/lives/EVT-0050) lists 25 tracks but its notes allow a representative tour pattern. Retain the gap at 2790 until city-specific evidence resolves [issue 47](https://github.com/RJiazhen/miku-concert-stats/issues/47). All three Kodo 2017 sequences agree on 22 titles, but [the additional evening show](https://mikuonly.com/lives/EVT-0214-20170305-N) still needs independent half-specific evidence.
- The [2019 city table](https://w.atwiki.jp/hmiku/pages/67139.html) assigns メルト to Taiwan and ODDS&ENDS to Hong Kong at slot 21. The archive reverses those assignments. Keep the city table pending stronger evidence. Slots 1 and 7 also differ in title or version.
- Four 2020 Magical Mirai dates have three parts each. Follow the existing [Osaka](https://magicalmirai.com/2020/osaka/ticket.html) and [Tokyo](https://magicalmirai.com/2020/tokyo/ticket.html) grouping of parts one and two into day and part three into night. Four EXPO online dates collapse repeated streams into one local key per date. These eight keys explain all many-to-one pairings.
- All 22 archive-only rows belong to the miscellaneous appearances series. Six carry exact scope, four shared, five presence only, three aggregate and four no tracks. Review eligibility and evidence individually before importing. For example, [Ado in Tokyo](https://mikuonly.com/lives/EVT-0230) shares a date with Symphony, and Project Circles in Yokohama overlaps US EXPO dates. These are separate events.
- Venue names can differ from billing cities. Cedar Park/Austin, Tempe/Phoenix and College Park/Atlanta have corresponding venues. Keep Hong Kong venue matches despite differing region labels. Location columns are provided for review, with no automatic venue corrections.

## Reproduce

Extract the [pinned archive](https://github.com/zhongyun-mikufan/mikuonly-data/archive/8320c73a7b713dafc015be4ce3eb59fbc918c377.tar.gz) outside the checkout. From the project root run the following commands with the extracted data directory.

```sh
vp run build:catalog
python3 .agents/scripts/audit-mikuonly.py /path/to/mikuonly-data/data > tmp/mikuonly.csv
diff -u docs/reports/mikuonly.csv tmp/mikuonly.csv
```

Candidates require a local calendar date and a mapped series or explicit event identity, then use the half when available. The comparison uses the local API show order and the archive sequence field. It normalizes width, case and punctuation while retaining version words. Each space-separated range in the CSV gives archive/local positions, inclusive from one. ∅ marks an insertion or omission. Repeated titles can yield more than one valid alignment. The CSV lists unmatched local keys last. Revisit the crosswalk and exceptions before using another revision.
