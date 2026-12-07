"""Turn USA Gymnastics ProScore result text into performances.

pdftotext -layout output is the input. Nothing here is published.
"""

import re

from names import display_name, split_club_state

_SCORE = r"\d+\.\d+"
_SCORE_TOK = re.compile(rf"^{_SCORE}$")
_RANK_TOK = re.compile(r"^\d+T?$")
_BIB_TOK = re.compile(r"^\d+$")
_ELITE_START = re.compile(r"^\s*\d+T?\s+\d+\s+\S")
_FINAL_SCORES = re.compile(rf"Final:\s+((?:{_SCORE}\s+){{4}}{_SCORE})")
_YEAR = re.compile(r"\b(20[2-3][0-9])\b")


def _cols(line):
    """ProScore columns are separated by two or more spaces. Words inside a name or club stay single-spaced."""
    return [part for part in re.split(r"\s{2,}", (line or "").strip()) if part]


def _is_result_row(cols):
    if not cols or not _RANK_TOK.match(cols[0]):
        return False
    if len(cols) >= 3 and _BIB_TOK.match(cols[1]) and re.search(r"[A-Za-z]", cols[2]):
        return True
    # Some sessions print the bib and name in one column: "1236 Shea Orlando".
    return len(cols) >= 2 and bool(re.match(r"\d+\s+[A-Za-z]", cols[1]))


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


def _name_and_inline_club(cols):
    """Name is its own column. A club column, when present, sits before the scores.

    Hyphenated names and two-word surnames stay in the name column because they
    are single-spaced. 'Jr' stays on the name. A state code stays on the club.
    """
    if _BIB_TOK.match(cols[1]):
        name = cols[2]
        rest = cols[3:]
    else:
        name = re.match(r"\d+\s+(.+)$", cols[1]).group(1)
        rest = cols[2:]
    name = display_name(name)
    name = re.split(r"\bD/E:|\bPrelims\b|\bFinal:", name, maxsplit=1)[0].strip()
    club_raw = ""
    if rest and not _SCORE_TOK.match(rest[0]) and not rest[0].startswith(("D/E:", "Prelims", "Final:")):
        club_raw = rest[0]
        rest = rest[1:]
    scores = [float(part) for part in rest if _SCORE_TOK.match(part)]
    return name, club_raw, scores


def parse_l10(text, meta):
    """One row per gymnast. Five score columns are vault, bars, beam, floor, all-around."""
    perfs = []
    lines = text.splitlines()
    i = 0
    while i < len(lines):
        cols = _cols(lines[i])
        if not _is_result_row(cols):
            i += 1
            continue
        place = _place(cols[0])
        name, club_raw, scores = _name_and_inline_club(cols)
        parsed = _events(scores)
        i += 1
        if not club_raw:
            while i < len(lines) and not lines[i].strip():
                i += 1
            if i < len(lines) and not _is_result_row(_cols(lines[i])):
                club_cols = _cols(lines[i])
                club_raw = club_cols[0] if club_cols else ""
                i += 1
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
        if _ELITE_START.match(line) and _is_result_row(_cols(line)) and not line.strip().startswith("Rank"):
            starts.append(i)
    perfs = []
    multi = "Prelims" in text and "Combined Total" in text
    for n, start in enumerate(starts):
        end = starts[n + 1] if n + 1 < len(starts) else len(lines)
        block = lines[start:end]
        cols = _cols(block[0])
        name, _inline_club, _scores = _name_and_inline_club(cols)
        # Reject a column header that slipped through.
        if not name or name.lower().startswith("name"):
            continue
        place = _place(cols[0])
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
