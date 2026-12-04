/* Forgot login: emails the username(s) on an address. No passwords exist; accounts are username + email.
   Posts to the newsletter Worker (api.thefivethatscore.com/forgot-login), which looks up the chosen game. */
(function () {
  var form = document.getElementById('fl-form');
  if (!form) return;
  var msg = document.getElementById('fl-msg');
  var btn = form.querySelector('.nl-btn');
  var BACK = { pickem: '/pickem.html', newsletter: 'https://api.thefivethatscore.com/archive', trivia: 'https://trivia.thefivethatscore.com/login' };
  var NAMES = { pickem: "Pick'em", newsletter: 'newsletter', trivia: 'Trivia' };
  try {
    var g = new URLSearchParams(location.search).get('game');
    if (g && BACK[g]) form.game.value = g;
  } catch (e) { /* ignore */ }
  function show(text, cls) { msg.textContent = text; msg.className = 'nl-msg' + (cls ? ' ' + cls : ''); }
  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var email = form.email.value.trim();
    var game = form.game.value;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) { show('Please enter a valid email address.', 'err'); form.email.focus(); return; }
    btn.disabled = true; show('Sending…');
    fetch(form.getAttribute('action'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: email, game: game, website: form.website.value })
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok, d: d }; });
    }).then(function (res) {
      if (res.ok && res.d.ok) {
        document.getElementById('fl-step-form').hidden = true;
        document.getElementById('fl-back-link').href = BACK[game];
        document.getElementById('fl-step-done').hidden = false;
      } else if (res.d.error === 'not_registered') {
        var other = (res.d.foundIn || []).filter(function (n) { return n.toLowerCase() !== String(NAMES[game]).toLowerCase(); });
        show('Email not registered' + (game ? ' for ' + NAMES[game] : '') + '.' +
          (other.length ? ' That email does have a ' + other.join(' and ') + ' account. Pick that game above to get it.' : ''), 'err');
      } else {
        show(res.d.message || 'Something went wrong. Please try again.', 'err');
      }
    }).catch(function () {
      show('Network error. Please try again.', 'err');
    }).then(function () { btn.disabled = false; });
  });
})();
