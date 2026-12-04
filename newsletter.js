/* The Five That Score Weekly: newsletter signup band.
   Self-contained: posts to the newsletter Worker (username + email, no confirmation email). Does not touch app.js or live scores. */
(function () {
  var form = document.getElementById('nl-form');
  if (!form) return;
  var msg = document.getElementById('nl-msg');
  var btn = form.querySelector('.nl-btn');
  var ENDPOINT = form.getAttribute('action') || 'https://api.thefivethatscore.com/subscribe';
  function show(text, cls) { msg.textContent = text; msg.className = 'nl-msg' + (cls ? ' ' + cls : ''); }
  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var username = form.username.value.trim();
    var email = form.email.value.trim();
    if (!/^[A-Za-z0-9_]{3,20}$/.test(username)) { show('Username must be 3 to 20 letters, numbers or underscores.', 'err'); form.username.focus(); return; }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) { show('Please enter a valid email address.', 'err'); form.email.focus(); return; }
    var source = (form.source && form.source.value) || 'scoreboard';
    try {
      var srcParam = new URLSearchParams(location.search).get('src');
      if (srcParam === 'ig') source = 'ig';
    } catch (e) { /* ignore */ }
    btn.disabled = true; show('Signing you up…');
    fetch(ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: username, email: email, website: form.website.value, source: source })
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok, d: d }; });
    }).then(function (res) {
      if (res.ok && res.d.ok) {
        form.reset();
        show(/already subscribed/i.test(res.d.message || '') ? res.d.message : "You're subscribed. 🎉", 'ok');
      } else if (res.d.error === 'sending_not_configured') {
        show('Signups open soon. Check back shortly!', 'err');
      } else {
        show(res.d.message || 'Something went wrong. Please try again.', 'err');
      }
    }).catch(function () {
      show('Network error. Please try again.', 'err');
    }).then(function () { btn.disabled = false; });
  });
})();
