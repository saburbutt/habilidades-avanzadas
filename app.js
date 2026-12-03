/* Atlas de habilidades de manufactura avanzada — static dashboard (no build step, no server).
   Data: data/data.js (window.AM_DATA), data/geo.js (window.AM_GEO), data/examples.js (lazy). */
(() => {
  "use strict";
  const D = window.AM_DATA, G = window.AM_GEO;
  const C = D.concepts, NC = C.id.length, NS = D.states.length;
  const NV = D.vac.s.length, ND = D.docs.s.length;
  const nf = new Intl.NumberFormat("es-MX");
  const fmt = v => nf.format(Math.round(v));
  const pctf = (v, dig = 1) => (v * 100).toLocaleString("es-MX", { maximumFractionDigits: dig, minimumFractionDigits: v > 0 && v < 0.001 ? 2 : 0 }) + " %";
  const $ = s => document.querySelector(s);
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const T = ms => (reduceMotion ? 0 : ms);

  const SHORT = { "Ciudad de México": "CDMX", "Estado de México": "Edomex", "Baja California Sur": "BCS",
    "Baja California": "BC", "San Luis Potosí": "SLP", "Quintana Roo": "Q. Roo", "Aguascalientes": "Ags." };
  const short = s => SHORT[s] || s;
  const plural = (n, one, many, pre = "en ") => n ? `${pre}${fmt(n)} ${n === 1 ? one : many}` : "";

  // ── precomputed indexes ─────────────────────────────────────────────────────
  const nVac = D.jobLinks.map(a => a.length), nSyl = D.sylLinks.map(a => a.length);
  const famMembers = D.families.map(() => []);
  C.fam.forEach((f, i) => famMembers[f].push(i));
  const famVac = famMembers.map(m => unionSize(m, D.jobLinks, NV));
  const famSyl = famMembers.map(m => unionSize(m, D.sylLinks, ND));
  const CIDX = new Map(C.id.map((id, i) => [id, i]));
  const docOffer = d => (D.docs.o[d] ? D.docs.o[d] : [D.docs.s[d]]);
  const allVac = Array.from({ length: NV }, (_, i) => i);
  const allDoc = (() => { const m = new Uint8Array(ND); D.sylLinks.forEach(a => a.forEach(d => (m[d] = 1))); return [...m.keys()].filter(i => m[i]); })();
  let vacConcepts = null, docConcepts = null;
  function inverse() {
    if (vacConcepts) return;
    vacConcepts = Array.from({ length: NV }, () => []);
    docConcepts = Array.from({ length: ND }, () => []);
    D.jobLinks.forEach((a, c) => a.forEach(v => vacConcepts[v].push(c)));
    D.sylLinks.forEach((a, c) => a.forEach(d => docConcepts[d].push(c)));
  }
  function unionSize(members, links, n) {
    const m = new Uint8Array(n); let k = 0;
    for (const c of members) for (const x of links[c]) if (!m[x]) { m[x] = 1; k++; }
    return k;
  }

  // accent-insensitive text, kept index-aligned with the original where possible
  const strip = s => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const nEs = C.es.map(strip), nEn = C.en.map(strip), nAl = C.alias.map(strip);
  const nFam = D.families.map(strip);
  const popular = d3.range(NC).sort((a, b) => (nVac[b] + 3 * nSyl[b]) - (nVac[a] + 3 * nSyl[a])).slice(0, 8);

  // ── state ───────────────────────────────────────────────────────────────────
  const S = { sel: [], mode: "demand", offered: false, focus: -1, tab: "demand", expanded: new Set() };
  let touredOnce = false, tourTimer = null, tourStep = -1;

  // ── colours (resolved from CSS so transitions interpolate real colours) ───────
  const isDark = () => document.documentElement.dataset.theme === "dark" ||
    (document.documentElement.dataset.theme !== "light" && matchMedia("(prefers-color-scheme: dark)").matches);
  const css = v => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
  const RAMP = {
    light: { d: ["#fbd9c6", "#f7b993", "#f19563", "#eb6834", "#c9501f", "#9c3c14", "#6e2a0d"],
             s: ["#cde2fb", "#9ec5f4", "#6da7ec", "#3987e5", "#256abf", "#184f95", "#0d366b"],
             bi: [[null, "#f7c6a9", "#eb6834"], ["#b8d2f3", "#c9b2c2", "#c4664f"], ["#2a78d6", "#5f6fb4", "#4b3a78"]] },
    dark: { d: ["#4a2414", "#7a3618", "#a8461c", "#d95926", "#ec7c4c", "#f4a37c", "#f9c9ae"],
            s: ["#14294a", "#1c3f72", "#24589d", "#3987e5", "#5f9fe9", "#8cbaf0", "#b9d5f6"],
            bi: [[null, "#7a3618", "#ec7c4c"], ["#1c3f72", "#4d3d58", "#b0614a"], ["#5f9fe9", "#7d86cf", "#c3a6ee"]] },
  };
  const ramp = () => RAMP[isDark() ? "dark" : "light"];

  // ── selection → vacancy and syllabus sets ──────────────────────────────────
  let cache = { key: null };
  function conceptSet() {
    const s = new Set();
    for (const it of S.sel) (it.t === "c" ? [it.i] : famMembers[it.i]).forEach(c => s.add(c));
    return s;
  }
  function result() {
    const key = S.sel.map(x => x.t + x.i).join(",");
    if (cache.key === key) return cache;
    let vacs, docs;
    const cs = conceptSet();
    if (!cs.size) { vacs = allVac; docs = allDoc; }
    else {
      const mv = new Uint8Array(NV), md = new Uint8Array(ND);
      cs.forEach(c => { D.jobLinks[c].forEach(v => (mv[v] = 1)); D.sylLinks[c].forEach(d => (md[d] = 1)); });
      vacs = []; docs = [];
      for (let i = 0; i < NV; i++) if (mv[i]) vacs.push(i);
      for (let i = 0; i < ND; i++) if (md[i]) docs.push(i);
    }
    cache = { key, cs, vacs, docs };
    return cache;
  }
  const sylTot = () => (S.offered ? D.sylTotalOffered : D.sylTotal);
  function byState(r) {
    const v = new Array(NS).fill(0), d = new Array(NS).fill(0);
    r.vacs.forEach(i => { const s = D.vac.s[i]; if (s >= 0) v[s]++; });
    r.docs.forEach(i => { if (S.offered) docOffer(i).forEach(s => d[s]++); else d[D.docs.s[i]]++; });
    const vt = D.jobsTotal, dt = sylTot();
    return d3.range(NS).map(s => ({ s, name: D.states[s], v: v[s], d: d[s], vt: vt[s], dt: dt[s], nodata: !dt[s] }));
  }
  const inScopeVac = (r, f = S.focus) => (f < 0 ? r.vacs : r.vacs.filter(v => D.vac.s[v] === f));
  const inScopeDoc = (r, f = S.focus) => (f < 0 ? r.docs : r.docs.filter(d => (S.offered ? docOffer(d).includes(f) : D.docs.s[d] === f)));

  // ── search ─────────────────────────────────────────────────────────────────
  const q = $("#q"), sug = $("#suggest");
  let sugItems = [], active = -1;
  function hl(name, nq) {
    const n = strip(name);
    if (!nq || n.length !== name.length) return esc(name);
    const i = n.indexOf(nq);
    return i < 0 ? esc(name) : esc(name.slice(0, i)) + "<mark>" + esc(name.slice(i, i + nq.length)) + "</mark>" + esc(name.slice(i + nq.length));
  }
  function search(raw) {
    const nq = strip(raw.trim());
    if (!nq) return { concepts: popular, families: [], nq };
    const toks = nq.split(/\s+/);
    const out = [];
    for (let i = 0; i < NC; i++) {
      const hay = nEs[i] + " | " + nEn[i] + " | " + nAl[i];
      if (!toks.every(t => hay.includes(t))) continue;
      const es = nEs[i], en = nEn[i];
      let sc = es === nq ? 1000 : es.startsWith(nq) ? 600 : (" " + es).includes(" " + nq) ? 420 : en.startsWith(nq) ? 380
        : es.includes(nq) ? 260 : en.includes(nq) ? 200 : 120;
      sc += Math.log1p(nVac[i] + 3 * nSyl[i]) * 22 - es.length * 0.4;
      out.push([sc, i]);
    }
    out.sort((a, b) => b[0] - a[0]);
    const fams = D.families.map((_, f) => f).filter(f => toks.every(t => nFam[f].includes(t)))
      .sort((a, b) => famVac[b] - famVac[a]).slice(0, 3);
    return { concepts: out.slice(0, 9).map(x => x[1]), families: fams, nq };
  }
  const isSel = (t, i) => S.sel.some(x => x.t === t && x.i === i);
  function counts(v, d) {
    return `<div class="counts"><span title="vacantes"><i class="sw d"></i>${fmt(v)}</span><span title="programas de asignatura"><i class="sw s"></i>${fmt(d)}</span></div>`;
  }
  function renderSuggest() {
    const r = search(q.value);
    sugItems = [];
    let h = "";
    if (r.concepts.length) {
      h += `<div class="sg-head">${r.nq ? "Habilidades" : "Más frecuentes"} <span style="float:right">vacantes · programas</span></div>`;
      r.concepts.forEach(i => {
        const k = sugItems.push({ t: "c", i }) - 1;
        h += `<div class="sg${isSel("c", i) ? " added" : ""}" role="option" data-k="${k}" id="sg${k}">
          <div class="nm">${hl(C.es[i], r.nq)}</div>${counts(nVac[i], nSyl[i])}
          <div class="meta">${esc(D.families[C.fam[i]])}${C.en[i] && strip(C.en[i]) !== nEs[i] ? " · " + esc(C.en[i]) : ""}</div></div>`;
      });
    }
    if (r.families.length) {
      h += `<div class="sg-head">Familias completas</div>`;
      r.families.forEach(f => {
        const k = sugItems.push({ t: "f", i: f }) - 1;
        h += `<div class="sg${isSel("f", f) ? " added" : ""}" role="option" data-k="${k}" id="sg${k}">
          <div class="nm">${hl(D.families[f], r.nq)}</div>${counts(famVac[f], famSyl[f])}
          <div class="meta">Familia · ${fmt(famMembers[f].length)} habilidades</div></div>`;
      });
    }
    if (!sugItems.length) h = `<div class="sg-empty">Sin coincidencias para “${esc(q.value)}”. Prueba con otra palabra o en inglés.</div>`;
    sug.innerHTML = h;
    active = sugItems.length ? 0 : -1;
    markActive();
    sug.hidden = false;
    q.setAttribute("aria-expanded", "true");
  }
  function markActive() {
    sug.querySelectorAll(".sg").forEach(el => el.setAttribute("aria-selected", String(+el.dataset.k === active)));
    const el = $("#sg" + active);
    if (el) { el.scrollIntoView({ block: "nearest" }); q.setAttribute("aria-activedescendant", el.id); }
  }
  function closeSuggest() { sug.hidden = true; q.setAttribute("aria-expanded", "false"); }
  q.addEventListener("input", renderSuggest);
  q.addEventListener("focus", renderSuggest);
  q.addEventListener("keydown", e => {
    if (e.key === "ArrowDown") { e.preventDefault(); if (sug.hidden) renderSuggest(); active = Math.min(active + 1, sugItems.length - 1); markActive(); }
    else if (e.key === "ArrowUp") { e.preventDefault(); active = Math.max(active - 1, 0); markActive(); }
    else if (e.key === "Enter") { e.preventDefault(); if (active >= 0) add(sugItems[active]); }
    else if (e.key === "Escape") { closeSuggest(); q.blur(); }
  });
  sug.addEventListener("mousedown", e => {
    const el = e.target.closest(".sg"); if (!el) return;
    e.preventDefault(); add(sugItems[+el.dataset.k]);
  });
  document.addEventListener("click", e => { if (!e.target.closest(".search-wrap")) closeSuggest(); });

  function add(it) {
    if (!it || isSel(it.t, it.i)) { q.value = ""; closeSuggest(); return; }
    S.sel.push({ t: it.t, i: it.i });
    q.value = "";
    closeSuggest();
    const first = !touredOnce;
    update({ animate: true });
    if (first && !reduceMotion) { touredOnce = true; startTour(); }
  }
  function remove(t, i) { S.sel = S.sel.filter(x => !(x.t === t && x.i === i)); update({ animate: true }); }

  function renderChips() {
    $("#chips").innerHTML = S.sel.map(x => {
      const name = x.t === "c" ? C.es[x.i] : D.families[x.i];
      return `<span class="chip${x.t === "f" ? " fam" : ""}">${x.t === "f" ? "<small>Familia</small> " : ""}${esc(name)}
        <button aria-label="Quitar ${esc(name)}" data-t="${x.t}" data-i="${x.i}">×</button></span>`;
    }).join("");
    $("#clearBtn").hidden = S.sel.length < 2;
    renderRelated();
  }
  $("#chips").addEventListener("click", e => { const b = e.target.closest("button"); if (b) remove(b.dataset.t, +b.dataset.i); });
  $("#clearBtn").addEventListener("click", () => { S.sel = []; update({ animate: true }); });

  function renderRelated() {
    const el = $("#related");
    const cs = S.sel.filter(x => x.t === "c").map(x => x.i);
    if (!cs.length) { el.hidden = true; return; }
    const chosen = conceptSet();
    const pick = (lists, n, sortByFreq) => {
      const seen = new Map();
      lists.forEach(l => l.forEach((c, rank) => { if (!chosen.has(c)) seen.set(c, Math.min(seen.get(c) ?? 1e9, rank)); }));
      let arr = [...seen.keys()];
      arr.sort(sortByFreq ? (a, b) => nVac[b] + 3 * nSyl[b] - (nVac[a] + 3 * nSyl[a]) : (a, b) => seen.get(a) - seen.get(b));
      return arr.slice(0, n);
    };
    const sim = pick(cs.map(c => D.similar[c]), 10, false);
    const par = pick(cs.map(c => D.parents[c]), 6, true);
    const chi = pick(cs.map(c => D.children[c]), 10, true);
    const row = (label, arr) => arr.length ? `<div class="rel-row"><span>${label}</span><div class="rel-scroll">${arr.map(c =>
      `<button class="rchip" data-i="${c}" title="${esc(D.families[C.fam[c]])} — ${fmt(nVac[c])} vacantes · ${fmt(nSyl[c])} programas">+ ${esc(C.es[c])} <b>${fmt(nVac[c])} · ${fmt(nSyl[c])}</b></button>`).join("")}</div></div>` : "";
    el.innerHTML = row("Similares", sim) + row("Más amplias", par) + row("Más específicas", chi) +
      `<div class="rel-row"><span></span><span class="hint">Números: vacantes · programas. Clic para agregar a la búsqueda.</span></div>`;
    el.hidden = !el.innerHTML;
  }
  $("#related").addEventListener("click", e => { const b = e.target.closest(".rchip"); if (b) add({ t: "c", i: +b.dataset.i }); });

  // ── map ───────────────────────────────────────────────────────────────────
  const W = 900, H = 580;
  const svg = d3.select("#map").attr("viewBox", `0 0 ${W} ${H}`);
  const proj = d3.geoConicConformal().parallels([17.5, 29.5]).rotate([102, 0]).fitExtent([[8, 8], [W - 8, H - 8]], G.states);
  const path = d3.geoPath(proj);
  const defs = svg.append("defs");
  defs.html(`<pattern id="hatch" patternUnits="userSpaceOnUse" width="6" height="6" patternTransform="rotate(45)">
      <rect width="6" height="6" style="fill:var(--nodata)"></rect><line x1="0" y1="0" x2="0" y2="6" style="stroke:var(--ink-3);stroke-width:1;opacity:.45"></line></pattern>`);
  svg.append("g").selectAll("path").data(G.neighbours.features).join("path").attr("class", "neighbour").attr("d", path);
  const feats = G.states.features.map(f => {
    const s = D.states.indexOf(f.properties.name);
    let best = null, ba = -1;
    f.geometry.coordinates.forEach(poly => {
      const g = { type: "Polygon", coordinates: poly }, a = path.area(g);
      if (a > ba) { ba = a; best = g; }
    });
    return { f, s, c: path.centroid(best), x: path.centroid(f)[0] };
  });
  const gStates = svg.append("g");
  const statePaths = gStates.selectAll("path").data(feats).join("path").attr("class", "state").attr("d", d => path(d.f))
    .on("mousemove", (e, d) => showTip(e, stateTip(d.s)))
    .on("mouseleave", hideTip)
    .on("click", (e, d) => setFocus(S.focus === d.s ? -1 : d.s));
  const gNodata = svg.append("g").style("pointer-events", "none");
  const nodataPaths = gNodata.selectAll("path").data(feats).join("path").attr("d", d => path(d.f))
    .attr("fill", "url(#hatch)").attr("opacity", 0);
  const gOutline = svg.append("g");
  const gDots = svg.append("g");
  const gRipple = svg.append("g");
  const gLabels = svg.append("g");
  let lastStates = null;

  function fillFor(st, mode, scaleD, scaleS, cls) {
    const R = ramp(), zero = css("--zero"), nod = css("--nodata");
    if (mode === "demand") return st.v ? scaleD(val(st, "v")) : zero;
    if (mode === "supply") return st.nodata ? nod : st.d ? scaleS(val(st, "d")) : zero;
    const c = R.bi[cls.s(st)][cls.d(st)];
    return c || zero;
  }
  const val = (st, k) => st[k];
  function seqScale(rampArr, max) {
    const interp = d3.interpolateRgbBasis(rampArr);
    return d3.scaleSequentialSqrt(t => interp(0.04 + 0.96 * t)).domain([0, max || 1]);
  }

  function drawMap(animate) {
    const r = result(), states = byState(r);
    lastStates = states;
    const maxV = d3.max(states, s => val(s, "v")), maxD = d3.max(states, s => (s.nodata ? 0 : val(s, "d")));
    const sD = seqScale(ramp().d, maxV), sS = seqScale(ramp().s, maxD);
    const medV = d3.median(states.filter(s => s.v), s => val(s, "v")) || 0;
    const medD = d3.median(states.filter(s => s.d && !s.nodata), s => val(s, "d")) || 0;
    const cls = { d: s => (!s.v ? 0 : val(s, "v") > medV ? 2 : 1), s: s => (!s.d || s.nodata ? 0 : val(s, "d") > medD ? 2 : 1) };
    const byS = states;
    const tr = statePaths.transition().duration(T(animate ? 650 : 250)).delay(d => (animate ? T(d.x / W * 520) : 0)).ease(d3.easeCubicOut);
    tr.attr("fill", d => fillFor(byS[d.s], S.mode, sD, sS, cls));
    nodataPaths.transition().duration(T(300)).attr("opacity", d => (byS[d.s].nodata ? (S.mode === "supply" ? 1 : S.mode === "both" ? 0.55 : 0) : 0));
    gOutline.selectAll("path").data(S.focus >= 0 ? feats.filter(f => f.s === S.focus) : [], d => d.s)
      .join(en => en.append("path").attr("class", "focus-outline").attr("d", d => path(d.f)).attr("opacity", 0)
        .call(e => e.transition().duration(T(250)).attr("opacity", 1)));
    drawDots(r, animate);
    drawLabels(states);
    drawLegend(maxV, maxD, sD, sS, medV, medD);
  }

  function dotData(r) {
    if (S.mode === "demand") {
      const m = new Map();
      r.vacs.forEach(v => { const c = D.vac.c[v]; if (D.cityLL[c]) m.set(c, (m.get(c) || 0) + 1); });
      return [...m].map(([c, n]) => ({ id: "c" + c, k: "d", n, ll: D.cityLL[c], name: D.cities[c], st: D.cityState[c] }));
    }
    if (S.mode === "supply") {
      const m = new Map();
      r.docs.forEach(d => { const p = D.docs.p[d]; if (D.campusLL[p]) m.set(p, (m.get(p) || 0) + 1); });
      return [...m].map(([p, n]) => ({ id: "p" + p, k: "s", n, ll: D.campusLL[p], name: D.campuses[p], st: D.campusState[p] }));
    }
    return [];
  }
  function drawDots(r, animate) {
    const data = dotData(r).sort((a, b) => b.n - a.n);
    const rs = d3.scaleSqrt().domain([0, d3.max(data, d => d.n) || 1]).range([0, S.mode === "supply" ? 13 : 17]);
    const rad = d => Math.max(2.4, rs(d.n));
    data.forEach(d => { const p = proj([d.ll[1], d.ll[0]]); d.x = p[0]; d.y = p[1]; });
    const rank = new Map(data.map((d, i) => [d.id, i]));
    gDots.selectAll("circle").data(data, d => d.id).join(
      en => en.append("circle").attr("class", d => "dot " + d.k).attr("cx", d => d.x).attr("cy", d => d.y).attr("r", 0)
        .on("mousemove", (e, d) => showTip(e, dotTip(d))).on("mouseleave", hideTip)
        .on("click", (e, d) => { e.stopPropagation(); if (d.st != null) setFocus(+d.st); })
        .call(en => en.transition().delay(d => T((animate ? 380 : 0) + Math.min(rank.get(d.id), 60) * 9)).duration(T(500))
          .ease(d3.easeBackOut.overshoot(1.6)).attr("r", rad)),
      up => up.call(up => up.transition().duration(T(450)).attr("r", rad)),
      ex => ex.call(ex => ex.transition().duration(T(250)).attr("r", 0).remove()));
    gDots.selectAll("circle").sort((a, b) => b.n - a.n);
    if (animate && !reduceMotion) {
      gRipple.selectAll("*").remove();
      data.slice(0, 4).forEach((d, i) => {
        [0, 1].forEach(k => gRipple.append("circle").attr("class", "ripple " + d.k).attr("cx", d.x).attr("cy", d.y)
          .attr("r", rad(d)).attr("opacity", 0.9)
          .transition().delay(700 + i * 160 + k * 650).duration(1300).ease(d3.easeCubicOut)
          .attr("r", rad(d) + 26).attr("opacity", 0).remove());
      });
    }
  }
  function drawLabels(states) {
    const k = S.mode === "supply" ? "d" : "v";
    const top = S.mode === "both" ? [] : states.filter(s => s[k] && !(k === "d" && s.nodata))
      .sort((a, b) => val(b, k) - val(a, k)).slice(0, 3);
    const data = top.map(s => {
      const f = feats.find(f => f.s === s.s);
      return { s: s.s, f, txt: `${short(s.name)} · ${fmt(val(s, k))}`, x: f.c[0], y: f.c[1] - 12 };
    });
    data.forEach((d, i) => {  // greedy de-overlap: push a label down/up until it clears earlier ones
      const w = d.txt.length * 6.2;
      for (let tries = 0; tries < 8; tries++) {
        const hit = data.slice(0, i).find(o => Math.abs(o.x - d.x) < (w + o.txt.length * 6.2) / 2 + 4 && Math.abs(o.y - d.y) < 14);
        if (!hit) break;
        d.y = hit.y + (d.f.c[1] >= hit.f.c[1] ? 15 : -15);
      }
    });
    gLabels.selectAll("text").data(data, d => d.s).join(
      en => en.append("text").attr("class", "lbl").attr("text-anchor", "middle").attr("opacity", 0)
        .attr("x", d => d.x).attr("y", d => d.y).text(d => d.txt)
        .call(en => en.transition().delay(T(800)).duration(T(400)).attr("opacity", 1)),
      up => up.text(d => d.txt).transition().duration(T(300)).attr("x", d => d.x).attr("y", d => d.y),
      ex => ex.remove());
  }

  function drawLegend(maxV, maxD, sD, sS, medV, medD) {
    const el = $("#legend");
    const nodataKey = `<span><i class="nodata"></i>Sin programas recopilados</span>`;
    const tickF = v => fmt(v);
    if (S.mode === "both") {
      const R = ramp().bi, z = css("--zero");
      let cells = "";
      for (let s = 2; s >= 0; s--) for (let d = 0; d < 3; d++) cells += `<i style="background:${R[s][d] || z}"></i>`;
      el.innerHTML = `<span class="ttl">Demanda × oferta</span><div class="bivar"><span class="ax-y">Oferta →</span>
        <div class="cells">${cells}</div><span class="ax-x">Demanda →</span></div>
        <div class="keys" style="margin-top:4px"><span>sin · baja · alta</span>${nodataKey}</div>`;
      return;
    }
    const sc = S.mode === "demand" ? sD : sS, max = S.mode === "demand" ? maxV : maxD;
    const stops = d3.range(0, 1.0001, 0.1).map(t => sc(t * t * max)).join(",");
    const ttl = S.mode === "demand"
      ? "Vacantes que la piden" : "Programas de asignatura";
    el.innerHTML = `<span class="ttl">${ttl}</span><div class="bar" style="background:linear-gradient(90deg,${stops})"></div>
      <div class="ticks"><span>${tickF(0)}</span><span>${tickF(max / 4)}</span><span>${tickF(max)}</span></div>
      <div class="keys"><span><i class="zero"></i>Ninguna</span>${S.mode === "supply" ? nodataKey : ""}
      <span><svg width="12" height="12"><circle cx="6" cy="6" r="5" fill="${css(S.mode === "demand" ? "--d" : "--s")}"/></svg>${S.mode === "demand" ? "Ciudad" : "Plantel"}</span></div>`;
  }

  // ── tooltip ───────────────────────────────────────────────────────────────
  const tip = $("#tip");
  function showTip(e, html) {
    tip.innerHTML = html; tip.hidden = false;
    const w = tip.offsetWidth, h = tip.offsetHeight;
    let x = e.clientX + 14, y = e.clientY + 14;
    if (x + w > innerWidth - 8) x = e.clientX - w - 14;
    if (y + h > innerHeight - 8) y = e.clientY - h - 14;
    tip.style.left = x + "px"; tip.style.top = y + "px";
  }
  function hideTip() { tip.hidden = true; }
  function stateTip(s) {
    const st = lastStates[s];
    return `<b>${esc(st.name)}</b>
      <div class="r"><span><i class="sw d"></i>Vacantes</span><span>${fmt(st.v)}</span></div>
      <div class="r" style="margin-top:6px"><span><i class="sw s"></i>Programas de asignatura</span><span>${st.nodata ? "—" : fmt(st.d)}</span></div>
      ${st.nodata ? `<div class="muted">Sin programas recopilados en este estado</div>` : ""}
      <div class="muted" style="margin-top:6px">${S.focus === s ? "Clic para volver a todo México" : "Clic para ver el detalle"}</div>`;
  }
  function dotTip(d) {
    const st = d.st != null ? D.states[d.st] : "";
    return `<b>${esc(d.name)}</b><div class="muted">${esc(st)}</div>
      <div class="r" style="margin-top:4px"><span><i class="sw ${d.k}"></i>${d.k === "d" ? "Vacantes" : "Programas de asignatura"}</span><span>${fmt(d.n)}</span></div>`;
  }

  // ── panel ─────────────────────────────────────────────────────────────────
  function topCounts(arr, keyFn, n) {
    const m = new Map();
    arr.forEach(x => { const ks = keyFn(x); (Array.isArray(ks) ? ks : [ks]).forEach(k => { if (k !== "" && k != null) m.set(k, (m.get(k) || 0) + 1); }); });
    return [...m].sort((a, b) => b[1] - a[1]).slice(0, n);
  }
  function blist(id, title, unit, rows, cls, labelFn) {
    const open = S.expanded.has(id), shown = rows.slice(0, open ? 15 : 6), max = rows[0] ? rows[0][1] : 1;
    if (!rows.length) return "";
    return `<div class="blist ${cls}"><h4>${title}<small>${unit}</small></h4>${shown.map(([k, n], i) => `<div class="brow">
      <span class="t" title="${esc(labelFn(k))}">${esc(labelFn(k))}</span><span class="n">${fmt(n)}</span>
      <div class="track"><div class="fill" style="width:${(n / max) * 100}%;animation-delay:${i * 30}ms"></div></div></div>`).join("")}
      ${rows.length > 6 ? `<button class="more" data-x="${id}">${open ? "Ver menos" : "Ver más"}</button>` : ""}</div>`;
  }
  let kpiPrev = {};
  function renderPanel() {
    const r = result();
    const vs = inScopeVac(r), ds = inScopeDoc(r);
    const f = S.focus;
    $("#scopeEyebrow").textContent = f < 0 ? "Ámbito · todo el país" : "Ámbito · estado (" + (D.region[f] || "") + ")";
    $("#scopeName").textContent = f < 0 ? "México" : D.states[f];
    $("#resetState").hidden = f < 0;
    const vt = f < 0 ? D.meta.n_vacancies_total : D.jobsTotal[f];
    const dt = f < 0 ? D.meta.n_syllabi_total : sylTot()[f];
    const emps = new Set(vs.map(v => D.vac.e[v])).size;
    const camps = new Set(ds.map(d => D.docs.p[d])).size;
    const degs = new Set(ds.flatMap(d => D.docs.d[d])).size;
    const K = [
      { k: "v", c: "d", v: vs.length, l: "Vacantes que la piden", x: plural(new Set(vs.map(v => D.vac.c[v])).size, "ciudad", "ciudades") },
      { k: "e", c: "d", v: emps, l: "Empleadores", x: "" },
      { k: "d", c: "s", v: ds.length, l: "Programas de asignatura", x: dt ? plural(new Set(ds.map(d => D.docs.a[d])).size, "asignatura", "asignaturas distintas") : "Sin programas recopilados" },
      { k: "p", c: "s", v: camps, l: "Planteles · carreras", x: plural(degs, "carrera", "carreras", "") },
    ];
    $("#kpis").innerHTML = K.map(o => `<div class="kpi ${o.c}"><div class="v" data-k="${o.k}">${fmt(kpiPrev[o.k] ?? o.v)}</div><div class="l">${o.l}</div><div class="x">${o.x}</div></div>`).join("");
    K.forEach(o => {
      const el = $(`.kpi .v[data-k="${o.k}"]`), from = kpiPrev[o.k] ?? o.v;
      d3.select(el).transition().duration(T(700)).ease(d3.easeCubicOut)
        .tween("t", () => t => { el.textContent = fmt(from + (o.v - from) * t); });
      kpiPrev[o.k] = o.v;
    });
    document.querySelectorAll(".tabs button").forEach(b => b.classList.toggle("on", b.dataset.tab === S.tab));
    let h = "";
    if (S.tab === "demand") {
      if (!vs.length) h = `<p class="empty">Ninguna vacante ${f < 0 ? "" : "de este estado "}menciona la selección.</p>`;
      else {
        h += blist("occ", "Ocupaciones (SINCO)", "vacantes", topCounts(vs, v => D.vac.o[v], 15), "d", k => D.occupations[k]);
        h += blist("tit", "Puestos más frecuentes", "vacantes", topCounts(vs, v => D.vac.t[v], 15), "d", k => D.titles[k]);
        h += blist("ind", "Industria (SCIAN)", "vacantes", topCounts(vs, v => D.vac.i[v], 15), "d", k => D.industries[k]);
        h += blist("emp", "Empleadores", "vacantes", topCounts(vs, v => D.vac.e[v], 15), "d", k => D.employers[k]);
        h += blist("cty", "Ciudades", "vacantes", topCounts(vs, v => D.vac.c[v], 15), "d",
          k => (D.cities[k] || "Sin ciudad") + (f < 0 && D.cityState[k] != null ? " · " + short(D.states[D.cityState[k]]) : ""));
      }
    } else {
      if (dt === 0) h = `<p class="empty">No se recopilaron programas de estudio de planteles de este estado${S.offered ? "" : ". Activa la casilla bajo el mapa para contar los programas nacionales que también se publican aquí"}.</p>`;
      else if (!ds.length) h = `<p class="empty">Ningún programa de asignatura ${f < 0 ? "" : "de este estado "}enseña la selección.</p>`;
      else {
        h += blist("deg", "Carreras", "programas", topCounts(ds, d => D.docs.d[d], 15), "s", k => D.degrees[k]);
        h += blist("crs", "Asignaturas", "programas", topCounts(ds, d => D.docs.a[d], 15), "s", k => D.courses[k]);
        h += blist("cmp", "Planteles", "programas", topCounts(ds, d => D.docs.p[d], 15), "s",
          k => D.campuses[k] + (f < 0 || D.campusState[k] !== f ? " · " + short(D.states[D.campusState[k]]) : ""));
      }
    }
    $("#lists").innerHTML = h;
  }
  $("#lists").addEventListener("click", e => {
    const b = e.target.closest(".more"); if (!b) return;
    S.expanded.has(b.dataset.x) ? S.expanded.delete(b.dataset.x) : S.expanded.add(b.dataset.x);
    renderPanel();
  });
  document.querySelectorAll(".tabs button").forEach(b => b.addEventListener("click", () => { S.tab = b.dataset.tab; renderPanel(); }));

  // ── ranking table ─────────────────────────────────────────────────────────
  let sortKey = null;
  function renderRank() {
    const st = lastStates;
    const key = sortKey || (S.mode === "supply" ? "d" : "v");
    const rows = st.slice().sort((a, b) => (key === "name" ? a.name.localeCompare(b.name, "es")
      : (b[key] - a[key]) || (b.v - a.v)));
    const mv = d3.max(st, s => s.v) || 1, md = d3.max(st, s => s.d) || 1;
    const th = (k, label) => `<th data-k="${k}" class="${key === k ? "sorted" : ""}">${label}</th>`;
    $("#rank").innerHTML = `<thead><tr>${th("name", "Estado")}<th>Región</th>${th("v", "Vacantes")}${th("d", "Programas")}</tr></thead>
      <tbody>${rows.map(s => `<tr data-s="${s.s}" class="${S.focus === s.s ? "focus" : ""}"><td>${esc(s.name)}</td><td class="rg">${esc(D.region[s.s])}</td>
        <td><div class="cellbar"><span class="n">${fmt(s.v)}</span><div class="track"><div class="fill d" style="width:${s.v / mv * 100}%"></div></div></div></td>
        <td>${s.nodata ? `<span class="na">sin datos</span>` : `<div class="cellbar"><span class="n">${fmt(s.d)}</span><div class="track"><div class="fill s" style="width:${s.d / md * 100}%"></div></div></div>`}</td></tr>`).join("")}</tbody>`;
  }
  $("#rank").addEventListener("click", e => {
    const h = e.target.closest("th[data-k]");
    if (h) { sortKey = h.dataset.k; renderRank(); return; }
    const tr = e.target.closest("tr[data-s]");
    if (tr) setFocus(S.focus === +tr.dataset.s ? -1 : +tr.dataset.s, true);
  });

  // ── breakdown: selected skills in scope, and the most frequent skills in scope ──
  function renderBreakdown() {
    const r = result(), f = S.focus, scope = f < 0 ? "México" : D.states[f];
    const inV = v => f < 0 || D.vac.s[v] === f;
    const inD = d => f < 0 || (S.offered ? docOffer(d).includes(f) : D.docs.s[d] === f);
    let h = "";
    if (S.sel.length) {
      $("#breakHint").textContent = "En " + scope;
      h += `<table class="brk"><thead><tr><th>Habilidad</th><th style="text-align:right">Vacantes</th><th style="text-align:right">Programas</th><th></th></tr></thead><tbody>`;
      S.sel.forEach(x => {
        const ms = x.t === "c" ? [x.i] : famMembers[x.i];
        const mv = new Set(), md = new Set();
        ms.forEach(c => { D.jobLinks[c].forEach(v => inV(v) && mv.add(v)); D.sylLinks[c].forEach(d => inD(d) && md.add(d)); });
        const name = x.t === "c" ? C.es[x.i] : D.families[x.i];
        const sub = x.t === "c" ? D.families[C.fam[x.i]] : `Familia · ${fmt(ms.length)} habilidades`;
        h += `<tr><td>${esc(name)}<div class="fm">${esc(sub)}</div></td><td class="n2">${fmt(mv.size)}</td><td class="n2">${fmt(md.size)}</td>
          <td><button data-t="${x.t}" data-i="${x.i}" aria-label="Quitar">×</button></td></tr>`;
      });
      h += `</tbody></table>`;
    } else $("#breakHint").textContent = "Elige una en el buscador, o agrega una de abajo";
    // most frequent skills in scope; with a selection, the skills that appear in the SAME postings / syllabi
    inverse();
    const vs = inScopeVac(r, f), ds = inScopeDoc(r, f);
    const top = (list, idx, n) => { const m = new Map(); list.forEach(x => idx[x].forEach(c => { if (!r.cs.has(c)) m.set(c, (m.get(c) || 0) + 1); }));
      return [...m].sort((a, b) => b[1] - a[1]).slice(0, n); };
    const tv = top(vs, vacConcepts, 8), td = top(ds, docConcepts, 8);
    const col = (title, rows, cls, unit) => `<div class="blist ${cls}"><h4>${title}<small>${unit}</small></h4>${rows.length ? rows.map(([c, n], i) =>
      `<div class="brow"><span class="t"><button class="rchip" data-i="${c}" style="border:0;padding:0;background:none">+ ${esc(C.es[c])}</button></span><span class="n">${fmt(n)}</span>
       <div class="track"><div class="fill" style="width:${n / rows[0][1] * 100}%;animation-delay:${i * 30}ms"></div></div></div>`).join("")
      : `<p class="empty">Sin coincidencias en este ámbito.</p>`}</div>`;
    const withSel = r.cs.size > 0;
    h += `<div class="ex"><h4>${withSel ? `Habilidades que aparecen junto con la selección en ${esc(scope)}` : `Habilidades AM más frecuentes en ${esc(scope)}`}</h4><div class="cols">
      <div>${col(withSel ? "Se piden en las mismas vacantes" : "En vacantes", tv, "d", "vacantes")}</div>
      <div>${col(withSel ? "Se enseñan en los mismos programas" : "En programas TecNM", td, "s", "programas")}</div></div></div>`;
    $("#breakdown").innerHTML = h;
    renderExamples();
  }
  $("#breakdown").addEventListener("click", e => {
    const b = e.target.closest("button"); if (!b) return;
    if (b.classList.contains("rchip")) add({ t: "c", i: +b.dataset.i }); else remove(b.dataset.t, +b.dataset.i);
  });

  let exLoading = false;
  function renderExamples() {
    const cs = S.sel.filter(x => x.t === "c").slice(0, 2).map(x => x.i);
    const el = $("#examples");
    if (!cs.length) { el.innerHTML = ""; return; }
    if (!window.AM_EXAMPLES) {
      el.innerHTML = `<p class="empty">Cargando ejemplos…</p>`;
      if (!exLoading) { exLoading = true; const s = document.createElement("script"); s.src = "data/examples.js"; s.onload = renderExamples; document.body.appendChild(s); }
      return;
    }
    const E = window.AM_EXAMPLES;
    el.innerHTML = `<div class="ex">${cs.map(c => `<div><h4>Cómo aparece «${esc(C.es[c])}»</h4><div class="cols">
      <div class="col d"><b>En vacantes</b>${E.j[c].length ? E.j[c].map(t => `<q>${esc(t)}</q>`).join("") : "<span>No aparece en vacantes.</span>"}</div>
      <div class="col s"><b>En programas de estudio</b>${E.s[c].length ? E.s[c].map(t => `<q>${esc(t)}</q>`).join("") : "<span>No aparece en programas del TecNM.</span>"}</div>
      </div></div>`).join("")}</div>`;
  }

  // ── controls ──────────────────────────────────────────────────────────────
  const NOTE = {
    demand: "Color: vacantes que mencionan la selección. Puntos: ciudades (tamaño = vacantes).",
    supply: "Color: programas de asignatura del TecNM que la enseñan. Puntos: planteles. Rayado: estado sin programas recopilados.",
    both: "Cruce: cada eje se divide en sin / baja / alta (alta = arriba de la mediana de los estados donde aparece).",
  };
  function setMode(m, fromTour) {
    if (!fromTour) stopTour();
    S.mode = m;
    if (m !== "both") S.tab = m;
    document.querySelectorAll("[data-mode]").forEach(b => b.classList.toggle("on", b.dataset.mode === m));
    update({ animate: true, keepTour: true });
  }
  document.querySelectorAll("[data-mode]").forEach(b => b.addEventListener("click", () => setMode(b.dataset.mode)));
  $("#offered").addEventListener("change", e => { S.offered = e.target.checked; update({ animate: true }); });
  $("#resetState").addEventListener("click", () => setFocus(-1));
  function setFocus(s, scrollToMap) {
    S.focus = s;
    update({ animate: false });
    if (scrollToMap && innerWidth < 1100) $(".panel").scrollIntoView({ behavior: "smooth" });
  }

  // guided tour: demand → supply → both
  const TOUR = [
    { m: "demand", b: "1 de 3 · Dónde la piden", t: "Vacantes que mencionan la selección, por estado y ciudad." },
    { m: "supply", b: "2 de 3 · Dónde se enseña", t: "Programas de asignatura del TecNM vinculados, por estado y plantel." },
    { m: "both", b: "3 de 3 · Las dos a la vez", t: "Dónde coinciden la demanda y la oferta, y dónde no." },
  ];
  function startTour() {
    stopTour();
    tourStep = 0;
    $("#playBtn").classList.add("on"); $("#playBtn span").textContent = "Detener";
    const run = () => {
      if (tourStep >= TOUR.length) { stopTour(); return; }
      const st = TOUR[tourStep];
      $("#caption").innerHTML = `<b>${st.b}</b><span>${st.t}</span>`;
      $("#caption").hidden = false;
      setMode(st.m, true);
      tourStep++;
      tourTimer = setTimeout(run, 3800);
    };
    run();
  }
  function stopTour() {
    clearTimeout(tourTimer); tourTimer = null;
    if (tourStep >= 0) { tourStep = -1; $("#caption").hidden = true; }
    $("#playBtn").classList.remove("on"); $("#playBtn span").textContent = "Recorrido";
  }
  $("#playBtn").addEventListener("click", () => (tourTimer ? stopTour() : startTour()));

  // ── URL hash: shareable views ─────────────────────────────────────────────
  function writeHash() {
    const p = new URLSearchParams();
    if (S.sel.length) p.set("h", S.sel.map(x => (x.t === "c" ? C.id[x.i] : "f" + x.i)).join(","));
    if (S.mode !== "demand") p.set("m", S.mode);
    if (S.offered) p.set("o", "1");
    if (S.focus >= 0) p.set("e", D.states[S.focus]);
    const h = p.toString();
    history.replaceState(null, "", h ? "#" + h : location.pathname + location.search);
  }
  function readHash() {
    const p = new URLSearchParams(location.hash.slice(1));
    S.sel = (p.get("h") || "").split(",").filter(Boolean).map(x => (x[0] === "f" && /^f\d+$/.test(x)
      ? { t: "f", i: +x.slice(1) } : CIDX.has(x) ? { t: "c", i: CIDX.get(x) } : null))
      .filter(x => x && (x.t === "c" || x.i < D.families.length));
    S.mode = ["demand", "supply", "both"].includes(p.get("m")) ? p.get("m") : "demand";
    S.tab = S.mode === "supply" ? "supply" : "demand";
    S.offered = p.get("o") === "1";
    S.focus = D.states.indexOf(p.get("e") || "");
    document.querySelectorAll("[data-mode]").forEach(b => b.classList.toggle("on", b.dataset.mode === S.mode));
    $("#offered").checked = S.offered;
    touredOnce = S.sel.length > 0;
  }

  // ── update ────────────────────────────────────────────────────────────────
  function update({ animate = false, keepTour = false } = {}) {
    if (!keepTour && tourTimer && !animate) stopTour();
    const names = S.sel.map(x => (x.t === "c" ? C.es[x.i] : D.families[x.i]));
    $("#mapTitle").textContent = !names.length ? "Toda la manufactura avanzada"
      : names.length <= 2 ? names.join(" + ") : `${names[0]} + ${names.length - 1} más`;
    $("#modeNote").textContent = NOTE[S.mode];
    renderChips();
    drawMap(animate);
    renderPanel();
    renderRank();
    renderBreakdown();
    writeHash();
  }

  // about dialog
  $("#aboutBody").innerHTML = `
    <p>Este atlas cruza dos fuentes mediante la <b>taxonomía de habilidades de manufactura avanzada (AM) verificada</b>
      (${fmt(D.meta.n_concepts)} conceptos, construida con el marco de competencias del NIST AMS 600-20 y validada por expertos).</p>
    <ul>
      <li><b>Demanda:</b> ${fmt(D.meta.n_vacancies_total)} vacantes de Indeed México (junio de 2026); ${fmt(D.meta.n_vacancies_am)} mencionan al menos una habilidad AM.
        Una vacante cuenta una vez aunque mencione varias habilidades seleccionadas.</li>
      <li><b>Oferta:</b> ${fmt(D.meta.n_syllabi_total)} programas de asignatura publicados por planteles del TecNM; ${fmt(D.meta.n_syllabi_am)} enseñan al menos una habilidad AM.
        Un programa se asigna al estado del plantel que lo publica. Como muchos programas del TecNM son nacionales,
        la casilla bajo el mapa permite contarlos también en los estados que publican el mismo archivo.</li>
      <li>Los estados <b>rayados</b> no tienen programas recopilados: no significa que no se enseñe la habilidad allí.</li>
      <li>Las sugerencias de <b>habilidades similares</b> provienen de la similitud semántica entre conceptos (embeddings);
        «más amplias» y «más específicas» provienen de la jerarquía de la taxonomía.</li>
    </ul>
    <p>Los datos agregados se generan con <code>build/build_data.py</code> a partir del conjunto de datos del proyecto.</p>`;
  $("#aboutBtn").addEventListener("click", () => $("#about").showModal());

  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => update());
  addEventListener("hashchange", () => { readHash(); update({ animate: true }); });

  readHash();
  // first paint: states sweep in from the west
  statePaths.attr("fill", css("--zero"));
  update({ animate: true });
})();
