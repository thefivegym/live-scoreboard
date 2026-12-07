#!/usr/bin/env python3
"""Build the public recruit board from official USA Gymnastics result PDFs.

Raw scores are written only under scripts/recruits/cache/, which is gitignored.
recruits/rankings.json, the file the website loads, stores rank, name, and stars.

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
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
HERE = Path(__file__).resolve().parent
CACHE = HERE / "cache"
PDF_DIR = CACHE / "pdfs"
PUBLIC = ROOT / "recruits" / "rankings.json"
ROSTER = ROOT / "data" / "athletes.json"
CLASS_API = "https://4q5qszblui.execute-api.us-east-2.amazonaws.com/Production/getGymnastsNew"

sys.path.insert(0, str(HERE))
from names import name_key  # noqa: E402
from parse_pdf import parse_result_text  # noqa: E402
from rank import (  # noqa: E402
    assign_nationals_places,
    composite_summary,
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
    return dedupe(perfs), used_meets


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


def factor_labels():
    return {
        "season_aa": "Recent all-around level, compared with gymnasts at the same level in the same season, with newer seasons counting more",
        "season_events": "Recent vault, bars, beam, and floor level, compared the same way and averaged",
        "season_high": "Best all-around in a season, compared with other season bests at that level",
        "consistency": "How tightly her all-around scores clustered when she has more than one meet (neutral when she has only one)",
        "trend": "Whether her all-around standing rose or fell from the previous season (neutral in a first season)",
        "years_at_level": "How many seasons she appears at Elite or Level 10 in these results",
        "meet_count": "How many scored meets she has in these results",
        "nationals_streak": "Consecutive years at Development Program Nationals (Level 10) or U.S. Championships (Elite), through her most recent appearance",
        "nationals_placement": "Where her all-around finished in that nationals field (the whole Level 10 championship, or her U.S. Championships division)",
        "elite_bonus": "A bonus for gymnasts who competed Elite, larger when that was in a recent season",
    }


def build_public(classes, config, meets, scored, omitted):
    labels = factor_labels()
    weights = [{"id": key, "label": labels[key], "weight": config["weights"][key]} for key in config["weights"]]
    bands = config["stars"]["cumulative_from_top"]
    floors = config["stars"]["floors"]
    descriptions = {
        "5": "Top 4% of the class",
        "4": "Next 10% of the class",
        "3": "Next 20% of the class",
        "2": "Next 25% of the class",
        "1": "Everyone else who cleared the data minimum",
    }
    stars = []
    for star in ("5", "4", "3", "2", "1"):
        stars.append({
            "stars": int(star),
            "label": f"{star}-star",
            "band": descriptions[star],
            "floor": floors[star],
        })
    published = sum(len(c["athletes"]) for c in classes)
    unknown = next((len(c["athletes"]) for c in classes if c["year"] is None), 0)
    not_ranked = sum(1 for c in classes for a in c["athletes"] if a["stars"] == "NR")
    return {
        "updated": time.strftime("%Y-%m-%d"),
        "coverage": {
            "summary": (
                "Level 10 coverage is the full field at USA Gymnastics Women's Development "
                "Program National Championships for 2023, 2024, 2025, and 2026 (about 690 "
                "gymnasts a year). It is not every Level 10 in the country: gymnasts who "
                "did not reach Nationals are not listed. Elite coverage is U.S. Championships, "
                "U.S. Classic, and Winter Cup over those same seasons. A result file is used "
                "only when its header matches the meet year and a Level 10 or Elite field. "
                "Several American Classic and qualifier files on the event pages did not, so "
                "they are not included. Gymnasts need a 2025 or 2026 result to be listed; "
                "older seasons are history for those gymnasts. Class year is the recruiting "
                "class on the College Gym News database, which currently publishes classes "
                "through 2028. Anyone without a class there is under Unknown class, "
                "including most gymnasts in the classes of 2029 and later. Classes of 2026 "
                "and earlier are left off. So is anyone already on a current NCAA Division I "
                "roster, or whose latest club in these results is a Division I program."
            ),
            "seasons_in_the_file": [2023, 2024, 2025, 2026],
            "meets": meets,
            "sources": [
                {"name": "USA Gymnastics event results", "url": "https://usagym.org/results/"},
                {"name": "College Gym News recruit database (class year only)", "url": "https://collegegymnews.com/commits-by-school/"},
            ],
            "athletes_published": published,
            "class_unknown": unknown,
            "not_ranked": not_ranked,
            "omitted_college_or_older_class": omitted,
        },
        "method": {
            "minimum": "A gymnast needs at least one meet with a complete four-event all-around. Otherwise she is Not Ranked.",
            "weights": weights,
            "stars": stars,
            "star_note": "Stars are assigned inside the class, then lowered when the Recruit Score is under that star's floor. The floors keep a small or weaker class from filling the top bands.",
            "class_year_note": "Class year is the recruiting class College Gym News publishes, which is usually the high school graduating class. When they move a gymnast for a deferral, this board follows that published class. It is not taken from a score.",
        },
        "classes": classes,
    }


def assert_public_safe(payload):
    banned = {"vt", "ub", "bb", "fx", "aa", "composite", "score", "club", "meet", "average", "placement"}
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
    for cls in payload["classes"]:
        for athlete in cls["athletes"]:
            extra = set(athlete) - {"rank", "name", "stars"}
            if extra:
                raise SystemExit(f"athlete has extra fields: {extra}")


def tier_counts(classes):
    out = {}
    for cls in classes:
        counts = {5: 0, 4: 0, 3: 0, 2: 0, 1: 0, "NR": 0}
        for athlete in cls["athletes"]:
            counts[athlete["stars"]] = counts.get(athlete["stars"], 0) + 1
        out[cls["label"]] = counts
    return out


def main():
    config = load_json(HERE / "config.json")
    weight_sum = round(sum(config["weights"].values()), 6)
    if abs(weight_sum - 1) > 1e-6:
        raise SystemExit(f"weights sum to {weight_sum}, not 1")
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
    classes, omitted = public_board(scored, config, exact)
    payload = build_public(classes, config, meets, scored, omitted)
    assert_public_safe(payload)
    PUBLIC.parent.mkdir(parents=True, exist_ok=True)
    PUBLIC.write_text(json.dumps(payload, indent=2) + "\n")
    summary = {
        "performances": len(perfs),
        "l10_nationals_gymnasts": l10_counts,
        "elite_gymnasts": len({name_key(p["name"]) for p in perfs if p["level"] == "Elite"}),
        "composite": composite_summary(scored),
        "tiers": tier_counts(classes),
        "omitted": omitted,
        "top": {
            cls["label"]: [a["name"] for a in cls["athletes"] if a["rank"] is not None][:10]
            for cls in classes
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
