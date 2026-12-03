/* The Five That Score — Guess the 10s giveaway card. */
(() => {
  'use strict';

  const GIVEAWAY_URL = '/data/giveaway.json';
  const GIVEAWAY_POST = 'https://www.instagram.com/p/DgQxY-Cs0AE/';
  // Entries close at the end of Jan 1, 2027, 11:59 PM CT (= 2027-01-02T06:00:00Z).
  const GIVEAWAY_CLOSE_MS = Date.parse('2027-01-02T06:00:00.000Z');
  const IG_FIVE = 'https://www.instagram.com/thefivethatscore/';
  const IG_LEO = 'https://www.instagram.com/compressionleotard/';
  // ?giveaway=open|closed previews the CTA vs. closed copy.
  const PREVIEW = (() => {
    const v = new URLSearchParams(location.search).get('giveaway');
    return v === 'closed' || v === 'open' ? v : null;
  })();

  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function isGiveawayClosed(data) {
    if (PREVIEW === 'closed') return true;
    if (PREVIEW === 'open') return false;
    if (data && (data.closed === true || data.closed === 'true' || data.closed === 1)) return true;
    return Date.now() >= GIVEAWAY_CLOSE_MS;
  }
  function formatGiveawayTally(data) {
    if (!data) return '';
    const min = Number(data.min);
    const max = Number(data.max);
    if (!Number.isFinite(min) || !Number.isFinite(max)) return '';
    if (min === max) return `Guesses so far: ${min}`;
    const lo = Math.min(min, max);
    const hi = Math.max(min, max);
    return `Guesses so far range from ${lo} to ${hi}`;
  }
  function igHandle(handle, href) {
    return `<a href="${esc(href)}" target="_blank" rel="noopener">${esc(handle)}</a>`;
  }
  function giveawayHtml(data) {
    const closed = isGiveawayClosed(data);
    const tally = formatGiveawayTally(data);
    const tallyTitle = data && data.updated ? ` title="Tallies updated ${esc(String(data.updated))}"` : '';
    const cta = closed
      ? `<p class="giveaway-closed" role="status">Entries closed, winner drawn in April</p>`
      : `<a class="giveaway-cta" href="${esc(GIVEAWAY_POST)}" target="_blank" rel="noopener">Enter on Instagram <span aria-hidden="true">→</span></a>`;
    return `<section class="giveaway-card" id="giveaway-card" aria-label="Guess the 10s Giveaway">
      <h2 class="giveaway-title">GUESS THE 10s GIVEAWAY</h2>
      <p class="giveaway-sub">${igHandle('@thefivethatscore', IG_FIVE)} x ${igHandle('@compressionleotard', IG_LEO)}, win a free Compression Leo of your choice from KoreLeo (winner pays shipping)</p>
      <p class="giveaway-q">How many perfect 10s will there be in 2027 NCAA D1 women’s gymnastics, championships included?</p>
      <details class="giveaway-rules" id="giveaway-rules">
        <summary>Rules</summary>
        <ol>
          <li>Comment a numeric guess on the pinned Instagram post.</li>
          <li>Tag at least 3 friends in that comment.</li>
          <li>One guess per person.</li>
          <li>Enter by Jan 1, 2027, 11:59 PM CT.</li>
          <li>Follow both ${igHandle('@thefivethatscore', IG_FIVE)} and ${igHandle('@compressionleotard', IG_LEO)}.</li>
        </ol>
        <p class="giveaway-draw">All exact-match guesses go into a random drawing after the NCAA Championships in April 2027.</p>
      </details>
      <p class="giveaway-tally"${tallyTitle}>${esc(tally)}</p>
      ${cta}
    </section>`;
  }
  function paintGiveaway(data) {
    const slot = document.getElementById('giveaway-slot');
    if (!slot) return;
    const card = document.getElementById('giveaway-card');
    const html = giveawayHtml(data);
    if (card) {
      const rulesOpen = document.getElementById('giveaway-rules')?.open;
      card.outerHTML = html;
      if (rulesOpen) {
        const next = document.getElementById('giveaway-rules');
        if (next) next.open = true;
      }
    } else {
      slot.innerHTML = html;
    }
  }

  let giveaway = null;
  let loading = false;
  async function loadGiveaway() {
    if (loading) return;
    loading = true;
    try {
      const res = await fetch(GIVEAWAY_URL, { cache: 'no-cache' });
      if (!res.ok) throw new Error('giveaway');
      giveaway = await res.json();
    } catch {
      if (!giveaway) giveaway = null;
    } finally {
      loading = false;
      paintGiveaway(giveaway);
    }
  }

  paintGiveaway(giveaway);
  loadGiveaway();
})();
