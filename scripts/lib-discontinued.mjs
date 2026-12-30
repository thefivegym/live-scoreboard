// Iowa State discontinued women's gymnastics on March 3, 2026.
// https://cyclones.com/news/2026/3/3/gymnastics-iowa-state-to-reimagine-womens-sports-lineup
// Seasons through 2026 remain historical records.
export const HISTORICAL_IOWA_STATE = {
  name: 'Iowa State', tid: 30, conference: 'Big 12', slug: 'iowa-state',
  abbr: 'ISU', color: '#C8102E', color2: '#F1BE48',
};

export function isIowaState(value) {
  if (value && typeof value === 'object') {
    return Number(value.tid) === 30 || isIowaState(value.name || value.team || value.slug || '');
  }
  const s = String(value ?? '').toLowerCase().replace(/[._-]+/g, ' ').replace(/\s+/g, ' ').trim();
  return /^(iowa state|iowa st|iowa state university|iowa state cyclones|isu|university of iowa state)( university)?$/.test(s);
}

export const isDiscontinued = (value, season) => Number(season) >= 2027 && isIowaState(value);

// Remove discontinued participants from 2027+ meets. Discard a dual meet if
// fewer than two competitors remain; keep other teams in multi-team meets.
export function removeDiscontinuedFromMeets(meets, season) {
  if (Number(season) < 2027) return meets;
  const out = [];
  for (const m of meets || []) {
    const affected = ['home', 'away', 'd1_teams'].some(k => (m[k] || []).some(isIowaState));
    if (!affected) { out.push(m); continue; }
    const next = { ...m };
    for (const k of ['home', 'away', 'd1_teams']) {
      if (Array.isArray(m[k])) next[k] = m[k].filter(t => !isIowaState(t));
    }
    const remaining = new Set([...(next.home || []), ...(next.away || []), ...(next.d1_teams || [])].filter(Boolean));
    const drop = remaining.size < 2 || !(next.d1_teams || []).length;
    console.log(`  ${drop ? 'dropped meet' : 'removed Iowa State from meet'}: ${m.id} ${m.date}`);
    if (drop) continue;
    if (typeof next.desc === 'string' && /iowa[ _.-]*st(?:ate)?\b|\bISU\b/i.test(next.desc)) next.desc = '';
    if (Array.isArray(next.sources)) next.sources = next.sources.filter(s => !/cyclones\.com|iowa-state/i.test(String(s)));
    out.push(next);
  }
  return out;
}

export function removeDiscontinuedRankings(seasons) {
  for (const [year, block] of Object.entries(seasons || {})) {
    if (Number(year) < 2027 || !block) continue;
    const clean = list => {
      if (!list) return;
      for (const k of ['teams', 'also_receiving']) {
        if (Array.isArray(list[k])) list[k] = list[k].filter(t => !isIowaState(t));
      }
    };
    clean(block.preseason);
    clean(block.current);
    clean(block.final);
    for (const w of block.weeks || []) clean(w);
  }
  return seasons;
}
