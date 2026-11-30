/* finder-plus.js: loads after finder.js. Adds a 4,000-star floor, Gemini AI search,
   share links (?q=...) and a data-freshness dot. Your Gemini key stays in this browser only. */
(function () {
  var $ = function (i) { return document.getElementById(i); };
  function E(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function ls(k, v) { try { if (v === undefined) return localStorage.getItem(k) || ""; localStorage.setItem(k, v); } catch (e) { return ""; } }
  var MIN = 4000;

  /* 1) hard floor: nothing below 4,000 stars, also for the automatic widening in finder.js */
  var oldFetch = window.fetch;
  window.fetch = function (u, o) {
    if (typeof u === "string" && u.indexOf("api.github.com/search/repositories") > 0) {
      u = u.replace(/q=([^&]*)/, function (m, q) {
        return "q=" + encodeURIComponent(decodeURIComponent(q).replace(/stars:>=(\d+)/, function (x, n) { return "stars:>=" + Math.max(MIN, +n); }));
      });
    }
    return oldFetch.call(this, u, o);
  };
  if ($("fs")) {
    $("fs").innerHTML = [4000, 5000, 10000, 25000, 50000].map(function (n, i) {
      return '<option value="' + n + '"' + (i ? "" : " selected") + ">" + n.toLocaleString("en-US") + "+ stars</option>";
    }).join("");
  }

  /* 2) Gemini AI search */
  var box = document.querySelector(".fbox");
  if (box) {
    box.insertAdjacentHTML("beforeend", '<button id="ai" class="go">AI search</button><button id="gk" title="Set Gemini key">Key</button>');
    $("gk").onclick = function () {
      var k = prompt("Paste your Gemini API key. It is stored only in this browser.", ls("gkey"));
      if (k === null) return;
      ls("gkey", k.trim());
      var m = prompt("Gemini model (empty = gemini-flash-latest)", ls("gmodel"));
      if (m !== null) ls("gmodel", m.trim());
    };
    $("ai").onclick = ai;
  }
  function note(t) { $("fnote").textContent = t; }
  async function gem(text) {
    var key = ls("gkey");
    if (!key) throw new Error("Click Key and paste your Gemini API key first.");
    var models = [ls("gmodel") || "gemini-flash-latest", "gemini-flash-lite-latest"], last = 0;
    for (var a = 0; a < 5; a++) {
      var r = await oldFetch("https://generativelanguage.googleapis.com/v1beta/models/" + models[a % 2] + ":generateContent", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": key },
        body: JSON.stringify({ contents: [{ parts: [{ text: text }] }], generationConfig: { responseMimeType: "application/json", temperature: 0.2 } })
      });
      if (r.ok) {
        var j = await r.json();
        return JSON.parse(j.candidates[0].content.parts[0].text);
      }
      last = r.status;
      if ([404, 429, 500, 503].indexOf(r.status) < 0) break;
      note("Gemini is busy (" + r.status + "), retrying " + (a + 1) + "/5...");
      await new Promise(function (res) { setTimeout(res, 2500 * (a + 1)); });
    }
    throw new Error("Gemini answered " + last + (last === 503 || last === 429 ? ": the free service is busy or limited. Try again in a minute, or use the normal Search." : ". Check your key and model name (Key button)."));
  }
  function card(r, i, why) {
    var li = document.createElement("li");
    li.style.setProperty("--i", i);
    var p = r.full_name.split("/");
    li.innerHTML = '<div class="rank">' + (i + 1) + '</div><div><a href="' + E(r.html_url) + '" target="_blank" rel="noopener"><span class="own">' + E(p[0]) + " / </span>" + E(p[1]) + "</a>" +
      (r.description ? '<p class="desc">' + E(r.description) + "</p>" : "") +
      '<p class="desc" style="color:var(--a)">Why it fits: ' + E(why) + "</p>" +
      (r.language ? '<span class="chip">' + E(r.language) + "</span>" : "") + '</div><div class="stars"><div class="big">' +
      r.stargazers_count.toLocaleString("en-US") + '</div><div class="lbl">stars</div></div>';
    return li;
  }
  async function ai() {
    var idea = $("q").value.trim();
    if (!idea) { note("Describe what you need first."); return; }
    $("fres").innerHTML = "";
    $("more").hidden = true;
    try {
      note("Gemini is planning the search...");
      var plan = await gem('You help find GitHub repositories. User need: "' + idea + '". Return JSON {"queries":[...]} with 5 different English GitHub search queries (2-4 keywords each, no qualifiers). Vary synonyms, tools and platforms.');
      var days = +$("fp").value, lang = $("fl").value, seen = {}, cands = [];
      var tail = " stars:>=" + Math.max(MIN, +$("fs").value) + " archived:false" + (days ? " pushed:>" + new Date(Date.now() - days * 864e5).toISOString().slice(0, 10) : "") + (lang ? " language:" + lang : "");
      note("Searching GitHub...");
      var qs = (plan.queries || []).slice(0, 5);
      for (var i = 0; i < qs.length; i++) {
        var r = await fetch("https://api.github.com/search/repositories?per_page=20&sort=stars&order=desc&q=" + encodeURIComponent(qs[i] + tail), { headers: { Accept: "application/vnd.github+json" } });
        if (r.status === 403 || r.status === 429) throw new Error("GitHub search limit reached (10 per minute). Wait a minute.");
        if (!r.ok) continue;
        ((await r.json()).items || []).forEach(function (x) { if (!seen[x.full_name]) { seen[x.full_name] = 1; cands.push(x); } });
      }
      cands = cands.sort(function (a, b) { return b.stargazers_count - a.stargazers_count; }).slice(0, 30);
      if (!cands.length) { note("No repos with 4,000+ stars found for this idea. Try other words."); return; }
      note("Gemini is picking the best fits...");
      var list = cands.map(function (c, i) { return i + ": " + c.full_name + " | " + (c.description || "") + " | " + (c.topics || []).join(","); }).join("\n");
      var rank = await gem('User need: "' + idea + '".\nCandidates:\n' + list + '\nReturn JSON {"picks":[{"i":number,"why":"max 15 words"}]} with up to 10 candidates that truly fit the need, best first. Skip those that do not fit.');
      var ol = $("fres"), n = 0;
      (rank.picks || []).forEach(function (p) { if (cands[p.i]) ol.appendChild(card(cands[p.i], n++, p.why || "")); });
      note(n ? "AI picks for: " + idea + " (4,000+ stars, live from GitHub)." : "Gemini found no good fit. Try rephrasing.");
    } catch (e) { note(e.message || String(e)); }
  }

  /* 3) share links */
  $("go").addEventListener("click", function () {
    try { var u = new URL(location.href); u.searchParams.set("q", $("q").value.trim()); history.replaceState(null, "", u.pathname + u.search + "#finder"); } catch (e) {}
  });
  var qp = new URLSearchParams(location.search).get("q");
  if (qp) { $("q").value = qp; var nb = document.querySelectorAll("#nav button"); if (nb[1]) nb[1].click(); $("go").click(); }

  /* 4) freshness dot */
  oldFetch("data.json?" + Date.now()).then(function (r) { return r.json(); }).then(function (d) {
    setTimeout(function () {
      var h = (Date.now() - new Date(d.updated)) / 36e5, dot = document.querySelector(".dot"), t = $("updated"), c = h < 13 ? "#3ddc84" : h < 30 ? "#ffb454" : "#ff4d4d";
      if (dot) { dot.style.background = c; dot.style.boxShadow = "0 0 14px " + c; }
      if (t && h >= 13) t.textContent += " \u00b7 data is " + Math.round(h) + "h old";
      if (t && (d.stale || []).length) t.textContent += " \u00b7 kept old: " + d.stale.join(", ");
    }, 1500);
  }).catch(function () {});
})();
