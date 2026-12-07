"""Recruit Score and per-class stars.

Inputs are performances already parsed from official results. The only values
this module is allowed to hand back for the website are rank, name, and stars.
"""

import math
from collections import defaultdict

from names import club_tokens, name_key


def percentile(value, population):
    """0-100. Midpoint rank so a tie sits in the middle of its group."""
    if value is None or not population:
        return None
    below = 0
    equal = 0
    for item in population:
        if item < value:
            below += 1
        elif item == value:
            equal += 1
    return 100.0 * (below + 0.5 * equal) / len(population)


def _mean(values):
    vals = [v for v in values if v is not None]
    if not vals:
        return None
    return sum(vals) / len(vals)


def _stdev(values):
    vals = [v for v in values if v is not None]
    if len(vals) < 2:
        return None
    mu = sum(vals) / len(vals)
    var = sum((v - mu) ** 2 for v in vals) / (len(vals) - 1)
    return math.sqrt(var)


def _cap(value, scale):
    if scale <= 0:
        return 0.0
    return max(0.0, min(100.0, 100.0 * value / scale))


def _half_life_weight(year, current, half_life):
    if half_life <= 0:
        return 1.0
    return 0.5 ** ((current - year) / half_life)


def _group_people(perfs):
    """One person per name, unless the same meet lists that name for two clubs."""
    by_name = defaultdict(list)
    for perf in perfs:
        key = name_key(perf["name"])
        if not key:
            continue
        by_name[key].append(perf)
    people = []
    for key, rows in by_name.items():
        by_meet = defaultdict(set)
        for row in rows:
            by_meet[row["meet_id"]].add((row.get("club") or "").lower())
        conflict = any(len(clubs) > 1 for clubs in by_meet.values())
        if not conflict:
            people.append({"key": key, "rows": rows})
            continue
        by_club = defaultdict(list)
        for row in rows:
            by_club[(row.get("club") or "").lower()].append(row)
        for club, club_rows in by_club.items():
            people.append({"key": key + "|" + club, "rows": club_rows})
    return people


def _best_name(rows):
    # Prefer the longest spelling; ProScore does not abbreviate given names.
    return max((r["name"] for r in rows), key=len)


def _latest_club_tokens(rows):
    rows = sorted(rows, key=lambda r: (r["year"], r["meet_id"]))
    for row in reversed(rows):
        tokens = club_tokens(row.get("club") or "")
        if tokens:
            return tokens
    return []


def attach_class_years(people, class_rows):
    """class_rows are {name, class, club} from College Gym News. No scores."""
    index = defaultdict(list)
    for row in class_rows:
        key = name_key(row.get("name") or "")
        if not key:
            continue
        try:
            year = int(row["class"])
        except (TypeError, ValueError):
            continue
        index[key].append({
            "class": year,
            "tokens": club_tokens(row.get("club") or ""),
        })
    for person in people:
        # key may be "name|club" when a meet listed two gymnasts.
        base = person["key"].split("|", 1)[0]
        cands = index.get(base) or []
        person["class_year"] = _pick_class(cands, _latest_club_tokens(person["rows"]))
        person["class_source"] = "collegegymnews" if person["class_year"] else None


def _pick_class(cands, tokens):
    if not cands:
        return None
    classes = {c["class"] for c in cands}
    if len(cands) == 1 or len(classes) == 1 and len(cands) == len(classes):
        # One published gymnast, or several rows that all name the same class.
        if len(classes) == 1:
            return next(iter(classes))
    if tokens:
        matched = [c for c in cands if set(tokens) & set(c["tokens"])]
        matched_classes = {c["class"] for c in matched}
        if len(matched_classes) == 1:
            return next(iter(matched_classes))
    if len(classes) == 1:
        return next(iter(classes))
    return None


def _season_value(by_year, year, field):
    rows = [r for r in by_year.get(year, []) if r.get(field) is not None]
    if not rows:
        return None
    return _mean([r[field] for r in rows])


def build_distributions(perfs):
    """Season averages, one observation per gymnast, so one busy schedule does not swamp the scale."""
    people = _group_people(perfs)
    dist = defaultdict(list)
    for person in people:
        by_year = defaultdict(list)
        for row in person["rows"]:
            by_year[row["year"]].append(row)
        for year, rows in by_year.items():
            level = _level_for_rows(rows)
            aa = _mean([r["aa"] for r in rows if r.get("aa") is not None])
            if aa is not None:
                dist[("aa", level, year)].append(aa)
            high = max((r["aa"] for r in rows if r.get("aa") is not None), default=None)
            if high is not None:
                dist[("high", level, year)].append(high)
            for event in ("vt", "ub", "bb", "fx"):
                avg = _mean([r[event] for r in rows if r.get(event) is not None])
                if avg is not None:
                    dist[(event, level, year)].append(avg)
            std = _stdev([r["aa"] for r in rows if r.get("aa") is not None])
            if std is not None:
                dist[("std", level, year)].append(std)
    return dist


def _level_for_rows(rows):
    if any(r["level"] == "Elite" for r in rows):
        return "Elite"
    return "L10"


def _weighted(items, current, half_life):
    """items: list of (year, value)."""
    num = 0.0
    den = 0.0
    for year, value in items:
        if value is None:
            continue
        w = _half_life_weight(year, current, half_life)
        num += w * value
        den += w
    if den == 0:
        return None
    return num / den


def _college_club(club, college_keys):
    key = name_key(club or "")
    return bool(key) and key in college_keys


# First names that show up both ways on meet files and college rosters.
# Applied only when a single current Division I gymnast has that last name.
_FIRST = {
    "maddy": "madelyn",
    "maddie": "madelyn",
    "madelyn": "madelyn",
    "madeline": "madelyn",
}


def _first_key(value):
    key = name_key(value)
    return _FIRST.get(key, key)


def _roster_hit(name, roster_exact, roster_last):
    key = name_key(name)
    if key in roster_exact:
        return True
    parts = [p for p in (name or "").split() if p]
    if len(parts) < 2:
        return False
    last = name_key(parts[-1])
    first = _first_key(parts[0])
    cands = roster_last.get(last) or []
    # Only when one current college gymnast has that last name, so "Lee" does not collapse.
    if len(cands) != 1:
        return False
    other = _first_key(cands[0])
    if not first or not other:
        return False
    if first == other:
        return True
    short, long = (first, other) if len(first) <= len(other) else (other, first)
    return len(short) >= 4 and long.startswith(short)


def score_people(perfs, config, class_rows, roster_exact=None, roster_last=None, college_keys=None):
    dist = build_distributions(perfs)
    people = _group_people(perfs)
    attach_class_years(people, class_rows)
    current = int(config["current_season"])
    half = float(config["recency_half_life_years"])
    scales = config["scales"]
    recent = set(config["recent_seasons"])

    scored = []
    for person in people:
        rows = person["rows"]
        years = sorted({r["year"] for r in rows})
        if not (set(years) & recent):
            person["skip"] = "not-recent"
            continue
        by_year = defaultdict(list)
        for row in rows:
            by_year[row["year"]].append(row)

        def season_pct(field):
            items = []
            for year, yrows in by_year.items():
                level = _level_for_rows(yrows)
                if field == "high":
                    raw = max((r["aa"] for r in yrows if r.get("aa") is not None), default=None)
                elif field == "aa":
                    raw = _mean([r["aa"] for r in yrows if r.get("aa") is not None])
                else:
                    raw = _mean([r[field] for r in yrows if r.get(field) is not None])
                items.append((year, percentile(raw, dist[(field, level, year)])))
            return _weighted(items, current, half)

        season_aa = season_pct("aa")
        event_parts = [season_pct(ev) for ev in ("vt", "ub", "bb", "fx")]
        season_events = _mean(event_parts)
        season_high = season_pct("high")

        latest_year = max(years)
        latest_rows = by_year[latest_year]
        latest_level = _level_for_rows(latest_rows)
        std = _stdev([r["aa"] for r in latest_rows if r.get("aa") is not None])
        if std is None:
            consistency = 50.0
        else:
            # Tighter all-around sets rank higher, inside the same level and season.
            popped = percentile(std, dist[("std", latest_level, latest_year)])
            consistency = None if popped is None else 100.0 - popped

        prev_years = [y for y in years if y < latest_year]
        if not prev_years or season_aa is None:
            trend = 50.0
        else:
            prev = max(prev_years)
            prev_rows = by_year[prev]
            prev_level = _level_for_rows(prev_rows)
            prev_raw = _mean([r["aa"] for r in prev_rows if r.get("aa") is not None])
            prev_pct = percentile(prev_raw, dist[("aa", prev_level, prev)])
            latest_raw = _mean([r["aa"] for r in latest_rows if r.get("aa") is not None])
            latest_pct = percentile(latest_raw, dist[("aa", latest_level, latest_year)])
            if prev_pct is None or latest_pct is None:
                trend = 50.0
            else:
                trend = max(0.0, min(100.0, 50.0 + (latest_pct - prev_pct) / 2.0))

        valid_aa = [r for r in rows if r.get("aa") is not None]
        meet_ids = {r["meet_id"] + "|" + r["day"] for r in valid_aa}
        years_at_level = len({r["year"] for r in rows})
        l10_years = sorted({r["year"] for r in rows if r["kind"] == "l10_nationals"})
        champ_years = sorted({r["year"] for r in rows if r["kind"] == "us_champs"})
        if latest_level == "Elite":
            streak = _streak(champ_years)
        else:
            streak = _streak(l10_years)

        placement = _latest_placement(rows)
        if placement is None:
            placement = float(scales["placement_if_no_nationals"])

        elite_years = {r["year"] for r in rows if r["level"] == "Elite"}
        if elite_years & recent:
            elite_bonus = float(scales["elite_bonus_recent"])
        elif elite_years:
            elite_bonus = float(scales["elite_bonus_past"])
        else:
            elite_bonus = 0.0

        parts = {
            "season_aa": season_aa if season_aa is not None else 50.0,
            "season_events": season_events if season_events is not None else 50.0,
            "season_high": season_high if season_high is not None else 50.0,
            "consistency": consistency if consistency is not None else 50.0,
            "trend": trend,
            "years_at_level": _cap(years_at_level, scales["years_for_100"]),
            "meet_count": _cap(len(meet_ids), scales["meets_for_100"]),
            "nationals_streak": _cap(streak, scales["streak_for_100"]),
            "nationals_placement": placement,
            "elite_bonus": elite_bonus,
        }
        weights = config["weights"]
        composite = 0.0
        for key, weight in weights.items():
            composite += float(weight) * float(parts[key])

        eligible = len(meet_ids) >= int(config["min_valid_aa_meets"])
        display = _best_name(rows)
        latest = max(rows, key=lambda r: (r["year"], r["meet_id"]))
        in_college = _roster_hit(display, roster_exact or set(), roster_last or {}) or _college_club(
            latest.get("club"), college_keys or set()
        )
        scored.append({
            "name": display,
            "class_year": person["class_year"],
            "composite": round(composite, 4),
            "eligible": eligible,
            "in_college": in_college,
            "latest_level": latest_level,
            "years": years,
        })
    return scored


def _streak(years):
    if not years:
        return 0
    yset = set(years)
    y = max(yset)
    n = 0
    while y in yset:
        n += 1
        y -= 1
    return n


def _latest_placement(rows):
    """0-100 within the nationals field. Level 10 uses the whole championship, not the session."""
    nationals = [r for r in rows if r["kind"] in ("l10_nationals", "us_champs") and r.get("nationals_place")]
    if not nationals:
        return None
    latest = max(r["year"] for r in nationals)
    pool = [r for r in nationals if r["year"] == latest]
    # One placement per meet. Prefer the record that carries the field size.
    best = min(pool, key=lambda r: r["nationals_place"])
    field = best.get("nationals_field") or 0
    place = best["nationals_place"]
    if field <= 1:
        return 100.0
    # First place is 100. Last place is 0.
    return 100.0 * (field - place) / (field - 1)


def assign_nationals_places(perfs):
    """Fill nationals_place and nationals_field on each performance.

    Level 10: rank the whole Development Program Nationals field by all-around.
    Elite championships: keep the place printed in that division's file, and
    set the field to how many gymnasts were in the file.
    """
    l10 = defaultdict(list)
    champs = defaultdict(list)
    for perf in perfs:
        if perf["kind"] == "l10_nationals" and perf.get("aa") is not None:
            l10[perf["year"]].append(perf)
        elif perf["kind"] == "us_champs":
            champs[(perf["year"], perf.get("division") or "", perf["meet_id"])].append(perf)

    for year, rows in l10.items():
        # One all-around per gymnast (her best, if a file repeated her).
        best = {}
        for row in rows:
            key = (name_key(row["name"]), (row.get("club") or "").lower())
            if key not in best or row["aa"] > best[key]["aa"]:
                best[key] = row
        ordered = sorted(best.values(), key=lambda r: -r["aa"])
        field = len(ordered)
        place = 0
        prev = None
        for i, row in enumerate(ordered, start=1):
            if prev is None or row["aa"] != prev:
                place = i
            prev = row["aa"]
            key = (name_key(row["name"]), (row.get("club") or "").lower())
            for perf in rows:
                if (name_key(perf["name"]), (perf.get("club") or "").lower()) == key:
                    perf["nationals_place"] = place
                    perf["nationals_field"] = field

    for _key, rows in champs.items():
        # File place is the combined rank. Field is distinct names.
        names = {}
        for row in rows:
            if row.get("place"):
                names[name_key(row["name"])] = row["place"]
        field = len(names) or len(rows)
        for row in rows:
            if row.get("place"):
                row["nationals_place"] = row["place"]
                row["nationals_field"] = field
    return perfs


def assign_stars(group, config):
    """group is a list of scored athlete dicts. Mutates stars and rank."""
    bands = config["stars"]["cumulative_from_top"]
    floors = {int(k): float(v) for k, v in config["stars"]["floors"].items()}
    order = sorted((5, 4, 3, 2, 1), reverse=True)
    eligible = [a for a in group if a["eligible"]]
    eligible.sort(key=lambda a: (-a["composite"], a["name"]))
    n = len(eligible)
    i = 0
    while i < n:
        j = i + 1
        while j < n and eligible[j]["composite"] == eligible[i]["composite"]:
            j += 1
        frac = (i / n) if n else 1
        star = 1
        for candidate in order:
            if frac < float(bands[str(candidate)]):
                star = candidate
                break
        while star > 1 and eligible[i]["composite"] < floors[star]:
            star -= 1
        for a in eligible[i:j]:
            a["stars"] = star
            a["rank"] = i + 1
        i = j
    for a in group:
        if not a["eligible"]:
            a["stars"] = "NR"
            a["rank"] = None
    return group


def public_board(scored, config, roster_keys):
    """One board. College gymnasts and graduating classes before the cutoff are left off.

    A missing class year does not keep someone off the board. Stars are assigned once, across everyone who remains.
    """
    minimum = int(config["include_class_years_from"])
    kept = []
    omitted = 0
    for athlete in scored:
        if athlete.get("in_college") or name_key(athlete["name"]) in roster_keys:
            omitted += 1
            continue
        year = athlete["class_year"]
        if year is not None and year < minimum:
            omitted += 1
            continue
        kept.append(athlete)
    assign_stars(kept, config)
    ranked = [a for a in kept if a["rank"] is not None]
    unranked = [a for a in kept if a["rank"] is None]
    ranked.sort(key=lambda a: (a["rank"], a["name"]))
    unranked.sort(key=lambda a: a["name"])
    public = [{"rank": a["rank"], "name": a["name"], "stars": a["stars"]} for a in ranked + unranked]
    return public, omitted


def composite_summary(scored):
    vals = sorted(a["composite"] for a in scored if a["eligible"])
    if not vals:
        return {}
    def q(p):
        idx = min(len(vals) - 1, max(0, int(round((len(vals) - 1) * p))))
        return round(vals[idx], 2)
    return {"n": len(vals), "min": vals[0], "p25": q(0.25), "p50": q(0.50), "p75": q(0.75), "p90": q(0.90), "max": vals[-1]}


# ---------------------------------------------------------------------------
# Event boards (Dec 7, 2026): Vault, Bars, Beam, Floor.
#
# Each event board ranks gymnasts on that one event, with the same building
# blocks as the All-Around board and the same per-level, per-season percentile
# approach. A gymnast is on an event board when she has at least one valid
# score on that event in a recent season, so a specialist who never posted a
# complete four-event all-around still shows up on the events she competed.
# The All-Around board (score_people / public_board) is not changed.
# ---------------------------------------------------------------------------

EVENT_BOARDS = (("vt", "vault"), ("ub", "bars"), ("bb", "beam"), ("fx", "floor_exercise"))
_NATIONALS_KINDS = ("l10_nationals", "us_champs")


def _season_levels(person):
    by_year = defaultdict(list)
    for row in person["rows"]:
        by_year[row["year"]].append(row)
    return {year: _level_for_rows(rows) for year, rows in by_year.items()}


def build_event_distributions(people):
    """One observation per gymnast per season: her event-season average, her event-season high,
    and (with two or more scores) the spread of her event scores."""
    dist = defaultdict(list)
    for person in people:
        levels = _season_levels(person)
        by_year = defaultdict(list)
        for row in person["rows"]:
            by_year[row["year"]].append(row)
        for year, rows in by_year.items():
            level = levels[year]
            for event, _label in EVENT_BOARDS:
                scores = [r[event] for r in rows if r.get(event) is not None]
                if not scores:
                    continue
                dist[(event, level, year)].append(_mean(scores))
                dist[(event + "_high", level, year)].append(max(scores))
                std = _stdev(scores)
                if std is not None:
                    dist[(event + "_std", level, year)].append(std)
    return dist


def nationals_event_placements(people, event):
    """{(person index, year): 0-100} for that event within the nationals field.

    Level 10: the whole Development Program Nationals field. Elite: within the
    division at the U.S. championships. A gymnast's nationals event score is her
    average on that event across the days of that championship. First is 100,
    last is 0, ties share a place (competition ranking).
    """
    groups = defaultdict(lambda: defaultdict(list))
    for idx, person in enumerate(people):
        for row in person["rows"]:
            if row["kind"] not in _NATIONALS_KINDS or row.get(event) is None:
                continue
            if row["kind"] == "l10_nationals":
                key = ("l10", row["year"])
            else:
                key = ("champs", row["year"], row.get("division") or "")
            groups[key][idx].append(row[event])
    out = {}
    for key, members in groups.items():
        year = key[1]
        values = {idx: _mean(scores) for idx, scores in members.items()}
        ordered = sorted(values.items(), key=lambda kv: -kv[1])
        field = len(ordered)
        place = 0
        prev = None
        for i, (idx, value) in enumerate(ordered, start=1):
            if prev is None or value != prev:
                place = i
            prev = value
            pct = 100.0 if field <= 1 else 100.0 * (field - place) / (field - 1)
            slot = (idx, year)
            out[slot] = max(out[slot], pct) if slot in out else pct
    return out


def score_event(people, event, config, dist, placements, roster_exact=None, roster_last=None, college_keys=None):
    """Score every gymnast who has a score on this event in a recent season."""
    current = int(config["current_season"])
    half = float(config["recency_half_life_years"])
    scales = config["scales"]
    recent = set(config["recent_seasons"])
    weights = config["event_weights"]
    scored = []
    for idx, person in enumerate(people):
        rows = [r for r in person["rows"] if r.get(event) is not None]
        if not rows:
            continue
        years = sorted({r["year"] for r in rows})
        if not (set(years) & recent):
            continue
        by_year = defaultdict(list)
        for row in rows:
            by_year[row["year"]].append(row)
        levels = _season_levels(person)

        avg_items = []
        high_items = []
        for year, yrows in by_year.items():
            scores = [r[event] for r in yrows]
            level = levels[year]
            avg_items.append((year, percentile(_mean(scores), dist[(event, level, year)])))
            high_items.append((year, percentile(max(scores), dist[(event + "_high", level, year)])))
        event_average = _weighted(avg_items, current, half)
        event_high = _weighted(high_items, current, half)

        latest = max(years)
        latest_scores = [r[event] for r in by_year[latest]]
        std = _stdev(latest_scores)
        consistency = 50.0
        if std is not None:
            popped = percentile(std, dist[(event + "_std", levels[latest], latest)])
            if popped is not None:
                consistency = 100.0 - popped

        trend = 50.0
        prev_years = [y for y in years if y < latest]
        if prev_years:
            prev = max(prev_years)
            prev_pct = percentile(_mean([r[event] for r in by_year[prev]]), dist[(event, levels[prev], prev)])
            latest_pct = percentile(_mean(latest_scores), dist[(event, levels[latest], latest)])
            if prev_pct is not None and latest_pct is not None:
                trend = max(0.0, min(100.0, 50.0 + (latest_pct - prev_pct) / 2.0))

        meets = {r["meet_id"] + "|" + r["day"] for r in rows}
        latest_level = levels[latest]
        l10_years = sorted({r["year"] for r in rows if r["kind"] == "l10_nationals"})
        champ_years = sorted({r["year"] for r in rows if r["kind"] == "us_champs"})
        streak = _streak(champ_years) if latest_level == "Elite" else _streak(l10_years)

        nat_years = sorted({r["year"] for r in rows if r["kind"] in _NATIONALS_KINDS})
        placement = placements.get((idx, max(nat_years))) if nat_years else None
        if placement is None:
            placement = float(scales["placement_if_no_nationals"])

        elite_years = {r["year"] for r in rows if r["level"] == "Elite"}
        if elite_years & recent:
            elite_bonus = float(scales["elite_bonus_recent"])
        elif elite_years:
            elite_bonus = float(scales["elite_bonus_past"])
        else:
            elite_bonus = 0.0

        parts = {
            "event_season_average": event_average if event_average is not None else 50.0,
            "event_season_high": event_high if event_high is not None else 50.0,
            "event_consistency": consistency,
            "event_trend": trend,
            "years_on_event": _cap(len(years), scales["years_for_100"]),
            "meets_on_event": _cap(len(meets), scales["meets_for_100"]),
            "nationals_streak": _cap(streak, scales["streak_for_100"]),
            "nationals_event_placement": placement,
            "elite_bonus": elite_bonus,
        }
        composite = sum(float(weights[k]) * float(parts[k]) for k in weights)

        display = _best_name(person["rows"])
        latest_row = max(person["rows"], key=lambda r: (r["year"], r["meet_id"]))
        in_college = _roster_hit(display, roster_exact or set(), roster_last or {}) or _college_club(
            latest_row.get("club"), college_keys or set()
        )
        scored.append({
            "name": display,
            "class_year": person["class_year"],
            "composite": round(composite, 4),
            "eligible": True,
            "in_college": in_college,
        })
    return scored


def event_boards(perfs, config, class_rows, roster_exact=None, roster_last=None, college_keys=None):
    """{"vault": [...], "bars": [...], "beam": [...], "floor": [...]} of rank, name, stars.

    Same exclusions as the All-Around board (already in college, class year before the cutoff)
    and the same star banding, applied to each event board on its own.
    """
    people = _group_people(perfs)
    attach_class_years(people, class_rows)
    dist = build_event_distributions(people)
    boards = {}
    for event, label in EVENT_BOARDS:
        placements = nationals_event_placements(people, event)
        scored = score_event(people, event, config, dist, placements, roster_exact, roster_last, college_keys)
        public, _omitted = public_board(scored, config, roster_exact or set())
        boards[label] = public
    return boards
