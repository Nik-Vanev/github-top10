/* Finder v2: phrases, synonyms, smarter ranking, 3 search modes.
   Free text = live GitHub search from the browser (no login, no token).
   Category chips = lists refreshed daily by scripts/fetch_categories.py. */
(function () {
  var $ = function (i) { return document.getElementById(i); };

  /*PURE-START*/
  function E(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  var STOP = new Set(("the and for with that this from into your you can could would should want need like make get find some any all best top good " +
    "repo repos repository repositories github project projects tool tools app apps something thing things which where what when how " +
    "der die das und oder für von mit ein eine einen ich will möchte suche finde bitte auf dem den mein meine meinen zum zur my our me").split(" "));
  var SHORT = { ai: 1, ui: 1, ux: 1, ml: 1, db: 1, "3d": 1 };
  var MAP = {
    bilder: "image", bild: "image", images: "image", pictures: "image", photos: "image",
    videos: "video", clips: "video", posten: "post", postet: "post", posted: "post", posts: "post", posting: "post",
    veröffentlichen: "publish", kanäle: "channel", kanal: "channel", channels: "channel",
    automatisch: "automation", automatically: "automation", automatic: "automation", automated: "automation",
    automatisieren: "automation", automatisiert: "automation", automatisierung: "automation", automate: "automation",
    automating: "automation", sozial: "social", netzwerke: "social", agenten: "agent", agents: "agent", skills: "skill",
    suchmaschinenoptimierung: "seo", daten: "data", webseite: "website", seiten: "website", tabellen: "spreadsheet",
    schreiben: "writing", übersetzen: "translate", sprache: "speech", stimme: "voice", musik: "music"
  };
  var DEPH = [["soziale medien", "social media"], ["sozialen medien", "social media"], ["social-media", "social media"],
    ["künstliche intelligenz", "ai"], ["künstlicher intelligenz", "ai"]];
  var PHRASES = ["social media", "machine learning", "web scraping", "text to speech", "speech to text", "text to image", "text to video",
    "image generation", "video generation", "video editing", "code review", "claude code", "open source", "ai agent", "content creation",
    "email marketing", "landing page", "knowledge graph", "browser automation", "computer use", "data pipeline", "design system",
    "voice cloning", "lead generation", "customer support", "task management", "api wrapper", "web crawler"];
  var SYN = {
    "social media": ["instagram", "tiktok", "youtube", "twitter", "linkedin", "facebook", "social-media"],
    social: ["social-media"], video: ["reels", "shorts"], image: ["photo", "picture"],
    post: ["publish", "schedule", "scheduler"], automation: ["automate", "bot", "workflow"],
    claude: ["anthropic", "claude-code"], scraper: ["crawler", "scraping"], scraping: ["scraper", "crawler"],
    agent: ["agentic", "assistant"], seo: ["search-engine-optimization"], dashboard: ["analytics", "admin"],
    email: ["newsletter", "mail"], chatbot: ["bot", "assistant"], "ai agent": ["agentic", "autonomous-agents"],
    "image generation": ["text-to-image", "diffusion"], "video generation": ["text-to-video"],
    "web scraping": ["scraper", "crawler"], translate: ["translation", "i18n"]
  };
  function stem(w) {
    var s = ["ations", "ation", "ating", "ated", "ates", "ate", "ings", "ing", "ers", "er", "ed", "es", "s"];
    for (var i = 0; i < s.length; i++) {
      if (w.length - s[i].length >= 4 && w.slice(-s[i].length) === s[i]) return w.slice(0, -s[i].length);
    }
    return w;
  }
  function words(text) {
    var out = [];
    text.split(/\s+/).forEach(function (w) {
      if (!w || STOP.has(w)) return;
      if (w.length < 3 && !SHORT[w]) return;
      w = MAP[w] || w;
      if (out.indexOf(w) < 0) out.push(w);
    });
    return out;
  }
  function mk(t, phrase) {
    var v = [];
    if (phrase) v.push([t, 1], [t.replace(/ /g, "-"), 1], [t.replace(/ /g, ""), 1]);
    else v.push([stem(t), 1]);
    var syn = SYN[t] || [];
    syn.forEach(function (s) { v.push([stem(s), 0.6]); });
    return { t: t, phrase: phrase, v: v, syn: syn };
  }
  function parse(raw) {
    var text = raw.toLowerCase(), terms = [], seen = {};
    function add(t, ph) { if (t && !seen[t]) { seen[t] = 1; terms.push(mk(t, ph)); } }
    DEPH.forEach(function (p) { text = text.split(p[0]).join(p[1]); });
    text = text.replace(/"([^"]+)"/g, function (_, p) { add(p.trim().replace(/\s+/g, " "), true); return " "; });
    text = text.replace(/([a-z])-([a-z])/g, "$1 $2").replace(/[^a-z0-9äöüß\s+#.]/g, " ");
    text = " " + text.replace(/\s+/g, " ") + " ";
    PHRASES.forEach(function (p) {
      if (text.indexOf(" " + p + " ") >= 0) { add(p, true); text = text.split(" " + p + " ").join(" "); }
    });
    words(text).forEach(function (w) { add(w, false); });
    return terms;
  }
  function qtext(t) { return t.phrase && t.t.indexOf(" ") >= 0 ? '"' + t.t + '"' : t.t; }
  function topicOf(t) { return "topic:" + t.t.replace(/\s+/g, "-"); }
  function orOf(terms, per) {
    var alts = [];
    terms.forEach(function (t) {
      alts.push(qtext(t));
      t.syn.slice(0, per).forEach(function (s) { alts.push(s.indexOf("-") >= 0 ? '"' + s + '"' : s); });
    });
    alts = alts.filter(function (x, i) { return alts.indexOf(x) === i; }).slice(0, 6);
    return alts.length > 1 ? "(" + alts.join(" OR ") + ")" : alts[0];
  }
  function plan(terms, mode, raw, base) {
    var core = terms.slice(0, 4), IN = " in:name,description,topics";
    if (mode === "exact") {
      var ex = '"' + raw.toLowerCase().replace(/["]/g, "").replace(/\s+/g, " ").trim() + '"';
      return { first: [ex + " in:name,description,readme" + base, ex + IN + base], more: [] };
    }
    if (mode === "broad") {
      var o = orOf(terms, 2);
      return { first: [o + IN + base], more: [o + " in:readme" + base] };
    }
    return {
      first: [core.map(qtext).join(" ") + IN + base, core.slice(0, 3).map(topicOf).join(" ") + base],
      more: [core.slice(0, 3).map(qtext).join(" ") + " in:name,description,readme" + base, orOf(core, 2) + IN + base]
    };
  }
  function rate(r, terms) {
    var name = r.full_name.toLowerCase(), top = (r.topics || []).join(" ").toLowerCase(), desc = (r.description || "").toLowerCase();
    var hit = [], pts = 0;
    terms.forEach(function (x) {
      var best = 0;
      x.v.forEach(function (v) {
        if (name.indexOf(v[0]) >= 0) best = Math.max(best, 3 * v[1]);
        if (top.indexOf(v[0]) >= 0) best = Math.max(best, 2.5 * v[1]);
        if (desc.indexOf(v[0]) >= 0) best = Math.max(best, 2 * v[1]);
      });
      if (best > 0) { hit.push(x.t); pts += best; }
    });
    var d = (Date.now() - new Date(r.pushed_at)) / 864e5;
    r.hit = hit;
    r.s = 4 * pts / (3 * Math.max(terms.length, 1)) + Math.log10(r.stargazers_count + 1) + (d < 30 ? 0.4 : d < 90 ? 0.2 : 0) - (r.description ? 0 : 0.3);
  }
  function dayStr(d) { return new Date(Date.now() - d * 864e5).toISOString().slice(0, 10); }
  function slim(i) {
    return { full_name: i.full_name, html_url: i.html_url, description: i.description || "", language: i.language || "",
      stargazers_count: i.stargazers_count, pushed_at: i.pushed_at, topics: (i.topics || []).slice(0, 5) };
  }
  /*PURE-END*/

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
    "#ex button{font-size:12px}" +
    "#finder select{background:var(--glass);color:var(--text);border:1px solid var(--line);border-radius:999px;padding:7px 12px;font:13px var(--font)}" +
    "#finder select option{background:var(--bg);color:var(--text)}" +
    ".note{text-align:center;color:var(--muted);font-size:13px;margin:16px 0}" +
    "#fres{padding:0}";
  document.head.appendChild(css);

  var ctr = document.querySelector(".controls"), list = $("list");
  var nav = document.createElement("div");
  nav.className = "nav";
  nav.innerHTML = '<div class="seg" id="nav"></div>';
  ctr.parentNode.insertBefore(nav, ctr);

  var LANGS = ["Python", "JavaScript", "TypeScript", "Go", "Rust", "Shell"];
  var f = document.createElement("section");
  f.id = "finder";
  f.hidden = true;
  f.innerHTML =
    '<div class="fbox"><input id="q" autocomplete="off" placeholder="Describe what you need, e.g. social media automation">' +
    '<button class="go" id="go">Search</button></div>' +
    '<div class="chips" id="ex"></div><div class="chips" id="cats"></div>' +
    '<div class="filters">' +
    '<select id="fm"><option value="smart">Smart match</option><option value="exact">Exact phrase</option><option value="broad">Broad (any word)</option></select>' +
    '<select id="fs"><option value="20">20+ stars</option><option value="50">50+ stars</option><option value="100" selected>100+ stars</option><option value="500">500+ stars</option><option value="1000">1,000+ stars</option><option value="5000">5,000+ stars</option></select>' +
    '<select id="fp"><option value="90">Active last 3 months</option><option value="365" selected>Active last year</option><option value="0">Any activity</option></select>' +
    '<select id="fl"><option value="">Any language</option>' + LANGS.map(function (l) { return '<option value="' + l + '">' + l + "</option>"; }).join("") + "</select>" +
    '<select id="fo"><option value="match">Best match</option><option value="stars">Most stars</option><option value="new">Recently updated</option></select>' +
    "</div>" +
    '<p class="note" id="fnote">Type keywords or a short sentence. Put exact phrases in &quot;quotes&quot;.</p>' +
    '<ol id="fres"></ol><div class="chips"><button id="more" hidden>Show more</button></div>';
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

  var cur = { items: [], kind: "", widened: false }, cats = null, selCat = null, shown = 15;
  function note(t) { $("fnote").textContent = t; }
  function ago(iso) {
    var d = Math.floor((Date.now() - new Date(iso)) / 864e5);
    if (d < 1) return "today";
    if (d < 31) return d + "d ago";
    if (d < 365) return Math.floor(d / 30) + "mo ago";
    return Math.floor(d / 365) + "y ago";
  }
  function card(r, i) {
    var li = document.createElement("li");
    li.style.setProperty("--i", Math.min(i, 14));
    var p = r.full_name.split("/");
    var topics = (r.topics || []).slice(0, 4).map(function (t) { return '<span class="chip">' + E(t) + "</span> "; }).join("");
    li.innerHTML =
      '<div class="rank">' + (i + 1) + '</div><div><a href="' + E(r.html_url) + '" target="_blank" rel="noopener"><span class="own">' + E(p[0]) + " / </span>" + E(p[1]) + "</a>" +
      (r.description ? '<p class="desc">' + E(r.description) + "</p>" : "") +
      "<div>" + (r.language ? '<span class="chip">' + E(r.language) + "</span> " : "") + topics + "</div></div>" +
      '<div class="stars"><div class="big">' + r.stargazers_count.toLocaleString("en-US") + '</div><div class="lbl">stars</div>' +
      '<div class="tot">updated ' + ago(r.pushed_at) + (r.hit && r.hit.length ? " &middot; matched " + E(r.hit.slice(0, 3).join(", ")) : "") + "</div></div>";
    return li;
  }
  function render() {
    var items = cur.items.slice(), o = $("fo").value;
    if (o === "stars") items.sort(function (a, b) { return b.stargazers_count - a.stargazers_count; });
    else if (o === "new") items.sort(function (a, b) { return new Date(b.pushed_at) - new Date(a.pushed_at); });
    else items.sort(function (a, b) { return (b.s || 0) - (a.s || 0) || b.stargazers_count - a.stargazers_count; });
    var ol = $("fres");
    ol.innerHTML = "";
    items.slice(0, shown).forEach(function (r, i) { ol.appendChild(card(r, i)); });
    $("more").hidden = items.length <= shown;
  }
  function mark(id) {
    selCat = id;
    Array.prototype.forEach.call($("cats").children, function (b) { b.className = b.dataset.id === id ? "on" : ""; });
  }

  async function api(q) {
    var key = "gf2:" + q;
    try {
      var c = JSON.parse(sessionStorage.getItem(key) || "null");
      if (c && Date.now() - c.t < 6e5) return c.d;
    } catch (e) {}
    var r = await fetch("https://api.github.com/search/repositories?per_page=30&sort=stars&order=desc&q=" + encodeURIComponent(q),
      { headers: { Accept: "application/vnd.github+json" } });
    if (r.status === 422) return [];
    if (r.status === 403 || r.status === 429) {
      var reset = +r.headers.get("x-ratelimit-reset") || 0;
      var e = new Error("limit");
      e.limit = true;
      e.wait = Math.max(5, reset - Math.floor(Date.now() / 1000));
      throw e;
    }
    if (!r.ok) throw new Error("GitHub answered " + r.status);
    var d = ((await r.json()).items || []).map(slim);
    try { sessionStorage.setItem(key, JSON.stringify({ t: Date.now(), d: d })); } catch (e2) {}
    return d;
  }
  async function search(terms, mode, raw) {
    var days = +$("fp").value, lang = $("fl").value;
    var tail = " archived:false" + (lang ? " language:" + lang : "");
    var base = " stars:>=" + $("fs").value + tail + (days ? " pushed:>" + dayStr(days) : "");
    var p = plan(terms, mode, raw, base), seen = {}, all = [];
    function add(a) { a.forEach(function (x) { if (!seen[x.full_name]) { seen[x.full_name] = 1; all.push(x); } }); }
    (await Promise.all(p.first.map(api))).forEach(add);
    for (var i = 0; i < p.more.length && all.length < 12; i++) add(await api(p.more[i]));
    cur.widened = false;
    if (all.length < 5 && +$("fs").value > 20) {
      add(await api(plan(terms, "broad", raw, " stars:>=20" + tail).first[0]));
      cur.widened = true;
    }
    return all;
  }
  async function go() {
    var raw = $("q").value.trim(), terms = parse(raw);
    if (!terms.length) { note("Type a few words first, for example: social media automation."); return; }
    mark(null);
    cur.kind = "search";
    shown = 15;
    note("Searching GitHub...");
    $("fres").innerHTML = "";
    $("more").hidden = true;
    try {
      var items = await search(terms, $("fm").value, raw);
      items.forEach(function (r) { rate(r, terms); });
      cur.items = items;
      note(items.length
        ? "Best matches for: " + terms.map(function (t) { return t.t; }).join(", ") + ". Live from GitHub." + (cur.widened ? " Few results, so I also included repos with 20+ stars." : "")
        : "Nothing found. Try fewer or different words, the Broad mode, a lower stars filter, or a wider time filter.");
      render();
    } catch (e) {
      note(e.limit ? "GitHub allows 10 searches per minute without login. Try again in " + e.wait + " seconds." : "Search failed: " + (e.message || e));
    }
  }

  function pick(id) {
    var c = cats.categories.filter(function (x) { return x.id === id; })[0];
    if (!c) return;
    mark(id);
    cur.kind = "cat";
    shown = 15;
    var min = +$("fs").value, days = +$("fp").value, lang = $("fl").value, lim = days ? Date.now() - days * 864e5 : 0;
    cur.items = c.repos.filter(function (r) {
      return r.stargazers_count >= min && new Date(r.pushed_at) >= lim && (!lang || r.language === lang);
    });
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

  ["social media automation", "claude agent post videos to social media", "web scraper", "mcp server"].forEach(function (t) {
    var b = document.createElement("button");
    b.textContent = t;
    b.onclick = function () { $("q").value = t; go(); };
    $("ex").appendChild(b);
  });

  $("go").onclick = go;
  $("q").addEventListener("keydown", function (e) { if (e.key === "Enter") go(); });
  $("fo").onchange = render;
  $("more").onclick = function () { shown += 15; render(); };
  function refilter() {
    if (selCat) pick(selCat);
    else if (cur.kind === "search" && $("q").value.trim()) go();
  }
  ["fs", "fp", "fl", "fm"].forEach(function (id) { $(id).onchange = refilter; });

  view(location.hash === "#finder" ? "finder" : "trending");
})();
