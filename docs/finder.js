/* Finder: describe what you need, get the best matching GitHub repos.
   Free text = live GitHub search from the browser (no login, no token).
   Category chips = lists refreshed daily by scripts/fetch_categories.py. */
(function () {
  var $ = function (i) { return document.getElementById(i); };
  function E(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  var css = document.createElement("style");
  css.textContent =
    "[hidden]{display:none!important}" +
    ".nav{display:flex;justify-content:center;margin:26px auto 0;animation:rise 1s .35s backwards}" +
    "#finder{max-width:980px;margin:0 auto;padding:0 16px 90px}" +
    ".fbox{display:flex;gap:8px;margin:6px 0 12px;padding:6px;border:1px solid var(--line);border-radius:999px;background:var(--glass);backdrop-filter:blur(14px)}" +
    ".fbox input{flex:1;min-width:0;background:none;border:0;outline:0;color:var(--text);font:400 15px var(--font);padding:8px 16px}" +
    ".fbox input::placeholder{color:var(--muted)}" +
    ".fbox .go{background:linear-gradient(100deg,var(--a),var(--b));color:#000}" +
    ".chips,.filters{display:flex;flex-wrap:wrap;gap:8px;justify-content:center;margin:12px 0}" +
    ".chips button{border:1px solid var(--line);background:var(--glass)}" +
    ".chips button.on{border-color:var(--a)}" +
    "#finder select{background:var(--glass);color:var(--text);border:1px solid var(--line);border-radius:999px;padding:7px 12px;font:13px var(--font)}" +
    "#finder select option{background:var(--bg);color:var(--text)}" +
    ".note{text-align:center;color:var(--muted);font-size:13px;margin:16px 0}" +
    "#fres{padding:0}";
  document.head.appendChild(css);

  /* ---- layout: nav + finder section ---- */
  var ctr = document.querySelector(".controls"), list = $("list");
  var nav = document.createElement("div");
  nav.className = "nav";
  nav.innerHTML = '<div class="seg" id="nav"></div>';
  ctr.parentNode.insertBefore(nav, ctr);

  var f = document.createElement("section");
  f.id = "finder";
  f.hidden = true;
  f.innerHTML =
    '<div class="fbox"><input id="q" autocomplete="off" placeholder="Describe what you need, e.g. Claude agent that posts my videos to social media">' +
    '<button class="go" id="go">Search</button></div>' +
    '<div class="chips" id="cats"></div>' +
    '<div class="filters">' +
    '<select id="fs"><option value="50">50+ stars</option><option value="100" selected>100+ stars</option><option value="500">500+ stars</option><option value="1000">1,000+ stars</option><option value="5000">5,000+ stars</option></select>' +
    '<select id="fp"><option value="90">Active last 3 months</option><option value="365" selected>Active last year</option><option value="0">Any activity</option></select>' +
    '<select id="fo"><option value="match">Best match</option><option value="stars">Most stars</option><option value="new">Recently updated</option></select>' +
    "</div>" +
    '<p class="note" id="fnote">Describe your idea in a few words or pick a category.</p>' +
    '<ol id="fres"></ol>';
  list.parentNode.insertBefore(f, list.nextSibling);

  function view(v) {
    var fin = v === "finder";
    ctr.hidden = fin;
    list.hidden = fin;
    f.hidden = !fin;
    var box = $("nav");
    box.innerHTML = "";
    [["trending", "Trending"], ["finder", "Finder"]].forEach(function (it) {
      var b = document.createElement("button");
      b.textContent = it[1];
      if (it[0] === v) b.className = "on";
      b.onclick = function () { view(it[0]); };
      box.appendChild(b);
    });
    try { history.replaceState(null, "", fin ? "#finder" : location.pathname + location.search); } catch (e) {}
  }

  /* ---- keyword extraction (English + a few German helper words) ---- */
  var STOP = new Set(("the and for with that this from into your you can could would should want need like make get find some any all best top good " +
    "repo repos repository repositories github project projects tool tools app apps something thing things which where what when how " +
    "der die das und oder für von mit ein eine einen ich will möchte suche finde bitte auf dem den mein meine meinen der zum zur " +
    "my our me").split(" "));
  var MAP = {
    bilder: "image", bild: "image", images: "image", pictures: "image", photos: "image",
    videos: "video", clips: "video", posten: "post", posts: "post", posting: "post",
    veröffentlichen: "publish", kanäle: "channel", kanal: "channel", channels: "channel",
    automatisch: "automation", automatically: "automation", automatic: "automation", automated: "automation", automatisieren: "automation",
    automatisiert: "automation", automatisierung: "automation", automate: "automation", automating: "automation",
    sozial: "social", netzwerke: "social", agenten: "agent", agents: "agent", skills: "skill",
    suchmaschinenoptimierung: "seo", daten: "data", webseite: "website", seiten: "website", tabellen: "spreadsheet"
  };
  function words(text) {
    var out = [];
    text.toLowerCase().replace(/[^a-z0-9äöüß\s+#.-]/g, " ").split(/\s+/).forEach(function (w) {
      if (w.length < 3 || STOP.has(w)) return;
      w = MAP[w] || w;
      if (out.indexOf(w) < 0) out.push(w);
    });
    return out;
  }

  /* ---- helpers ---- */
  var cur = { items: [], kind: "" }, cats = null, selCat = null;
  function note(t) { $("fnote").textContent = t; }
  function dayStr(d) { return new Date(Date.now() - d * 864e5).toISOString().slice(0, 10); }
  function ago(iso) {
    var d = Math.floor((Date.now() - new Date(iso)) / 864e5);
    if (d < 1) return "today";
    if (d < 31) return d + "d ago";
    if (d < 365) return Math.floor(d / 30) + "mo ago";
    return Math.floor(d / 365) + "y ago";
  }
  function card(r, i) {
    var li = document.createElement("li");
    li.style.setProperty("--i", i);
    var p = r.full_name.split("/");
    var topics = (r.topics || []).slice(0, 4).map(function (t) { return '<span class="chip">' + E(t) + "</span> "; }).join("");
    li.innerHTML =
      '<div class="rank">' + (i + 1) + '</div><div><a href="' + E(r.html_url) + '" target="_blank" rel="noopener"><span class="own">' + E(p[0]) + " / </span>" + E(p[1]) + "</a>" +
      (r.description ? '<p class="desc">' + E(r.description) + "</p>" : "") +
      "<div>" + (r.language ? '<span class="chip">' + E(r.language) + "</span> " : "") + topics + "</div></div>" +
      '<div class="stars"><div class="big">' + r.stargazers_count.toLocaleString("en-US") + '</div><div class="lbl">stars</div>' +
      '<div class="tot">updated ' + ago(r.pushed_at) + (r.m != null ? " &middot; matches " + r.m + "/" + r.n : "") + "</div></div>";
    return li;
  }
  function render() {
    var items = cur.items.slice(), o = $("fo").value;
    if (o === "stars") items.sort(function (a, b) { return b.stargazers_count - a.stargazers_count; });
    else if (o === "new") items.sort(function (a, b) { return new Date(b.pushed_at) - new Date(a.pushed_at); });
    else items.sort(function (a, b) { return (b.s || 0) - (a.s || 0) || b.stargazers_count - a.stargazers_count; });
    var ol = $("fres");
    ol.innerHTML = "";
    items.slice(0, 15).forEach(function (r, i) { ol.appendChild(card(r, i)); });
  }
  function mark(id) {
    selCat = id;
    Array.prototype.forEach.call($("cats").children, function (b) { b.className = b.dataset.id === id ? "on" : ""; });
  }

  /* ---- live search ---- */
  async function api(q) {
    var r = await fetch("https://api.github.com/search/repositories?per_page=30&sort=stars&order=desc&q=" + encodeURIComponent(q),
      { headers: { Accept: "application/vnd.github+json" } });
    if (r.status === 403 || r.status === 429) {
      var reset = +r.headers.get("x-ratelimit-reset") || 0;
      var e = new Error("limit");
      e.limit = true;
      e.wait = Math.max(5, reset - Math.floor(Date.now() / 1000));
      throw e;
    }
    if (!r.ok) throw new Error("GitHub answered " + r.status);
    return (await r.json()).items || [];
  }
  async function search(w) {
    var days = +$("fp").value;
    var base = " stars:>=" + $("fs").value + " archived:false" + (days ? " pushed:>" + dayStr(days) : "");
    var kw = w.slice(0, 6), qs = [];
    qs.push(kw.slice(0, 4).join(" ") + " in:name,description,readme" + base);
    if (kw.length > 1) qs.push(kw.slice(0, 3).join(" ") + " in:name,description,topics" + base);
    if (kw.length > 1) qs.push(kw.slice(0, 2).join(" ") + " in:name,description,topics" + base);
    qs.push(kw[0] + " in:name,description,topics" + base);
    var seen = {}, all = [];
    for (var i = 0; i < qs.length && (i < 2 || all.length < 10); i++) {
      (await api(qs[i])).forEach(function (x) {
        if (!seen[x.full_name]) { seen[x.full_name] = 1; all.push(x); }
      });
    }
    return all;
  }
  async function go() {
    var w = words($("q").value.trim());
    if (!w.length) { note("Type a few words first, for example: claude agent post video social media."); return; }
    mark(null);
    cur.kind = "search";
    note("Searching GitHub...");
    $("fres").innerHTML = "";
    try {
      var items = await search(w);
      items.forEach(function (r) {
        var t = (r.full_name + " " + (r.description || "") + " " + (r.topics || []).join(" ")).toLowerCase(), m = 0;
        w.forEach(function (x) { if (t.indexOf(x) >= 0) m++; });
        r.m = m; r.n = w.length;
        r.s = 3 * m / w.length + Math.log10(r.stargazers_count + 1);
      });
      cur.items = items;
      note(items.length ? "Best matches for: " + w.join(", ") + ". Live from GitHub." : "Nothing found. Try fewer or different words, a lower stars filter, or a wider time filter.");
      render();
    } catch (e) {
      note(e.limit ? "GitHub allows 10 searches per minute without login. Try again in " + e.wait + " seconds." : "Search failed: " + (e.message || e));
    }
  }

  /* ---- categories (daily file) ---- */
  function pick(id) {
    var c = cats.categories.filter(function (x) { return x.id === id; })[0];
    if (!c) return;
    mark(id);
    cur.kind = "cat";
    var min = +$("fs").value, days = +$("fp").value, lim = days ? Date.now() - days * 864e5 : 0;
    cur.items = c.repos.filter(function (r) { return r.stargazers_count >= min && new Date(r.pushed_at) >= lim; });
    note(c.title + ": refreshed daily, last update " + new Date(cats.updated).toLocaleDateString("en-GB", { day: "numeric", month: "short" }) + (cur.items.length ? "." : ". Nothing left with these filters."));
    render();
  }
  fetch("categories.json?" + Date.now()).then(function (r) { return r.json(); }).then(function (d) {
    cats = d;
    d.categories.forEach(function (c) {
      var b = document.createElement("button");
      b.textContent = c.title;
      b.dataset.id = c.id;
      b.onclick = function () { pick(c.id); };
      $("cats").appendChild(b);
    });
  }).catch(function () { $("cats").textContent = "Categories appear after the next daily run."; });

  /* ---- events ---- */
  $("go").onclick = go;
  $("q").addEventListener("keydown", function (e) { if (e.key === "Enter") go(); });
  $("fo").onchange = render;
  function refilter() {
    if (selCat) pick(selCat);
    else if (cur.kind === "search" && $("q").value.trim()) go();
  }
  $("fs").onchange = refilter;
  $("fp").onchange = refilter;

  view(location.hash === "#finder" ? "finder" : "trending");
})();
