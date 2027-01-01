<p align="center">
  <img src="docs/assets/logo.png" alt="Hatsune Miku Concert Stats" width="120" height="120">
</p>

<h1 align="center">Hatsune Miku Concert Stats</h1>

<p align="center">
  <strong>English</strong> ·
  <a href="docs/README.zh-CN.md">简体中文</a> ·
  <a href="docs/README.zh-Hant.md">繁體中文</a> ·
  <a href="docs/README.ja.md">日本語</a>
</p>

<p align="center">
  Explore song rankings, producers, timelines, and setlists across various Hatsune Miku concerts.
</p>

<p align="center">
  <a href="https://mcs.rjiazhen.top"><strong>Open the site</strong></a>
</p>

<table>
  <tr>
    <td align="center" valign="top" width="33%">
      <img src="docs/assets/screenshot-ranking.en.png" alt="Song ranking"><br>
      <sub>Song ranking</sub>
    </td>
    <td align="center" valign="top" width="33%">
      <img src="docs/assets/screenshot-timeline.en.png" alt="Timeline"><br>
      <sub>Timeline</sub>
    </td>
    <td align="center" valign="top" width="33%">
      <img src="docs/assets/screenshot-producers.en.png" alt="Producer ranking"><br>
      <sub>Producers</sub>
    </td>
  </tr>
</table>

## Features

- **Homepage** — Site-wide totals, recent and upcoming concerts, and links into each statistics module
- **Song rankings** — See which songs appear most often across concerts, with filters for series, year, character, and producer
- **Timeline** — Browse how shows and series unfold year by year and by city
- **Producers** — Rank producers by how their songs show up on stage
- **Series & shows** — Open a series or a single show and read its setlist
- **Search** — Find songs, series, shows, places, and producers from the header

## Included concert series

- Magical Mirai
- MIKU EXPO
- MIKU WITH YOU
- Hatsune Miku Symphony
- Hatsune Miku Live Party
- SNOW MIKU LIVE!
- Hatsune Miku × Kodo
- Hatsune Miku JAPAN TOUR 2023 〜THUNDERBOLT〜
- Hatsune Miku JAPAN LIVE TOUR 2025 ～BLOOMING～
- Dekomiku LIVE starring Hatsune Miku
- MikuFES
- Natsu no Owari no 39 Matsuri
- Natsu Matsuri Hatsune Kagami
- Hatsune Miku GALAXY LIVE
- Hatsune Miku LAWSON 50th Anniversary Special LIVE
- Pokémon feat. Hatsune Miku VOLTAGE Live!
- Hatsune Miku × TOUCH! WOWOW 2014 Special Live

## MCP

Use [20 read-only tools](docs/mcp.md) over Streamable HTTP or stdio.
From a checkout with dependencies installed, run `vp run build:mcp` and
configure your client to launch `node packages/mcp/dist/packages/mcp/src/cli.js`
with an absolute script path. The CLI queries the existing public JSON API.

## Contribute

Development setup and contribution notes: [docs/CONTRIBUTING.md](docs/CONTRIBUTING.md).

## Thanks

- [VocaDB](https://vocadb.net/)
- [Bibata Modern Amber](https://github.com/ful1e5/Bibata_Cursor)

## License

[MIT](LICENSE), except for the [Bibata cursors](public/cursors/bibata/) ([GPL-3.0](public/cursors/bibata/LICENSE.txt)).
