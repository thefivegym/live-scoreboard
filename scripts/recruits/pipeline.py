#!/usr/bin/env python3
"""Build the public recruit board from official USA Gymnastics result PDFs.

Raw scores are written only under scripts/recruits/cache/, which is gitignored.
recruits/rankings.json, the file the website loads, stores rank, name, and stars,
plus a C (verbally committed) or S (signed) flag from scripts/recruits/commitments.json.

Usage (from the repo root):
  python3 scripts/recruits/pipeline.py
"""

import html
import json
import re
import subprocess
import sys
import time
import urllib.request
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parents[2]
HERE = Path(__file__).resolve().parent
CACHE = HERE / "cache"
PDF_DIR = CACHE / "pdfs"
PUBLIC = ROOT / "recruits" / "rankings.json"
ROSTER = ROOT / "data" / "athletes.json"
CLASS_API = "https://4q5qszblui.execute-api.us-east-2.amazonaws.com/Production/getGymnastsNew"

sys.path.insert(0, str(HERE))
from names import name_key, peel_known_club  # noqa: E402
from parse_pdf import parse_result_text  # noqa: E402
from rank import (  # noqa: E402
    assign_nationals_places,
    composite_summary,
    event_boards,
    public_board,
    score_people,
)

# Names that official USA Gymnastics recaps list as 2026 Development Program
# all-around champions. The pipeline refuses to publish if parsing missed them.
SENTINELS = ("Erin Davis", "Josie Lynch", "Shea Orlando", "Raeya Linton")


def load_json(path):
    return json.loads(path.read_text())


def fetch(url, data=None, timeout=60):
    headers = {"User-Agent": "TheFiveThatScoreRecruitBot/1.0"}
    if data is not None:
        headers["Content-Type"] = "application/json"
        body = json.dumps(data).encode()
    else:
        body = None
    req = urllib.request.Request(url, data=body, headers=headers)
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return resp.read()


def discover(events):
    found = []
    for event in events:
        try:
            page = fetch(event["url"]).decode("utf-8", "replace")
        except Exception as exc:
            print(f"  FAILED {event['title']}: {exc}")
            continue
        links = re.findall(r'<a[^>]+href="(https?://[^"]+\.pdf)"[^>]*>([^<]*)</a>', page, re.I)
        pdfs = []
        for href, anchor in links:
            anchor = html.unescape(re.sub(r"\s+", " ", anchor)).strip()
            if "/w_" not in href:
                continue
            if not keep_pdf(anchor, href):
                continue
            pdfs.append({"url": href, "anchor": anchor, "event": event})
        if event["kind"] == "us_champs":
            pdfs = drop_day_one_when_combined(pdfs)
        found.extend(pdfs)
        print(f"  {event['title']}: {len(pdfs)} pdfs")
    return found


def keep_pdf(anchor, url):
    a = anchor.lower()
    if any(word in a for word in ("men's", "mens ", "super team", "hopes", "squad", "10-point", "10 point")):
        return False
    if "points" in a and "women" not in a:
        return False
    if a.endswith(" events") or a == "events":
        return False
    if "complete" in a or "all results" in a:
        return False
    return True


def drop_day_one_when_combined(pdfs):
    has_combined = any("all-around" in p["anchor"].lower() or p["url"].rstrip("/").endswith("aa.pdf") for p in pdfs)
    if not has_combined:
        return pdfs
    return [p for p in pdfs if "day 1" not in p["anchor"].lower()]


def pdf_text(url):
    PDF_DIR.mkdir(parents=True, exist_ok=True)
    name = re.sub(r"[^a-z0-9]+", "-", url.lower()).strip("-")[-120:]
    path = PDF_DIR / f"{name}.pdf"
    if not path.exists() or path.stat().st_size < 1000:
        path.write_bytes(fetch(url))
    txt = path.with_suffix(".txt")
    if not txt.exists() or txt.stat().st_mtime < path.stat().st_mtime:
        subprocess.check_call(["pdftotext", "-layout", str(path), str(txt)], stdout=subprocess.DEVNULL)
    return txt.read_text(errors="replace")


def slug(url):
    return url.rstrip("/").split("/")[-1]


def ingest(pdfs):
    perfs = []
    used_meets = []
    for pdf in pdfs:
        event = pdf["event"]
        try:
            text = pdf_text(pdf["url"])
        except Exception as exc:
            print(f"    FAILED {pdf['anchor'][:50]}: {exc}")
            continue
        meta = {
            "meet": event["title"],
            "meet_id": f"{event['kind']}-{event['year']}-{slug(event['url'])}",
            "year": event["year"],
            "kind": event["kind"],
            "source": pdf["url"],
        }
        rows, status = parse_result_text(text, meta)
        print(f"    {status:16} {len(rows):4}  {pdf['anchor'][:60]}")
        if status != "ok":
            continue
        perfs.extend(rows)
        if event["title"] not in used_meets:
            used_meets.append(event["title"])
    return dedupe(separate_stuck_clubs(perfs)), used_meets


def separate_stuck_clubs(perfs):
    """If a result printed the club in the name column, peel a club we already know."""
    known = {p.get("club") or "" for p in perfs}
    for perf in perfs:
        cleaned, club, state = peel_known_club(perf["name"], known)
        if cleaned == perf["name"]:
            continue
        perf["name"] = cleaned
        if club and not perf.get("club"):
            perf["club"] = club
        if state and not perf.get("state"):
            perf["state"] = state
    return perfs


def dedupe(perfs):
    seen = set()
    out = []
    for perf in perfs:
        key = (name_key(perf["name"]), perf["meet_id"], perf["day"], perf.get("aa"), perf.get("vt"), perf.get("ub"))
        if key in seen:
            continue
        seen.add(key)
        out.append(perf)
    return out


def fetch_class_years():
    """Name, graduating class, and club only. Score fields on the response are dropped."""
    cache = CACHE / "class-years.json"
    if cache.exists():
        return json.loads(cache.read_text())
    rows = []
    for year in range(2026, 2033):
        page = 1
        total = None
        while True:
            payload = fetch(CLASS_API, {
                "page": page,
                "classYears": [year],
                "sortBy": "name",
                "sortDirection": "ascending",
                "committedOnly": False,
            })
            data = json.loads(payload)
            total = int(data.get("total") or 0)
            for rec in data.get("recruits") or []:
                rows.append({
                    "name": rec.get("name") or "",
                    "class": rec.get("class"),
                    "club": rec.get("club") or "",
                })
            if page * 50 >= total or not data.get("recruits"):
                break
            page += 1
            time.sleep(0.12)
        print(f"  class {year}: {total}")
    CACHE.mkdir(parents=True, exist_ok=True)
    cache.write_text(json.dumps(rows))
    return rows


def roster_index():
    """Exact keys, plus first-name keys grouped by a unique last name."""
    exact = set()
    by_last = {}
    if not ROSTER.exists():
        return exact, {}
    data = json.loads(ROSTER.read_text())
    grouped = {}
    for athlete in data.get("athletes") or []:
        names = [athlete.get("name") or ""] + list(athlete.get("altNames") or [])
        for raw in names:
            key = name_key(raw)
            if not key:
                continue
            exact.add(key)
            parts = [p for p in raw.split() if p]
            if len(parts) < 2:
                continue
            last = name_key(parts[-1])
            first = name_key(parts[0])
            grouped.setdefault(last, set()).add(first)
    for last, firsts in grouped.items():
        # Used only when a single college gymnast has this last name.
        if len(firsts) == 1:
            by_last[last] = list(firsts)
    return exact, by_last


def college_club_keys():
    path = ROOT / "data" / "d1-teams.json"
    if not path.exists():
        return set()
    teams = json.loads(path.read_text()).get("teams") or []
    keys = set()
    for team in teams:
        key = name_key(team.get("name") or "")
        if not key:
            continue
        keys.add(key)
        keys.add("uof" + key)
        keys.add("universityof" + key)
        keys.add("univof" + key)
    return keys


def central_today():
    """The generated date in US Central time (the GitHub runner clock is UTC)."""
    return datetime.now(ZoneInfo("America/Chicago")).strftime("%Y-%m-%d")


COMMITMENTS = HERE / "commitments.json"


def load_commitments():
    """Private commitment list: {name_key: "C" | "S"}. School and source stay in that file."""
    if not COMMITMENTS.exists():
        return {}
    data = json.loads(COMMITMENTS.read_text())
    flags = {}
    for entry in data.get("entries") or []:
        status = (entry.get("status") or "").strip().lower()
        if status not in ("committed", "signed"):
            raise SystemExit(f"commitments.json: unknown status {status!r} for {entry.get('name')!r}")
        key = name_key(entry.get("name") or "")
        if not key:
            continue
        flag = "S" if status == "signed" else "C"
        # A signing supersedes a commit.
        if flags.get(key) != "S":
            flags[key] = flag
    return flags


def apply_commitments(rows, flags):
    """Add the one-letter "cs" flag next to rank, name, and stars. Nothing else is copied."""
    for row in rows:
        flag = flags.get(name_key(row["name"]))
        if flag:
            row["cs"] = flag
        else:
            row.pop("cs", None)
    return rows


def build_public(athletes, config, meets, scored, omitted, boards=None):
    published = len(athletes)
    not_ranked = sum(1 for a in athletes if a["stars"] == "NR")
    return {
        "updated": central_today(),
        "coverage": {
            "summary": (
                "Rankings use national-level competition results from 2023 through 2026 "
                "for Level 10 and Elite. This is not every Level 10 gymnast in the country: "
                "gymnasts who did not reach the national field are not listed. A gymnast "
                "needs a 2025 or 2026 result to be listed; older seasons are history for "
                "those gymnasts. The All-Around board lists everyone from first to last, "
                "and Not Ranked there means no meet with a complete four-event all-around "
                "in these results. Each event board (Vault, Bars, "
                "Beam, Floor) ranks gymnasts on that one event, and a gymnast is on an "
                "event board when she has a score on that event in 2025 or 2026. Stars are "
                "assigned separately on each board. Gymnasts already competing in college "
                "are left off."
            ),
            "seasons_in_the_file": [2023, 2024, 2025, 2026],
            "athletes_published": published,
            "not_ranked": not_ranked,
        },
        "method": {
            "summary": (
                "Ratings are built from national-level competition results, consistency, and experience. "
                "The All-Around board needs a complete four-event all-around. Each event board scores "
                "that event on its own, using the same approach, so a gymnast who competes one or two "
                "events can be ranked on the events she competed."
            ),
        },
        "athletes": athletes,
        # Event boards (Dec 7, 2026). The "athletes" array above stays the All-Around board.
        "event_boards": boards or {},
    }


def assert_public_safe(payload):
    blob = json.dumps(payload).lower()
    for phrase in (
        "usa gymnastics", "usagym", "college gym news", "collegegymnews", "meetscores", "myusagym",
        "http://", "https://", "graduating class", "class of", "class year", "per class", "per-class",
        "recruit score", "%",
    ):
        if phrase in blob:
            raise SystemExit(f"refusing to publish a source mention or a weight: {phrase}")
    for key in ("weight", "weights", "floor", "floors", "band"):
        if f'"{key}"' in blob:
            raise SystemExit(f"refusing to publish {key}")
    banned = {"vt", "ub", "bb", "fx", "aa", "composite", "score", "club", "meet", "average", "placement", "source", "url"}
    def walk(node, path):
        if isinstance(node, dict):
            for key, value in node.items():
                if key.lower() in banned:
                    raise SystemExit(f"refusing to publish {path}.{key}")
                walk(value, path + "." + key)
        elif isinstance(node, list):
            for i, value in enumerate(node[:50]):
                walk(value, f"{path}[{i}]")
    walk(payload, "rankings")
    for athlete in payload["athletes"]:
        extra = set(athlete) - {"rank", "name", "stars", "cs"}
        if extra:
            raise SystemExit(f"athlete has extra fields: {extra}")
        if "cs" in athlete and athlete["cs"] not in ("C", "S"):
            raise SystemExit(f"athlete has an unknown commitment flag: {athlete['cs']!r}")
    for label, board in (payload.get("event_boards") or {}).items():
        if label not in ("vault", "bars", "beam", "floor_exercise"):
            raise SystemExit(f"unknown event board {label}")
        for athlete in board:
            extra = set(athlete) - {"rank", "name", "stars", "cs"}
            if extra:
                raise SystemExit(f"event board athlete has extra fields: {extra}")
            if "cs" in athlete and athlete["cs"] not in ("C", "S"):
                raise SystemExit(f"event board athlete has an unknown commitment flag: {athlete['cs']!r}")


def tier_counts(athletes):
    counts = {5: 0, 4: 0, 3: 0, 2: 0, 1: 0, "NR": 0}
    for athlete in athletes:
        counts[athlete["stars"]] = counts.get(athlete["stars"], 0) + 1
    return counts


def main():
    config = load_json(HERE / "config.json")
    weight_sum = round(sum(config["weights"].values()), 6)
    if abs(weight_sum - 1) > 1e-6:
        raise SystemExit(f"weights sum to {weight_sum}, not 1")
    event_weight_sum = round(sum(config["event_weights"].values()), 6)
    if abs(event_weight_sum - 1) > 1e-6:
        raise SystemExit(f"event_weights sum to {event_weight_sum}, not 1")
    events = load_json(HERE / "events.json")["events"]
    cached = CACHE / "performances.json"
    use_cache = "--from-cache" in sys.argv and cached.exists()
    if use_cache:
        print("Using cached performances")
        perfs = json.loads(cached.read_text())
        meets = sorted({p["meet"] for p in perfs})
    else:
        print("Discovering result files")
        pdfs = discover(events)
        print(f"{len(pdfs)} pdfs")
        print("Reading results")
        perfs, meets = ingest(pdfs)
        assign_nationals_places(perfs)
    print(f"{len(perfs)} performances")
    names_2026 = {name_key(p["name"]) for p in perfs if p["year"] == 2026 and p["level"] == "L10"}
    missing = [name for name in SENTINELS if name_key(name) not in names_2026]
    if missing:
        raise SystemExit(f"parser missed expected 2026 Level 10 gymnasts: {missing}")
    l10_counts = {}
    for year in (2023, 2024, 2025, 2026):
        l10_counts[year] = len({name_key(p["name"]) for p in perfs if p["year"] == year and p["kind"] == "l10_nationals"})
        print(f"  L10 nationals {year}: {l10_counts[year]} gymnasts")
    if l10_counts[2026] < 400:
        raise SystemExit("2026 Level 10 nationals field is too small to publish")

    print("Class years")
    class_rows = fetch_class_years()
    print(f"  {len(class_rows)} class-year rows")
    exact, by_last = roster_index()
    scored = score_people(perfs, config, class_rows, exact, by_last, college_club_keys())
    athletes, omitted = public_board(scored, config, exact)
    boards = event_boards(perfs, config, class_rows, exact, by_last, college_club_keys())
    commitments = load_commitments()
    apply_commitments(athletes, commitments)
    for board in boards.values():
        apply_commitments(board, commitments)
    payload = build_public(athletes, config, meets, scored, omitted, boards)
    assert_public_safe(payload)
    PUBLIC.parent.mkdir(parents=True, exist_ok=True)
    PUBLIC.write_text(json.dumps(payload, indent=2) + "\n")
    summary = {
        "performances": len(perfs),
        "l10_nationals_gymnasts": l10_counts,
        "elite_gymnasts": len({name_key(p["name"]) for p in perfs if p["level"] == "Elite"}),
        "composite": composite_summary(scored),
        "tiers": tier_counts(athletes),
        "omitted": omitted,
        "published": len(athletes),
        "top": [a["name"] for a in athletes if a["rank"] is not None][:15],
        "event_boards": {
            label: {
                "published": len(board),
                "tiers": tier_counts(board),
                "top": [f"{a['rank']}. {a['name']} ({a['stars']})" for a in board[:10]],
            }
            for label, board in boards.items()
        },
    }
    CACHE.mkdir(parents=True, exist_ok=True)
    (CACHE / "summary.json").write_text(json.dumps(summary, indent=2) + "\n")
    # Scores stay in the local cache for a re-rank. They are gitignored.
    (CACHE / "performances.json").write_text(json.dumps(perfs))
    print(json.dumps(summary, indent=2))
    print(f"wrote {PUBLIC}")


if __name__ == "__main__":
    main()
