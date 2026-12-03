// Branded 1200x630 story card (PNG) for Week in Review pages: used as og:image / twitter:image and shown on the story page.
// No photos: only text from data/recap.json on The Five That Score's navy/gold. Rendered with @resvg/resvg-js
// (prebuilt binary, `npm install --no-save @resvg/resvg-js`, no secrets). Fonts are committed in fonts/card/.
// loadResvg() returns null when the package is missing so the SEO build still works (pages then use the default og-image).
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './lib-recap.mjs';

const W = 1200, H = 630, NAVY = '#14112b', GOLD = '#ffcf4a';
const FONT_FILES = ['Anton-Regular.ttf', 'Inter-Bold.ttf', 'Inter-Medium.ttf'].map(f => path.join(ROOT, 'fonts', 'card', f));
const ANTON = 'Anton', INTER = 'Inter';
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export async function loadResvg() {
  try { return (await import('@resvg/resvg-js')).Resvg; } catch { return null; }
}

export function makeCardRenderer(Resvg) {
  const opts = (extra = {}) => ({ font: { fontFiles: FONT_FILES, loadSystemFonts: false, defaultFontFamily: INTER }, ...extra });
  const memo = new Map();
  // Exact text width via resvg itself (same fonts as the final render).
  function measure(text, family, size, weight = 400, spacing = 0) {
    const k = [text, family, size, weight, spacing].join('|');
    if (memo.has(k)) return memo.get(k);
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="4000" height="400"><text x="0" y="200" font-family="${family}" font-size="${size}" font-weight="${weight}" letter-spacing="${spacing}">${esc(text)}</text></svg>`;
    const bb = new Resvg(svg, opts()).getBBox();
    const w = bb ? bb.width : text.length * size * 0.6;
    memo.set(k, w); return w;
  }
  function wrap(text, family, size, weight, maxW, maxLines, spacing = 0) {
    const words = String(text).split(/\s+/).filter(Boolean), lines = [];
    let cur = '';
    for (let i = 0; i < words.length; i++) {
      const t = cur ? cur + ' ' + words[i] : words[i];
      if (measure(t, family, size, weight, spacing) <= maxW || !cur) cur = t;
      else { lines.push(cur); cur = words[i]; if (lines.length === maxLines) break; }
    }
    let rest = lines.length < maxLines ? [cur] : [];
    let out = lines.concat(rest).filter(Boolean);
    const used = out.join(' ').split(/\s+/).length;
    if (used < words.length || out.length > maxLines) {            // truncated: ellipsize the last line to fit
      out = out.slice(0, maxLines);
      let last = out[out.length - 1].replace(/[\s,;:.–-]+$/, '');
      while (last && measure(last + '…', family, size, weight, spacing) > maxW) last = last.replace(/\s*\S+$/, '');
      out[out.length - 1] = last + '…';
    }
    return out;
  }

  return function renderCard({ type, athlete, teamName, meet, dateText, scores = [], weekendTitle }) {
    const L = 64, R = W - 64, MAXW = R - L;
    const typeLabel = { 'meet-standout': 'MEET STANDOUT', 'gymnast-of-the-week': 'GYMNAST OF THE WEEK', 'highlight': 'WEEKEND HIGHLIGHT' }[type] || 'WEEK IN REVIEW';
    const gold = type === 'gymnast-of-the-week';
    const parts = [];
    // background: flat navy (flat keeps each PNG ~65 KB; hundreds of cards are published per season)
    parts.push(`<rect width="${W}" height="${H}" fill="${NAVY}"/>`);
    // header: logo + brand + label
    parts.push(`<rect x="${L}" y="36" width="64" height="64" rx="14" fill="${GOLD}"/><text x="${L + 32}" y="88" text-anchor="middle" font-family="${ANTON}" font-size="54" fill="${NAVY}">5</text>`);
    parts.push(`<text x="${L + 82}" y="82" font-family="${ANTON}" font-size="40" letter-spacing="1.5" fill="${GOLD}">THE FIVE THAT SCORE</text>`);
    const lab = 'WEEK IN REVIEW', lw = measure(lab, INTER, 20, 700, 2);
    parts.push(`<rect x="${R - lw - 36}" y="50" width="${lw + 36}" height="38" rx="19" fill="none" stroke="${GOLD}" stroke-opacity=".7" stroke-width="2"/><text x="${R - 18}" y="76" text-anchor="end" font-family="${INTER}" font-size="20" font-weight="700" letter-spacing="2" fill="#fff">${lab}</text>`);
    // type pill
    const tw = measure(typeLabel, INTER, 24, 700, 2) + 44;
    parts.push(`<rect x="${L}" y="138" width="${tw}" height="48" rx="24" fill="${gold ? GOLD : '#3a6df0'}"/><text x="${L + 22}" y="171" font-family="${INTER}" font-size="24" font-weight="700" letter-spacing="2" fill="${gold ? NAVY : '#fff'}">${typeLabel}</text>`);
    // Vertical budget: header ends ~100, type pill 138-186, chips (if any) sit at 462, gold band starts at 556.
    const hasChips = scores.length > 0;
    const name = String(athlete).toUpperCase();
    let size = hasChips ? 80 : 118, nameLines;
    while (size > 64 && measure(name, ANTON, size, 400, 1) > MAXW) size -= 4;
    if (measure(name, ANTON, size, 400, 1) <= MAXW) nameLines = [name];
    else {                                                   // two lines, shrink until nothing is cut
      size = hasChips ? 56 : 76;
      while (size > 44) {
        nameLines = wrap(name, ANTON, size, 400, MAXW, 2, 1);
        if (!nameLines.some(l => l.endsWith('…'))) break;
        size -= 4;
      }
    }
    let y = 200 + size * 0.86;
    for (const ln of nameLines) { parts.push(`<text x="${L}" y="${Math.round(y)}" font-family="${ANTON}" font-size="${size}" letter-spacing="1" fill="#fff">${esc(ln)}</text>`); y += size * 1.04; }
    y += 40 - size * 1.04 + size * 0.18;                       // team baseline
    parts.push(`<text x="${L}" y="${Math.round(y)}" font-family="${INTER}" font-size="36" font-weight="700" fill="${GOLD}">${esc(teamName)}</text>`);
    const dateLimit = hasChips ? 440 : 524;
    const mCount = Math.max(1, Math.min(3, Math.floor((dateLimit - y - 50) / 32)));
    const meetLines = wrap(meet, INTER, 25, 500, MAXW, mCount);
    y += 12;
    for (const ln of meetLines) { y += 32; parts.push(`<text x="${L}" y="${Math.round(y)}" font-family="${INTER}" font-size="25" font-weight="500" fill="#e7e4fb">${esc(ln)}</text>`); }
    y += 38;
    parts.push(`<text x="${L}" y="${Math.round(y)}" font-family="${INTER}" font-size="22" font-weight="700" fill="#b9b4dc" letter-spacing=".5">${esc(dateText)}</text>`);
    // score chips (as many as fit on one row, above the bottom band)
    if (hasChips) {
      const cy = 456, ch = 86, pad = 20, gap = 12;
      let x = L;
      for (const s of scores.slice(0, 8)) {
        const lbl = String(s.label).toUpperCase(), val = String(s.value);
        const lwid = measure(lbl, INTER, 17, 700, 1), vwid = measure(val, ANTON, 36, 400, .5);
        const cw = pad * 2 + Math.max(lwid, vwid);
        if (x + cw > R) break;
        parts.push(`<rect x="${x}" y="${cy}" width="${cw}" height="${ch}" rx="14" fill="#fff" fill-opacity=".09" stroke="${GOLD}" stroke-opacity=".55" stroke-width="2"/>` +
          `<text x="${x + pad}" y="${cy + 28}" font-family="${INTER}" font-size="17" font-weight="700" letter-spacing="1" fill="#b9b4dc">${esc(lbl)}</text>` +
          `<text x="${x + pad}" y="${cy + 70}" font-family="${ANTON}" font-size="36" letter-spacing=".5" fill="#fff">${esc(val)}</text>`);
        x += cw + gap;
      }
    }
    // bottom gold band
    parts.push(`<rect y="${H - 74}" width="${W}" height="74" fill="${GOLD}"/>`);
    parts.push(`<text x="${L}" y="${H - 26}" font-family="${INTER}" font-size="30" font-weight="700" fill="${NAVY}">TheFiveThatScore.com</text>`);
    parts.push(`<text x="${R}" y="${H - 28}" text-anchor="end" font-family="${INTER}" font-size="24" font-weight="700" fill="${NAVY}">${esc(weekendTitle)}</text>`);
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${parts.join('')}</svg>`;
    return new Resvg(svg, opts({ fitTo: { mode: 'width', value: W } })).render().asPng();
  };
}
