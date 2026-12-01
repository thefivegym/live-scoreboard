// Small America/Chicago date helpers (no dependencies; DST-safe via Intl).

const partsCache = new Map();
function fmt(timeZone) {
  if (!partsCache.has(timeZone)) {
    partsCache.set(timeZone, new Intl.DateTimeFormat('en-US', {
      timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit',
    }));
  }
  return partsCache.get(timeZone);
}

function zonedParts(ms, timeZone) {
  const out = {};
  for (const p of fmt(timeZone).formatToParts(new Date(ms))) out[p.type] = p.value;
  return out;
}

// Offset (ms) of timeZone from UTC at instant ms.
function offsetAt(ms, timeZone) {
  const p = zonedParts(ms, timeZone);
  const asUtc = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second);
  return asUtc - Math.floor(ms / 1000) * 1000;
}

// 'YYYY-MM-DD' + 'HH:MM' wall time in timeZone -> ISO UTC string.
export function zonedToUtcIso(date, time, timeZone = 'America/Chicago') {
  const [y, m, d] = date.split('-').map(Number);
  const [hh, mm] = time.split(':').map(Number);
  const guess = Date.UTC(y, m - 1, d, hh, mm);
  let ms = guess - offsetAt(guess, timeZone);
  ms = guess - offsetAt(ms, timeZone);
  return new Date(ms).toISOString();
}

// Calendar date (YYYY-MM-DD) of an instant in timeZone.
export function zonedDate(msOrIso, timeZone = 'America/Chicago') {
  const ms = typeof msOrIso === 'number' ? msOrIso : Date.parse(msOrIso);
  const p = zonedParts(ms, timeZone);
  return `${p.year}-${p.month}-${p.day}`;
}

export function addDays(date, n) {
  const t = Date.parse(`${date}T12:00:00Z`) + n * 86400000;
  return new Date(t).toISOString().slice(0, 10);
}

export function weekday(date) {
  return new Date(`${date}T12:00:00Z`).getUTCDay();
}

// The Friday a meet date belongs to for Pick'em weeks (Thu..Sun -> that weekend,
// Mon..Wed -> the coming weekend).
export function fridayFor(date) {
  const shift = { 0: -2, 1: 4, 2: 3, 3: 2, 4: 1, 5: 0, 6: -1 }[weekday(date)];
  return addDays(date, shift);
}

export function seasonFor(date) {
  const [y, m] = date.split('-').map(Number);
  return m >= 9 ? y + 1 : y;
}
