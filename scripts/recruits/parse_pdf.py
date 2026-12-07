"""Turn USA Gymnastics ProScore result text into performances.

pdftotext -layout output is the input. Nothing here is published.
"""

import re

from names import display_name, split_club_state

_SCORE = r"\d+\.\d+"
_L10_LINE = re.compile(
    rf"^\s*(\d+T?)\s+(\d+)\s+(.+?)\s{{2,}}((?:{_SCORE}\s+){{4}}{_SCORE})\s*$"
)
_ELITE_LINE = re.compile(r"^\s*(\d+T?)\s+(\d+)\s+(.+?)\s{2,}(.*)$")
_FINAL_SCORES = re.compile(rf"Final:\s+((?:{_SCORE}\s+){{4}}{_SCORE})")
_YEAR = re.compile(r"\b(20[2-3][0-9])\b")


def _nums(blob):
    return [float(x) for x in re.findall(_SCORE, blob)]


def _place(token):
    m = re.match(r"(\d+)", token or "")
    return int(m.group(1)) if m else None


def _events(scores):
    """Return vt, ub, bb, fx, aa. A zero is a scratch, not a score. AA is kept only when all four events count."""
    if len(scores) < 5:
        return None
    events = []
    for value in scores[:4]:
        if value <= 0:
            events.append(None)
        else:
            events.append(round(value, 3))
    aa = None
    if all(v is not None for v in events):
        aa = round(sum(events), 3)
    return events[0], events[1], events[2], events[3], aa


def header_info(text):
    head = "\n".join(text.splitlines()[:25])
    years = [int(y) for y in _YEAR.findall(head)]
    level = None
    if re.search(r"Women\s*/\s*10\b", head):
        level = "L10"
    elif re.search(r"Women\s*/\s*(JR|SR)\b", head):
        level = "Elite"
    elif re.search(r"\bHopes\b", head, re.I):
        level = "Hopes"
    division = None
    div = re.search(r"Women\s*/\s*(10|JR|SR)\s*/\s*([A-Za-z0-9 \-]+)", head)
    if div:
        division = re.sub(r"\s+", " ", div.group(2)).strip()
    return {"years": years, "level": level, "division": division, "head": head}


def _gym_from_block(lines):
    for line in lines:
        stripped = line.strip()
        if not stripped:
            continue
        if stripped.startswith(("D/E:", "ND:", "Final:", "Place:", "Prelims", "Finals", "Combined")):
            continue
        if re.match(r"^\d", stripped):
            continue
        # Club lines are indented and do not carry the score columns we already consumed.
        club = re.split(r"\s{2,}", stripped)[0].strip()
        if club and re.search(r"[A-Za-z]", club):
            return club
    return ""


def parse_l10(text, meta):
    """One row per gymnast. Five score columns are vault, bars, beam, floor, all-around."""
    perfs = []
    lines = text.splitlines()
    i = 0
    while i < len(lines):
        match = _L10_LINE.match(lines[i])
        if not match:
            i += 1
            continue
        place = _place(match.group(1))
        name = display_name(match.group(3))
        parsed = _events(_nums(match.group(4)))
        i += 1
        while i < len(lines) and not lines[i].strip():
            i += 1
        club_line = ""
        if i < len(lines) and not _L10_LINE.match(lines[i]):
            club_line = lines[i]
            i += 1
        club_raw = re.split(r"\s{2,}", club_line.strip())[0] if club_line.strip() else ""
        club, state = split_club_state(club_raw)
        if not parsed or not name:
            continue
        vt, ub, bb, fx, aa = parsed
        perfs.append(_perf(meta, name, club, state, place, vt, ub, bb, fx, aa, day="session"))
    return perfs


def parse_elite(text, meta):
    """One-day meets, or a Day 2 file that also reprints prelims (day 1) and finals (day 2)."""
    lines = text.splitlines()
    starts = []
    for i, line in enumerate(lines):
        if _ELITE_LINE.match(line) and not line.strip().startswith("Rank"):
            starts.append(i)
    perfs = []
    multi = "Prelims" in text and "Combined Total" in text
    for n, start in enumerate(starts):
        end = starts[n + 1] if n + 1 < len(starts) else len(lines)
        block = lines[start:end]
        match = _ELITE_LINE.match(block[0])
        name = display_name(match.group(3))
        # Reject a column header that slipped through.
        if not name or name.lower().startswith("name"):
            continue
        place = _place(match.group(1))
        club, state = split_club_state(_gym_from_block(block[1:]))
        finals = []
        for line in block:
            found = _FINAL_SCORES.search(line)
            if found:
                finals.append(_events(_nums(found.group(1))))
        if not finals:
            continue
        if multi and len(finals) >= 2:
            days = ("prelim", "final")
            for day, parsed in zip(days, finals[:2]):
                if not parsed:
                    continue
                vt, ub, bb, fx, aa = parsed
                perfs.append(_perf(meta, name, club, state, place, vt, ub, bb, fx, aa, day=day))
        else:
            parsed = finals[-1]
            if not parsed:
                continue
            vt, ub, bb, fx, aa = parsed
            perfs.append(_perf(meta, name, club, state, place, vt, ub, bb, fx, aa, day="single"))
    return perfs


def _perf(meta, name, club, state, place, vt, ub, bb, fx, aa, day):
    return {
        "name": name,
        "club": club,
        "state": state,
        "place": place,
        "vt": vt,
        "ub": ub,
        "bb": bb,
        "fx": fx,
        "aa": aa,
        "day": day,
        "meet": meta["meet"],
        "meet_id": meta["meet_id"],
        "year": meta["year"],
        "level": meta["level"],
        "division": meta.get("division") or "",
        "kind": meta["kind"],
        "source": meta["source"],
    }


def parse_result_text(text, meta):
    """meta needs meet, meet_id, year, kind, source. Level and division are filled from the file header when missing."""
    info = header_info(text)
    if meta["year"] not in info["years"]:
        return [], "year-mismatch"
    if info["level"] in (None, "Hopes"):
        return [], "skipped-level"
    full = dict(meta)
    full["level"] = info["level"]
    full["division"] = info["division"] or ""
    if info["level"] == "L10":
        perfs = parse_l10(text, full)
    else:
        perfs = parse_elite(text, full)
    if not perfs:
        return [], "no-rows"
    return perfs, "ok"
