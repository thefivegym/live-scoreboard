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
    return text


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
