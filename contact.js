/* The Five That Score: /contact/ form. Posts JSON to the newsletter Worker's /contact endpoint,
   which emails the site owner. Self-contained; does not touch app.js or live scores. */
(function () {
  var form = document.getElementById('ct-form');
  if (!form) return;
  var msg = document.getElementById('ct-msg');
  var btn = form.querySelector('.ct-btn');
  var ENDPOINT = form.getAttribute('action') || 'https://api.thefivethatscore.com/contact';
  function show(text, cls) { msg.textContent = text; msg.className = 'ct-msg' + (cls ? ' ' + cls : ''); }
  function flag(el, bad) { if (el) el.classList.toggle('invalid', !!bad); }
  ['name', 'email', 'message'].forEach(function (k) {
    form[k].addEventListener('input', function () { flag(form[k], false); });
  });
  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var name = form.name.value.trim();
    var email = form.email.value.trim();
    var message = form.message.value.trim();
    flag(form.name, !name); flag(form.email, false); flag(form.message, false);
    if (!name) { show('Please enter your name.', 'err'); form.name.focus(); return; }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) { flag(form.email, true); show('Please enter a valid email address.', 'err'); form.email.focus(); return; }
    if (message.length < 3) { flag(form.message, true); show('Please write a message.', 'err'); form.message.focus(); return; }
    btn.disabled = true; show('Sending…');
    fetch(ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: name, email: email, subject: form.subject.value.trim(), message: message, website: form.website.value })
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok, d: d }; });
    }).then(function (res) {
      if (res.ok && res.d.ok) {
        form.reset();
        show('Thanks! Your message was sent. ✅', 'ok');
      } else if (res.d.error === 'sending_not_configured') {
        show('The contact form is offline right now. Please message us on Instagram or X instead.', 'err');
      } else {
        show(res.d.message || 'Something went wrong. Please try again, or message us on Instagram or X.', 'err');
      }
    }).catch(function () {
      show('Network error. Please try again, or message us on Instagram or X.', 'err');
    }).then(function () { btn.disabled = false; });
  });
})();
