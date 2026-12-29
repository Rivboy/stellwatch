/* STELLWATCH app — live Horizon reads, no backend, no keys, no transactions.
   Written Dec 29, 2026 during Stellar Hacks: Full Orbit. */
(function () {
  "use strict";
  var S = window.StellwatchScore;
  var HORIZON = { mainnet: "https://horizon.stellar.org", testnet: "https://horizon-testnet.stellar.org" };
  var EXPLORER = { mainnet: "https://stellar.expert/explorer/public/account/", testnet: "https://stellar.expert/explorer/testnet/account/" };
  /* Circle USDC issuer on Stellar mainnet — a well-known public example. */
  var EXAMPLE = "USDC:GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";
  var lastReport = null;

  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
    return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }

  document.querySelectorAll(".tabs button").forEach(function (btn) {
    btn.addEventListener("click", function () {
      document.querySelectorAll(".tabs button").forEach(function (b) { b.classList.toggle("active", b === btn); });
      document.querySelectorAll(".tab").forEach(function (t) { t.classList.toggle("active", t.id === "tab-" + btn.dataset.tab); });
      if (btn.dataset.tab === "watch") renderWatchlist();
    });
  });

  function fetchJson(url) {
    var ctrl = new AbortController();
    var timer = setTimeout(function () { ctrl.abort(); }, 12000);
    return fetch(url, { signal: ctrl.signal }).then(function (r) {
      clearTimeout(timer);
      if (!r.ok) { var e = new Error("http"); e.status = r.status; throw e; }
      return r.json();
    }, function (err) { clearTimeout(timer); throw err; });
  }

  function scan(rawInput, network) {
    var parsed = S.parseInput(rawInput);
    if (!parsed.ok) return Promise.reject(new Error(parsed.reason));
    var base = HORIZON[network];
    var accountP = fetchJson(base + "/accounts/" + parsed.account);
    var paymentsP = fetchJson(base + "/accounts/" + parsed.account + "/payments?order=desc&limit=50")
      .then(function (d) { return d._embedded.records; }, function () { return null; });
    var firstOpP = fetchJson(base + "/accounts/" + parsed.account + "/operations?order=asc&limit=1")
      .then(function (d) { var r = d._embedded.records[0]; return r ? r.created_at : null; }, function () { return null; });
    var assetP = parsed.kind === "asset"
      ? fetchJson(base + "/assets?asset_code=" + encodeURIComponent(parsed.code) + "&asset_issuer=" + parsed.issuer)
          .then(function (d) { return d._embedded.records[0] || null; }, function () { return null; })
      : Promise.resolve(null);

    return Promise.all([accountP, paymentsP, firstOpP, assetP]).then(function (res) {
      var account = res[0], payments = res[1], firstOpAt = res[2], asset = res[3];
      var signals = S.buildSignals({ account: account, payments: payments, firstOpAt: firstOpAt, asset: asset });
      var total = S.totalScore(signals);
      return { parsed: parsed, network: network, account: account, signals: signals, total: total,
        scannedAt: new Date().toISOString() };
    }, function (err) {
      throw new Error("Scan failed: " + S.failureReason(err.status, err) + ".");
    });
  }

  function reportText(r) {
    var lines = ["STELLWATCH report — " + r.scannedAt,
      "Network: " + r.network,
      "Account: " + r.parsed.account,
      r.parsed.kind === "asset" ? "Asset: " + r.parsed.code + ":" + r.parsed.issuer : "Asset: (account only)",
      "Score: " + (r.total.score === null ? "UNKNOWN" : r.total.score + "/100 " + r.total.band) +
        " · coverage " + r.total.coverage + "%",
      "A transfer is not a sale. Score is not a rug probability.", ""];
    r.signals.forEach(function (s) {
      lines.push("- " + s.label + ": " + (s.score === null ? "UNKNOWN" : s.score + "/100") + " — " + s.evidence);
    });
    return lines.join("\n");
  }

  function render(r) {
    lastReport = r;
    var a = r.account, t = r.total;
    var bandClass = "band-" + t.band.split(" ")[0];
    var balances = (a.balances || []).map(function (b) {
      return b.asset_type === "native" ? b.balance + " XLM" : b.balance + " " + b.asset_code;
    }).join(", ") || "none shown";
    var html = '<div class="scorebox"><div class="score">' + (t.score === null ? "?" : t.score) +
      '<span style="font-size:1rem;color:var(--muted)">/100</span></div>' +
      '<div><div class="band ' + bandClass + '">' + esc(t.band) + '</div>' +
      '<div class="muted">Coverage ' + t.coverage + '% · UNKNOWN signals excluded, never guessed</div></div></div>';
    html += '<table class="overview">' +
      "<tr><td>Account</td><td>" + esc(r.parsed.account) + ' · <a href="' + EXPLORER[r.network] + esc(r.parsed.account) + '" target="_blank" rel="noopener">explorer</a></td></tr>' +
      (r.parsed.kind === "asset" ? "<tr><td>Asset</td><td>" + esc(r.parsed.code) + "</td></tr>" : "") +
      "<tr><td>Network</td><td>" + esc(r.network) + "</td></tr>" +
      "<tr><td>Balances</td><td>" + esc(balances) + "</td></tr>" +
      "<tr><td>Home domain</td><td>" + esc(a.home_domain || "— none —") + "</td></tr>" +
      "<tr><td>Inflation dest.</td><td>" + esc(a.inflation_destination || "— none —") + "</td></tr>" +
      "<tr><td>Scanned</td><td>" + esc(r.scannedAt) + "</td></tr></table>";
    r.signals.forEach(function (s) {
      html += '<div class="signal"><h3>' + esc(s.label) +
        '<span class="pill">' + (s.score === null ? "UNKNOWN" : s.score + "/100") + " · " + esc(s.confidence) + "</span></h3>" +
        "<p>" + esc(s.evidence) + "</p></div>";
    });
    html += '<div class="row"><button id="watchBtn">Add to watchlist</button>' +
      '<button id="copyBtn">Copy report</button></div>';
    $("result").innerHTML = html;
    $("watchBtn").addEventListener("click", function () { addWatch(r); });
    $("copyBtn").addEventListener("click", function () {
      var done = function () { $("status").textContent = "Report copied."; };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(reportText(r)).then(done, done);
      else done();
    });
  }

  /* Watchlist: localStorage on-device only. */
  function loadWatch() { try { return JSON.parse(localStorage.getItem("stellwatch-watch") || "[]"); } catch (e) { return []; } }
  function saveWatch(w) { localStorage.setItem("stellwatch-watch", JSON.stringify(w)); }
  function addWatch(r) {
    var w = loadWatch();
    var key = r.network + ":" + (r.parsed.kind === "asset" ? r.parsed.code + ":" + r.parsed.issuer : r.parsed.account);
    var existing = w.find(function (x) { return x.key === key; });
    var entry = { key: key, input: r.parsed.kind === "asset" ? r.parsed.code + ":" + r.parsed.issuer : r.parsed.account,
      network: r.network, score: r.total.score, band: r.total.band, at: r.scannedAt };
    if (existing) Object.assign(existing, entry); else w.push(entry);
    saveWatch(w);
    $("status").textContent = "Saved to watchlist.";
  }
  function renderWatchlist() {
    var w = loadWatch();
    if (!w.length) { $("watchlist").innerHTML = '<p class="muted">Nothing watched yet — scan an account and tap "Add to watchlist".</p>'; return; }
    $("watchlist").innerHTML = w.map(function (x, i) {
      return '<div class="watchitem"><strong>' + esc(x.input) + "</strong> (" + esc(x.network) + ")<br>" +
        "Last score: " + (x.score === null ? "UNKNOWN" : x.score + "/100 " + esc(x.band)) + " · " + esc(x.at) +
        '<div class="row"><button data-rescan="' + i + '">Rescan</button><button data-remove="' + i + '">Remove</button></div>' +
        '<p class="muted" id="watch-status-' + i + '"></p></div>';
    }).join("");
    w.forEach(function (x, i) {
      document.querySelector('[data-rescan="' + i + '"]').addEventListener("click", function () {
        var el = $("watch-status-" + i); el.textContent = "Rescanning…";
        scan(x.input, x.network).then(function (r) {
          var old = x.score;
          x.score = r.total.score; x.band = r.total.band; x.at = r.scannedAt; saveWatch(w);
          el.textContent = "Now " + (x.score === null ? "UNKNOWN" : x.score + "/100 " + x.band) +
            (old !== null && x.score !== null ? " (was " + old + ", movement " + (x.score - old >= 0 ? "+" : "") + (x.score - old) + ")" : "");
        }, function (err) { el.textContent = err.message; });
      });
      document.querySelector('[data-remove="' + i + '"]').addEventListener("click", function () {
        w.splice(i, 1); saveWatch(w); renderWatchlist();
      });
    });
  }

  function doScan() {
    var btn = $("scanBtn"); btn.disabled = true;
    $("status").textContent = "Scanning live Horizon data…";
    scan($("input").value, $("network").value).then(function (r) {
      btn.disabled = false; $("status").textContent = ""; render(r);
    }, function (err) {
      btn.disabled = false; $("status").textContent = err.message; $("result").innerHTML = "";
    });
  }
  $("scanBtn").addEventListener("click", doScan);
  $("input").addEventListener("keydown", function (e) { if (e.key === "Enter") doScan(); });
  $("exampleBtn").addEventListener("click", function () {
    $("input").value = EXAMPLE; $("network").value = "mainnet"; doScan();
  });

  /* Deep link: ?q=CODE:ISSUER&network=testnet */
  var q = new URLSearchParams(location.search);
  if (q.get("q")) { $("input").value = q.get("q"); if (q.get("network")) $("network").value = q.get("network"); doScan(); }
})();
