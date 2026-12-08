(function () {
  var data = null;
  var sortKey = "rank";
  var sortDir = "asc";
  // Board tabs (Dec 7, 2026). ?event=vt|ub|bb|fx picks an event board; anything else is All-Around.
  var BOARDS = {
    aa: { label: "All-Around", key: null },
    vt: { label: "Vault", key: "vault" },
    ub: { label: "Bars", key: "bars" },
    bb: { label: "Beam", key: "beam" },
    fx: { label: "Floor", key: "floor_exercise" }
  };
  var board = "aa";

  function boardFromUrl() {
    try {
      var value = (new URLSearchParams(window.location.search).get("event") || "").toLowerCase();
      return BOARDS[value] ? value : "aa";
    } catch (e) {
      return "aa";
    }
  }

  function boardRows() {
    if (board !== "aa" && data.event_boards && data.event_boards[BOARDS[board].key]) {
      return data.event_boards[BOARDS[board].key];
    }
    return data.athletes;
  }

  function paintTabs() {
    document.querySelectorAll("#rk-board-tabs button").forEach(function (btn) {
      var on = btn.getAttribute("data-board") === board;
      btn.setAttribute("aria-selected", on ? "true" : "false");
      btn.tabIndex = on ? 0 : -1;
    });
    var panel = document.getElementById("rk-board");
    if (panel) panel.setAttribute("aria-labelledby", "rk-tab-" + board);
  }

  function selectBoard(next, push) {
    if (!BOARDS[next]) next = "aa";
    board = next;
    if (push && window.history && window.history.pushState) {
      var url = new URL(window.location.href);
      if (board === "aa") url.searchParams.delete("event");
      else url.searchParams.set("event", board);
      window.history.pushState({ board: board }, "", url.pathname + url.search + url.hash);
    }
    paintTabs();
    syncStarFilter();
    renderTable();
  }

  // Event boards have no Not Ranked entries, so hide that option there.
  // If it was selected, fall back to All ratings.
  function syncStarFilter() {
    var nr = document.getElementById("rk-stars-nr");
    if (!nr) return;
    var eventBoard = board !== "aa";
    nr.hidden = eventBoard;
    nr.disabled = eventBoard;
    var select = document.getElementById("rk-stars");
    if (eventBoard && select.value === "NR") select.value = "all";
  }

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

  // Commitment badges (Dec 7, 2026): C = verbally committed, S = signed. The public file
  // carries only the letter; school and source stay in the private list.
  var STATUS = {
    C: "Committed: verbally committed to a college program",
    S: "Signed: signed with a college program"
  };

  function statusBadge(cs) {
    if (cs !== "C" && cs !== "S") return null;
    var badge = document.createElement("span");
    badge.className = "rk-cs rk-cs-" + cs.toLowerCase();
    badge.textContent = cs;
    badge.setAttribute("role", "img");
    badge.setAttribute("aria-label", STATUS[cs]);
    badge.title = STATUS[cs];
    return badge;
  }

  var MONTHS = ["January", "February", "March", "April", "May", "June", "July",
    "August", "September", "October", "November", "December"];

  // rankings.json "updated" is a YYYY-MM-DD date written in US Central time.
  function formatDate(value) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || ""));
    if (!m) return String(value || "");
    var month = MONTHS[Number(m[2]) - 1];
    if (!month) return String(value);
    return month + " " + Number(m[3]) + ", " + m[1];
  }

  function renderTable() {
    if (!data) return;
    var query = document.getElementById("rk-search").value.trim().toLowerCase();
    var star = document.getElementById("rk-stars").value;
    var rows = boardRows().filter(function (a) { return matches(a, query, star); });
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
      var badge = statusBadge(athlete.cs);
      if (badge) name.appendChild(badge);
      var stars = document.createElement("td");
      stars.innerHTML = starHtml(athlete.stars);
      tr.appendChild(rank);
      tr.appendChild(name);
      tr.appendChild(stars);
      body.appendChild(tr);
    });
    document.getElementById("rk-empty").hidden = rows.length !== 0;
    var noun = rows.length === 1 ? "gymnast" : "gymnasts";
    document.getElementById("rk-count").textContent = BOARDS[board].label + ": " + rows.length + " " + noun;
    document.querySelectorAll(".rk-table th").forEach(function (th) {
      var key = th.querySelector("button").getAttribute("data-sort");
      th.setAttribute("aria-sort", key === sortKey ? (sortDir === "asc" ? "ascending" : "descending") : "none");
    });
  }

  function renderMethod() {
    var method = data.method;
    var cover = data.coverage;
    var host = document.getElementById("rk-method");
    host.innerHTML = "<p>" + escapeText(method.summary || "") + "</p>";

    var cov = document.getElementById("rk-coverage");
    cov.innerHTML =
      "<p>" + escapeText(cover.summary) + "</p>" +
      "<p>Updated " + escapeText(data.updated || "") + ". " +
      (cover.athletes_published || 0) + " gymnasts are on the board. " +
      (cover.not_ranked || 0) + " are Not Ranked.</p>";
    var updated = document.getElementById("rk-updated");
    if (data.updated) updated.textContent = "Updated weekly · Last updated " + formatDate(data.updated);
  }

  function escapeText(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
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

  var tabButtons = Array.prototype.slice.call(document.querySelectorAll("#rk-board-tabs button"));
  tabButtons.forEach(function (btn, index) {
    btn.addEventListener("click", function () {
      selectBoard(btn.getAttribute("data-board"), true);
    });
    btn.addEventListener("keydown", function (event) {
      var step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
      if (!step) return;
      event.preventDefault();
      var target = tabButtons[(index + step + tabButtons.length) % tabButtons.length];
      target.focus();
      selectBoard(target.getAttribute("data-board"), true);
    });
  });
  window.addEventListener("popstate", function () {
    if (data) selectBoard(boardFromUrl(), false);
  });
  board = boardFromUrl();
  paintTabs();
  syncStarFilter();

  fetch("/recruits/rankings.json")
    .then(function (r) {
      if (!r.ok) throw new Error(String(r.status));
      return r.json();
    })
    .then(function (json) {
      data = json;
      renderTable();
      renderMethod();
    })
    .catch(function () {
      document.getElementById("rk-count").textContent = "The rankings could not be loaded.";
    });
})();
