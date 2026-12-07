"""Name and club keys. Used to join meet results to a published class year."""

import re
import unicodedata

_SUFFIX = re.compile(r"\b(jr|sr|ii|iii|iv)\b")


def name_key(value):
    """Spaceless, accent-folded key so 'El Mammann' and 'Elmammann' join."""
    text = (value or "").replace("’", "'").replace("`", "'")
    text = unicodedata.normalize("NFKD", text)
    text = "".join(ch for ch in text if not unicodedata.combining(ch))
    text = text.lower().replace("'", "")
    text = re.sub(r"[^a-z\s]", " ", text)
    text = _SUFFIX.sub(" ", text)
    text = re.sub(r"\s+", "", text)
    return text


def display_name(value):
    text = re.sub(r"\s+", " ", (value or "").strip())
    text = re.sub(r"^\*\s*", "", text)
    return text


def peel_known_club(name, clubs):
    """Drop a club and state that were printed in the same column as the name.

    The club must already be known from a row where the club had its own column.
    At least two name words stay, so a two-word surname is not treated as a club.
    """
    text = display_name(name)
    tokens = text.split()
    if len(tokens) < 3:
        return text, None, None
    known = {c.strip().lower() for c in clubs if c and c.strip()}
    state = None
    body = tokens
    if tokens[-1] in US_STATES:
        state = tokens[-1]
        body = tokens[:-1]
    if len(body) < 3:
        return text, None, None
    best = None
    # Leave at least two words for the gymnast, so a two-word surname can stay.
    for start in range(2, len(body)):
        suffix = " ".join(body[start:])
        if suffix.lower() in known and (best is None or len(suffix) > len(best[0])):
            best = (suffix, start)
    if not best:
        return text, None, None
    suffix, start = best
    return " ".join(body[:start]), suffix, state


def club_tokens(value):
    text = (value or "").lower()
    text = re.sub(r"\([^)]*\)", " ", text)
    text = re.sub(r"[^a-z\s]", " ", text)
    stop = {
        "gymnastics", "gymnastic", "gym", "academy", "club", "center", "centre",
        "the", "of", "and", "inc", "llc", "training", "school", "usa", "us",
        "team", "sports", "athletic", "athletics",
    }
    out = []
    for token in text.split():
        if len(token) < 4 or token in stop:
            continue
        out.append(token)
    return out


US_STATES = {
    "AL", "AK", "AZ", "AR", "CA", "CO", "CT", "DE", "FL", "GA", "HI", "IA", "ID",
    "IL", "IN", "KS", "KY", "LA", "MA", "MD", "ME", "MI", "MN", "MO", "MS", "MT",
    "NC", "ND", "NE", "NH", "NJ", "NM", "NV", "NY", "OH", "OK", "OR", "PA", "RI",
    "SC", "SD", "TN", "TX", "UT", "VA", "VT", "WA", "WI", "WV", "WY", "DC",
}


def split_club_state(raw):
    text = re.sub(r"\s+", " ", (raw or "").strip())
    if not text:
        return "", None
    parts = text.split(" ")
    if len(parts) >= 2 and parts[-1] in US_STATES:
        return " ".join(parts[:-1]), parts[-1]
    return text, None
