(function () {
  var data = null;
  var classIndex = 0;
  var sortKey = "rank";
  var sortDir = "asc";

  function starLabel(stars) {
    if (stars === "NR") return "Not Ranked";
    return stars + "-star";
  }

  function starHtml(stars) {
    if (stars === "NR") return '<span class="rk-nr">Not Ranked</span>';
    var n = Number(stars) || 0;
    var on = "";
    var off = "";
    for (var i = 0; i < n; i++) on += "★";
    for (var j = n; j < 5; j++) off += "★";
    return '<span class="rk-stars" aria-label="' + starLabel(n) + '"><span class="on">' + on + '</span><span class="off">' + off + '</span></span>';
  }

  function currentClass() {
    return data.classes[classIndex];
  }

  function matches(athlete, query, star) {
    if (star !== "all" && String(athlete.stars) !== star) return false;
    if (!query) return true;
    return athlete.name.toLowerCase().indexOf(query) !== -1;
  }

  function starValue(stars) {
    if (stars === "NR") return 0;
    return Number(stars) || 0;
  }

  function compare(a, b) {
    var dir = sortDir === "asc" ? 1 : -1;
    if (sortKey === "name") return dir * a.name.localeCompare(b.name);
    if (sortKey === "stars") {
      var d = starValue(a.stars) - starValue(b.stars);
      if (d) return dir * d;
      return a.name.localeCompare(b.name);
    }
    var ar = a.rank == null ? 99999 : a.rank;
    var br = b.rank == null ? 99999 : b.rank;
    if (ar !== br) return dir * (ar - br);
    return a.name.localeCompare(b.name);
  }

  function renderTabs() {
    var host = document.getElementById("rk-tabs");
    host.innerHTML = "";
    data.classes.forEach(function (cls, i) {
      var btn = document.createElement("button");
      btn.type = "button";
      btn.setAttribute("role", "tab");
      btn.setAttribute("aria-selected", i === classIndex ? "true" : "false");
      btn.id = "rk-tab-" + i;
      btn.textContent = cls.label;
      btn.addEventListener("click", function () {
        classIndex = i;
        renderTabs();
        renderTable();
      });
      host.appendChild(btn);
    });
  }

  function renderTable() {
    var query = document.getElementById("rk-search").value.trim().toLowerCase();
    var star = document.getElementById("rk-stars").value;
    var cls = currentClass();
    var rows = cls.athletes.filter(function (a) { return matches(a, query, star); });
    rows.sort(compare);
    var body = document.getElementById("rk-body");
    body.innerHTML = "";
    rows.forEach(function (athlete) {
      var tr = document.createElement("tr");
      var rank = document.createElement("td");
      rank.className = "rk-rank";
      rank.textContent = athlete.rank == null ? "—" : String(athlete.rank);
      var name = document.createElement("td");
      name.className = "rk-name";
      name.textContent = athlete.name;
      var stars = document.createElement("td");
      stars.innerHTML = starHtml(athlete.stars);
      tr.appendChild(rank);
      tr.appendChild(name);
      tr.appendChild(stars);
      body.appendChild(tr);
    });
    document.getElementById("rk-empty").hidden = rows.length !== 0;
    var noun = rows.length === 1 ? "gymnast" : "gymnasts";
    document.getElementById("rk-count").textContent = rows.length + " " + noun + " in " + cls.label;
    document.querySelectorAll(".rk-table th").forEach(function (th) {
      var key = th.querySelector("button").getAttribute("data-sort");
      th.setAttribute("aria-sort", key === sortKey ? (sortDir === "asc" ? "ascending" : "descending") : "none");
    });
  }

  function renderMethod() {
    var method = data.method;
    var cover = data.coverage;
    var host = document.getElementById("rk-method");
    var html = "";
    html += "<p>" + escapeText(method.minimum) + "</p>";
    html += "<p>Each ranked gymnast gets a Recruit Score from 0 to 100. These are the pieces and how much each one counts. Score pieces are judged against other gymnasts at the same level in the same season, so Level 10 and Elite are not lined up against each other. Newer seasons count more than older ones.</p>";
    html += "<ol>";
    method.weights.forEach(function (w) {
      html += "<li><span class=\"rk-weight\">" + Math.round(w.weight * 100) + "%</span> " + escapeText(w.label) + "</li>";
    });
    html += "</ol>";
    html += "<p>" + escapeText(method.star_note) + "</p>";
    html += "<ul>";
    method.stars.forEach(function (s) {
      html += "<li><strong>" + escapeText(s.label) + ".</strong> " + escapeText(s.band) + ". Recruit Score at least " + s.floor + ".</li>";
    });
    html += "<li><strong>Not Ranked.</strong> " + escapeText(method.minimum) + "</li>";
    html += "</ul>";
    html += "<p>" + escapeText(method.class_year_note) + "</p>";
    host.innerHTML = html;

    var cov = document.getElementById("rk-coverage");
    var meets = (cover.meets || []).map(function (m) { return "<li>" + escapeText(m) + "</li>"; }).join("");
    var sources = (cover.sources || []).map(function (s) {
      return '<li><a href="' + escapeAttr(s.url) + '" target="_blank" rel="noopener">' + escapeText(s.name) + "</a></li>";
    }).join("");
    cov.innerHTML =
      "<p>" + escapeText(cover.summary) + "</p>" +
      "<p>Updated " + escapeText(data.updated || "") + ". " +
      (cover.athletes_published || 0) + " gymnasts are on the board. " +
      (cover.class_unknown || 0) + " of them have no published class year. " +
      (cover.not_ranked || 0) + " are Not Ranked.</p>" +
      "<h3>Meets included</h3><ul>" + meets + "</ul>" +
      "<h3>Sources</h3><ul>" + sources + "</ul>";
    var updated = document.getElementById("rk-updated");
    if (data.updated) updated.textContent = "Updated " + data.updated + ".";
  }

  function escapeText(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
  }
  function escapeAttr(value) {
    return escapeText(value).replace(/"/g, "&quot;");
  }

  document.getElementById("rk-search").addEventListener("input", renderTable);
  document.getElementById("rk-stars").addEventListener("change", renderTable);
  document.querySelectorAll(".rk-table th button").forEach(function (btn) {
    btn.addEventListener("click", function () {
      var key = btn.getAttribute("data-sort");
      if (sortKey === key) sortDir = sortDir === "asc" ? "desc" : "asc";
      else {
        sortKey = key;
        sortDir = key === "name" ? "asc" : (key === "stars" ? "desc" : "asc");
      }
      renderTable();
    });
  });

  fetch("/recruits/rankings.json")
    .then(function (r) {
      if (!r.ok) throw new Error(String(r.status));
      return r.json();
    })
    .then(function (json) {
      data = json;
      var preferred = 0;
      data.classes.forEach(function (cls, i) {
        if (cls.year === 2027) preferred = i;
      });
      classIndex = preferred;
      renderTabs();
      renderTable();
      renderMethod();
    })
    .catch(function () {
      document.getElementById("rk-count").textContent = "The rankings could not be loaded.";
    });
})();
