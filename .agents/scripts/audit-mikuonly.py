"""Compare the pinned MikuOnly data directory with a freshly built public API, offline."""

import csv
import json
import sys
import unicodedata
from collections import Counter
from difflib import SequenceMatcher
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
API = ROOT / "public/api/v1"
# Explicit series crosswalk. SER-004 mixes guest appearances and full concerts.
SERIES = {
    "SER-001": {900000001}, "SER-002": {219}, "SER-003": {219},
    "SER-005": {81}, "SER-006": {82}, "SER-007": {204}, "SER-008": {255},
    "SER-009": {408, 799}, "SER-010": {173}, "SER-011": {900000000},
    "SER-012": {900000006}, "SER-013": {900000005},
}
SPECIAL = {"EVT-0200": 2521, "EVT-0210": 3000000012}
# The 2019 stops use a generic type despite separate local start times.
HALVES = {"EVT-0044": "day", "EVT-D52B81F3D76D4D81B01C": "night",
          "EVT-0045": "day", "EVT-40AEE0E150D14DF49630": "night"}


def read(path):
    """Load a local JSON file without contacting either site."""
    return json.loads(path.read_text(encoding="utf-8"))


def candidate(event, shows):
    """Select a unique date and series candidate, preserving unresolved collisions."""
    half = HALVES.get(event["id"], {"昼公演": "day", "夜公演": "night"}.get(event["performanceType"]))
    # The local two-slot model groups the first two parts of these three-part days.
    if event["id"] in {"EVT-0143-N", "EVT-0144-N", "EVT-0146-N", "EVT-0147-N"}:
        half = "day"
    matches = []
    for stop, show in shows:
        if show["date"] != event["startDate"]:
            continue
        if event["seriesId"] == "SER-004":
            if SPECIAL.get(event["id"]) != stop["id"]:
                continue
        elif stop["series"]["id"] not in SERIES[event["seriesId"]]:
            continue
        if half and show["half"] and half != show["half"]:
            continue
        matches.append((stop, show))
    if len(matches) > 1:
        raise ValueError(f"Review ambiguous candidates for {event['id']}")
    return matches[0] if matches else (None, None)


def normalize(title):
    """Ignore width, case, whitespace and punctuation, retaining version words."""
    return "".join(c for c in unicodedata.normalize("NFKC", title).casefold() if c.isalnum())


def span(start, end):
    """Render a zero-based half-open range as inclusive track numbers."""
    if start == end:
        return "-"
    return str(end) if end == start + 1 else f"{start + 1}-{end}"


def compare(tracks, items):
    """Report title differences without assuming either side has the right song IDs."""
    if not tracks:
        return "no reference tracks", ""
    if not items:
        return "no local tracks", ""
    left = [normalize(row["performedTitle"]) for row in tracks]
    right = [normalize(row["name"]) for row in items]
    if left == right:
        return "same titles", ""
    changes = SequenceMatcher(None, left, right, autojunk=False).get_opcodes()
    ranges = [f"{span(a, b)}/{span(c, d)}" for tag, a, b, c, d in changes if tag != "equal"]
    result = "order" if Counter(left) == Counter(right) else "titles" if len(left) == len(right) else "length"
    return result, " ".join(ranges).replace("-/", "∅/").replace("/-", "/∅")


def audit(data, output):
    """Write one comparison per archive record plus every local show without a candidate."""
    stops = [read(API / f"performances/{row['id']}.json") for row in read(API / "performances.json")["performances"]]
    shows = sorted(((p, s) for p in stops for s in p["shows"]), key=lambda pair: pair[1]["showKey"])
    events = [read(path) for path in sorted((data / "events").glob("*.json"))]
    if not events or not shows:
        raise ValueError("Missing archive events or local shows")
    pairs = [(e, *candidate(e, shows)) for e in events]
    counts = Counter(s["showKey"] for _, _, s in pairs if s)
    pairs.extend((None, p, s) for p, s in shows if s["showKey"] not in counts)
    writer = csv.writer(output, lineterminator="\n")
    writer.writerow(["date", "archive", "event", "city", "venue", "region", "start", "scope", "tracks",
                     "local_key", "stop", "local_venue", "local_region", "items", "candidates_for_key", "result", "ranges"])
    for event, stop, show in pairs:
        if event:
            eid = event["id"]
            source = read(data / f"setlists/{eid}.json")
            if source["eventId"] != eid:
                raise ValueError(eid)
            tracks = source["tracks"]
            if show and tracks:
                if any(row["sequence"] is None for row in tracks):
                    raise ValueError(f"Unordered tracks for {eid}")
                tracks = sorted(tracks, key=lambda row: row["sequence"])
            left = [event["startDate"], f"https://mikuonly.com/lives/{eid}", event["name"], event["city"],
                    event["venueName"], event["countryRegion"], event["startTime"], event["setlistScope"], len(tracks)]
        else:
            left = [show["date"]] + [""] * 8
        if show:
            key = show["showKey"]
            right = [key, stop["name"], stop["venue"], stop["countryCode"], len(show["items"]), counts[key]]
            result = compare(tracks, show["items"]) if event else ("local only", "")
        else:
            right = [""] * 6
            result = ("archive only", "")
        writer.writerow([*left, *right, *result])


if __name__ == "__main__":
    audit(Path(sys.argv[1]), sys.stdout)
