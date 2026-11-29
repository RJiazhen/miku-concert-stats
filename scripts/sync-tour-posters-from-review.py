#!/usr/bin/env python3
# /// script
# requires-python = ">=3.11"
# ///
"""Sync tour posters from the slim review markdown into originals + JSON.

Reads `temp/tour-poster-review-from-snow-miku-live-2019.md` (title, sourcePage,
and image embeds). Does not modify that file. Updates matching tours in
`data/tour-posters.json` and leaves earlier tours unchanged.

Usage:
  uv run scripts/sync-tour-posters-from-review.py
  uv run scripts/sync-tour-posters-from-review.py --file temp/tour-poster-review-from-snow-miku-live-2019.md
"""

from __future__ import annotations

import argparse
import json
import mimetypes
import re
import shutil
import ssl
import urllib.error
import urllib.request
from pathlib import Path
from urllib.parse import urlparse

ROOT = Path(__file__).resolve().parents[1]
DEFAULT_REVIEW = ROOT / "temp" / "tour-poster-review-from-snow-miku-live-2019.md"
JSON_PATH = ROOT / "data" / "tour-posters.json"
TOURS_PATH = ROOT / "data" / "tours.json"
ORIGINALS = ROOT / "public" / "posters" / "originals"
UA = "miku-concert-stats-poster-sync/1.0 (+https://github.com/RJiazhen/miku-concert-stats)"

IMAGE_EXT_RE = re.compile(r"\.(jpe?g|png|webp|gif|avif|bmp|tiff?)(?:$|\?|/|!)", re.I)
LEADING_URL_RE = re.compile(r"(https?://\S+)")
IMG_MD_RE = re.compile(r"!\[([^\]]*)\]\(([^)]+)\)")
BARE_URL_LINE_RE = re.compile(r"^\s*(https?://\S+)\s*$", re.M)


def normalize_url(raw: str) -> str:
    """Fixes common typos and trailing junk in pasted URLs."""
    url = raw.strip().rstrip(").,;")
    if url.startswith("httphttps://"):
        url = "https://" + url[len("httphttps://") :]
    elif url.startswith("httphttp://"):
        url = "http://" + url[len("httphttp://") :]
    return url


def looks_like_image_url(url: str) -> bool:
    """True when the URL likely points at an image asset."""
    if not url.startswith("http"):
        return False
    if IMAGE_EXT_RE.search(url):
        return True
    if "media_dl=" in url or "img.youtube.com" in url or "i.ytimg.com" in url:
        return True
    if "cloudfront.net" in url and "/full/" in url:
        return True
    if "twimg.com/media" in url:
        return True
    if "hdslb.com" in url or "redd.it" in url:
        return True
    if "pximg.net" in url:
        return True
    if "media-amazon.com" in url or "m.media-amazon.com" in url:
        return True
    if "prtimes.jp" in url and ("/resize/" in url or "/i/" in url):
        return True
    if "spice.eplus.jp/images/" in url:
        return True
    if "ltrbxd.com" in url or "prcdn.freetls.fastly.net" in url:
        return True
    if "cdn.l-tike.com" in url:
        return True
    return False


def is_remote(link: str) -> bool:
    """True for http(s) links."""
    return link.startswith("http://") or link.startswith("https://")


def field_source_page(block: str) -> str:
    """Reads sourcePage, tolerating missing space after the colon."""
    m = re.search(r"\*\*sourcePage:\*\*\s*(.*)", block)
    if not m:
        return ""
    value = m.group(1).strip()
    # Inline image mistakenly glued onto the field — drop it.
    if value.startswith("!["):
        return ""
    # Keep only the leading URL when notes follow.
    um = LEADING_URL_RE.search(value)
    return normalize_url(um.group(1)) if um else normalize_url(value)


def parse_review(path: Path) -> list[tuple[str, str]]:
    """Returns ordered (tourId, block) pairs from the slim review markdown."""
    text = path.read_text(encoding="utf-8")
    blocks = re.split(r"\n### `", text)
    entries: list[tuple[str, str]] = []
    for i, b in enumerate(blocks):
        if i == 0:
            continue
        if not b.strip():
            continue
        tid = b.split("`", 1)[0]
        entries.append((tid, b))
    return entries


def ext_from_bytes(data: bytes, url: str) -> str:
    """Picks a file extension from magic bytes or URL."""
    if data.startswith(b"\xff\xd8\xff"):
        return ".jpg"
    if data.startswith(b"\x89PNG"):
        return ".png"
    if data.startswith(b"RIFF") and b"WEBP" in data[:16]:
        return ".webp"
    if data.startswith(b"GIF8"):
        return ".gif"
    if b"ftypavif" in data[:32]:
        return ".avif"
    guess = mimetypes.guess_extension(
        mimetypes.guess_type(url.split("?", 1)[0])[0] or ""
    )
    return guess or ".bin"


def download_once(url: str) -> bytes:
    """Single fetch attempt with browser-like headers."""
    headers = {
        "User-Agent": (
            "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) "
            "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
        ),
        "Accept": "image/avif,image/webp,image/*,*/*;q=0.8",
    }
    host = urlparse(url).netloc
    if "pximg.net" in host:
        headers["Referer"] = "https://www.pixiv.net/"
    elif "twimg.com" in host:
        headers["Referer"] = "https://x.com/"
    elif "media-amazon.com" in host:
        headers["Referer"] = "https://www.amazon.co.jp/"
    elif "wikia.nocookie.net" in host or "fandom.com" in host:
        headers["Referer"] = "https://vocaloid.fandom.com/"
    ctx = ssl.create_default_context()
    req = urllib.request.Request(url, headers=headers)
    with urllib.request.urlopen(req, context=ctx, timeout=60) as resp:
        return resp.read()


def download(url: str) -> bytes:
    """Fetches URL bytes; retries Wikia via scale-to-width-down on 403."""
    try:
        return download_once(url)
    except urllib.error.HTTPError as err:
        if err.code != 403 or "wikia.nocookie.net" not in url:
            raise
        # Hotlink protection often allows the scaled revision path.
        if "/revision/latest" in url and "scale-to-width-down" not in url:
            alt = url.replace("/revision/latest", "/revision/latest/scale-to-width-down/2000")
            return download_once(alt)
        raise


def resolve_local(link: str, review_path: Path) -> Path | None:
    """Maps a review-relative image path to a local file when present."""
    if is_remote(link):
        return None
    cleaned = link.strip()
    candidates = [
        ROOT / "temp" / cleaned,
        review_path.parent / cleaned,
        ROOT / "temp" / Path(cleaned).name,
        ROOT / cleaned.lstrip("./"),
    ]
    if "tour-poster-review-from-snow-miku-live-2019.assets/" in cleaned:
        candidates.insert(0, ROOT / "temp" / cleaned)
    if cleaned.startswith("../public/"):
        candidates.insert(0, ROOT / cleaned[len("../") :])
    for c in candidates:
        try:
            if c.is_file():
                return c
        except OSError:
            continue
    return None


def display_src(tour_id: str, index: int) -> str:
    """Public compressed preview path for poster index (1-based)."""
    if index == 1:
        return f"/posters/{tour_id}.webp"
    return f"/posters/{tour_id}-{index}.webp"


def tour_labels() -> dict[str, str]:
    """Maps tour id → display name from data/tours.json."""
    data = json.loads(TOURS_PATH.read_text(encoding="utf-8"))
    return {t["id"]: t["name"] for t in data.get("tours", []) if "id" in t}


def collect_images(block: str) -> list[tuple[str, str]]:
    """Returns (alt, link) image embeds from a review block."""
    return [(alt.strip(), link.strip()) for alt, link in IMG_MD_RE.findall(block)]


def bare_image_urls(block: str) -> list[str]:
    """Remote image URLs written on their own line (provenance notes)."""
    urls: list[str] = []
    for m in BARE_URL_LINE_RE.finditer(block):
        url = normalize_url(m.group(1))
        if looks_like_image_url(url):
            urls.append(url)
    return urls


def write_original(tour_id: str, index: int, data: bytes, url_hint: str) -> Path:
    """Writes original bytes under public/posters/originals/."""
    ext = ext_from_bytes(data, url_hint)
    path = ORIGINALS / f"{tour_id}-{index:02d}{ext}"
    path.write_bytes(data)
    return path


def copy_original(tour_id: str, index: int, local: Path) -> Path:
    """Copies a local file into originals/."""
    ext = local.suffix.lower() or ".bin"
    path = ORIGINALS / f"{tour_id}-{index:02d}{ext}"
    shutil.copy2(local, path)
    return path


def sync_tour(
    tour_id: str,
    block: str,
    existing: dict | None,
    labels: dict[str, str],
    review_path: Path,
) -> dict:
    """Builds one tour poster entry from a slim review block."""
    source_page = field_source_page(block)
    prior = []
    if existing and isinstance(existing.get("posters"), list):
        prior = existing["posters"]
    elif existing and isinstance(existing.get("src"), str):
        prior = [existing]

    source_label = labels.get(tour_id) or (prior[0].get("sourceLabel") if prior else tour_id)
    accessed = "2026-11-29"
    artist = prior[0].get("artistCredit") if prior else None
    rights = (
        prior[0].get("rightsNote")
        if prior and prior[0].get("rightsNote")
        else (
            "Official event visual, used for identification on this unofficial catalog. "
            "Not an official endorsement."
        )
    )

    images = collect_images(block)
    bare = bare_image_urls(block)
    remote_embeds = [
        (alt, normalize_url(link))
        for alt, link in images
        if is_remote(link) and looks_like_image_url(normalize_url(link))
    ]
    local_embeds = [(alt, link.strip()) for alt, link in images if not is_remote(link)]
    remote_urls = [u for _, u in remote_embeds] + [
        u for u in bare if u not in {r for _, r in remote_embeds}
    ]

    if not images and not bare:
        print(f"  WARN {tour_id}: no images in review block")
        if existing:
            return existing if "posters" in existing else {"posters": prior}
        return {"posters": []}

    posters: list[dict] = []
    ORIGINALS.mkdir(parents=True, exist_ok=True)

    # Local paste below a remote preview wins: one poster from the local file,
    # provenance sourceUrl from the remote URL (same pattern as mikunopolis).
    if local_embeds:
        work: list[tuple[str, str, str]] = []
        for i, (alt, link) in enumerate(local_embeds):
            provenance = remote_urls[i] if i < len(remote_urls) else (remote_urls[0] if remote_urls else "")
            work.append((alt, link, provenance))
    elif remote_embeds:
        work = [(alt, url, url) for alt, url in remote_embeds]
    else:
        work = [("", u, u) for u in bare]

    for i, (alt, img, provenance) in enumerate(work, start=1):
        if is_remote(img):
            img = normalize_url(img)
        local = resolve_local(img, review_path)
        record_source_url = provenance
        preferred_download = img if is_remote(img) and looks_like_image_url(img) else provenance

        if alt and source_label == tour_id and not alt.startswith("image-"):
            source_label = alt

        original_path: Path | None = None

        # Always prefer a resolved local review asset over downloading.
        if local is not None:
            original_path = copy_original(tour_id, i, local)
        elif preferred_download:
            try:
                data = download(preferred_download)
                original_path = write_original(tour_id, i, data, preferred_download)
                if not record_source_url:
                    record_source_url = preferred_download
            except (urllib.error.URLError, TimeoutError, ValueError) as err:
                print(f"  WARN {tour_id}#{i}: download failed {preferred_download}: {err}")

        if original_path is None:
            alts = sorted((ROOT / "public" / "posters").glob(f"{tour_id}.*"))
            alts = [p for p in alts if p.is_file() and p.parent.name == "posters"]
            if alts:
                original_path = copy_original(tour_id, i, alts[0])
                print(f"  WARN {tour_id}#{i}: fell back to packaged {alts[0].name}")
            else:
                print(f"  WARN {tour_id}#{i}: no local or remote source for {img}")
                continue

        posters.append(
            {
                "src": display_src(tour_id, i),
                "originalSrc": f"/posters/originals/{original_path.name}",
                "sourceUrl": record_source_url,
                "sourcePage": source_page,
                "sourceLabel": source_label,
                "accessedAt": accessed,
                "artistCredit": artist,
                "rightsNote": rights,
            }
        )
        print(
            f"  ok {tour_id}#{i} → {original_path.name} "
            f"sourceUrl={record_source_url[:80] or '(none)'} "
            f"sourcePage={source_page[:60]}"
        )

    return {"posters": posters}


def main() -> None:
    """CLI entry: sync slim review tours into tour-posters.json."""
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "--file",
        default=str(DEFAULT_REVIEW),
        help="Path to the slim review markdown",
    )
    args = parser.parse_args()
    review_path = Path(args.file)
    if not review_path.is_absolute():
        review_path = ROOT / review_path
    if not review_path.is_file():
        raise SystemExit(f"review file missing: {review_path}")

    focus = parse_review(review_path)
    old = json.loads(JSON_PATH.read_text(encoding="utf-8"))
    old_tours: dict = dict(old.get("tours", {}))
    labels = tour_labels()

    print(f"Syncing {len(focus)} review tours from {review_path.name}")
    for tour_id, block in focus:
        print(tour_id)
        old_tours[tour_id] = sync_tour(
            tour_id, block, old_tours.get(tour_id), labels, review_path
        )

    out = {
        "version": 2,
        "note": old.get(
            "note",
            "Tour posters: originals under public/posters/originals/; packaged "
            "WebP previews under public/posters/ via `vp run posters:package`.",
        ),
        "tours": old_tours,
    }
    JSON_PATH.write_text(
        json.dumps(out, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    print(f"Wrote {JSON_PATH} ({len(old_tours)} tours)")


if __name__ == "__main__":
    main()
