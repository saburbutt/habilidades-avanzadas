/* Atlas de habilidades de manufactura avanzada — static dashboard (no build step, no server).
   Data: data/data.js (window.AM_DATA), data/geo.js (window.AM_GEO), data/examples.js (lazy). Text: i18n.js. */
(() => {
  "use strict";
  const D = window.AM_DATA, G = window.AM_GEO, I = window.I18N, X = I.X;
  const C = D.concepts, NC = C.id.length, NS = D.states.length;
  const NV = D.vac.s.length, ND = D.docs.s.length;
  const nf = new Intl.NumberFormat("es-MX");
  const fmt = v => nf.format(Math.round(v));
  const $ = s => document.querySelector(s);
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const T = ms => (reduceMotion ? 0 : ms);

  const SHORT = { "Ciudad de México": "CDMX", "Estado de México": "Edomex", "Baja California Sur": "BCS",
    "Baja California": "BC", "San Luis Potosí": "SLP", "Quintana Roo": "Q. Roo", "Aguascalientes": "Ags." };
  const short = s => SHORT[s] || s;
  const REGION_EN = { "Norte": "North", "Centro-Occidente": "Centre-West", "Centro": "Centre", "Sur-Sureste": "South-Southeast" };
  const region = s => X(D.region[s], REGION_EN[D.region[s]] || D.region[s]);
  const count = (n, es1, esN, en1, enN) => `${fmt(n)} ${n === 1 ? X(es1, en1) : X(esN, enN)}`;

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

  // accent-insensitive text
  const strip = s => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const nEs = C.es.map(strip), nEn = C.en.map(strip), nAl = C.alias.map(strip);
  const nFam = D.families.map((f, i) => strip(f + " | " + ((D.en && D.en.families[i]) || "")));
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
             s: ["#cde2fb", "#9ec5f4", "#6da7ec", "#3987e5", "#256abf", "#184f95", "#0d366b"] },
    dark: { d: ["#4a2414", "#7a3618", "#a8461c", "#d95926", "#ec7c4c", "#f4a37c", "#f9c9ae"],
            s: ["#14294a", "#1c3f72", "#24589d", "#3987e5", "#5f9fe9", "#8cbaf0", "#b9d5f6"] },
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
  const selName = x => (x.t === "c" ? I.concept(x.i) : I.family(x.i));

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
    const en = I.lang === "en";
    const out = [];
    for (let i = 0; i < NC; i++) {
      const hay = nEs[i] + " | " + nEn[i] + " | " + nAl[i];
      if (!toks.every(t => hay.includes(t))) continue;
      const a = en ? nEn[i] : nEs[i], b = en ? nEs[i] : nEn[i];   // the shown language ranks first
      let sc = a === nq ? 1000 : a.startsWith(nq) ? 600 : (" " + a).includes(" " + nq) ? 420 : b.startsWith(nq) ? 380
        : a.includes(nq) ? 260 : b.includes(nq) ? 200 : 120;
      sc += Math.log1p(nVac[i] + 3 * nSyl[i]) * 22 - a.length * 0.4;
      out.push([sc, i]);
    }
    out.sort((a, b) => b[0] - a[0]);
    const fams = D.families.map((_, f) => f).filter(f => toks.every(t => nFam[f].includes(t)))
      .sort((a, b) => famVac[b] - famVac[a]).slice(0, 3);
    return { concepts: out.slice(0, 9).map(x => x[1]), families: fams, nq };
  }
  const isSel = (t, i) => S.sel.some(x => x.t === t && x.i === i);
  function counts(v, d) {
    return `<div class="counts"><span title="${X("vacantes", "job postings")}"><i class="sw d"></i>${fmt(v)}</span><span title="${X("programas de asignatura", "course syllabi")}"><i class="sw s"></i>${fmt(d)}</span></div>`;
  }
  function renderSuggest() {
    const r = search(q.value);
    sugItems = [];
    let h = "";
    if (r.concepts.length) {
      h += `<div class="sg-head">${r.nq ? X("Habilidades", "Skills") : X("Más frecuentes", "Most frequent")} <span style="float:right">${X("vacantes · programas", "postings · syllabi")}</span></div>`;
      r.concepts.forEach(i => {
        const k = sugItems.push({ t: "c", i }) - 1;
        const other = I.lang === "en" ? C.es[i] : C.en[i];
        h += `<div class="sg${isSel("c", i) ? " added" : ""}" role="option" data-k="${k}" id="sg${k}">
          <div class="nm">${hl(I.concept(i), r.nq)}</div>${counts(nVac[i], nSyl[i])}
          <div class="meta">${esc(I.family(C.fam[i]))}${other && strip(other) !== strip(I.concept(i)) ? " · " + esc(other) : ""}</div></div>`;
      });
    }
    if (r.families.length) {
      h += `<div class="sg-head">${X("Familias completas", "Whole families")}</div>`;
      r.families.forEach(f => {
        const k = sugItems.push({ t: "f", i: f }) - 1;
        h += `<div class="sg${isSel("f", f) ? " added" : ""}" role="option" data-k="${k}" id="sg${k}">
          <div class="nm">${hl(I.family(f), r.nq)}</div>${counts(famVac[f], famSyl[f])}
          <div class="meta">${X("Familia", "Family")} · ${count(famMembers[f].length, "habilidad", "habilidades", "skill", "skills")}</div></div>`;
      });
    }
    if (!sugItems.length) h = `<div class="sg-empty">${X(`Sin coincidencias para “${esc(q.value)}”. Prueba con otra palabra o en inglés.`,
      `No matches for “${esc(q.value)}”. Try another word, or Spanish.`)}</div>`;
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
      const name = selName(x);
      return `<span class="chip${x.t === "f" ? " fam" : ""}">${x.t === "f" ? `<small>${X("Familia", "Family")}</small> ` : ""}${esc(name)}
        <button aria-label="${X("Quitar", "Remove")} ${esc(name)}" data-t="${x.t}" data-i="${x.i}">×</button></span>`;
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
      `<button class="rchip" data-i="${c}" title="${esc(I.family(C.fam[c]))} — ${fmt(nVac[c])} ${X("vacantes", "postings")} · ${fmt(nSyl[c])} ${X("programas", "syllabi")}">+ ${esc(I.concept(c))} <b>${fmt(nVac[c])} · ${fmt(nSyl[c])}</b></button>`).join("")}</div></div>` : "";
    el.innerHTML = row(X("Similares", "Similar"), sim) + row(X("Más amplias", "Broader"), par) + row(X("Más específicas", "Narrower"), chi) +
      `<div class="rel-row"><span></span><span class="hint">${X("Números: vacantes · programas. Clic para agregar a la búsqueda.", "Numbers: postings · syllabi. Click to add to the search.")}</span></div>`;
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

  function seqScale(rampArr, max) {
    const interp = d3.interpolateRgbBasis(rampArr);
    return d3.scaleSequentialSqrt(t => interp(0.04 + 0.96 * t)).domain([0, max || 1]);
  }

  function drawMap(animate) {
    const r = result(), states = byState(r);
    lastStates = states;
    const maxV = d3.max(states, s => s.v), maxD = d3.max(states, s => (s.nodata ? 0 : s.d));
    const sD = seqScale(ramp().d, maxV), sS = seqScale(ramp().s, maxD);
    const zero = css("--zero"), nod = css("--nodata");
    const fill = st => (S.mode === "demand" ? (st.v ? sD(st.v) : zero) : st.nodata ? nod : st.d ? sS(st.d) : zero);
    statePaths.transition().duration(T(animate ? 650 : 250)).delay(d => (animate ? T(d.x / W * 520) : 0)).ease(d3.easeCubicOut)
      .attr("fill", d => fill(states[d.s]));
    nodataPaths.transition().duration(T(300)).attr("opacity", d => (states[d.s].nodata && S.mode === "supply" ? 1 : 0));
    gOutline.selectAll("path").data(S.focus >= 0 ? feats.filter(f => f.s === S.focus) : [], d => d.s)
      .join(en => en.append("path").attr("class", "focus-outline").attr("d", d => path(d.f)).attr("opacity", 0)
        .call(e => e.transition().duration(T(250)).attr("opacity", 1)));
    drawDots(r, animate);
    drawLabels(states);
    drawLegend(S.mode === "demand" ? sD : sS, S.mode === "demand" ? maxV : maxD);
  }

  function dotData(r) {
    if (S.mode === "demand") {
      const m = new Map();
      r.vacs.forEach(v => { const c = D.vac.c[v]; if (D.cityLL[c]) m.set(c, (m.get(c) || 0) + 1); });
      return [...m].map(([c, n]) => ({ id: "c" + c, k: "d", n, ll: D.cityLL[c], name: D.cities[c], st: D.cityState[c] }));
    }
    const m = new Map();
    r.docs.forEach(d => { const p = D.docs.p[d]; if (D.campusLL[p]) m.set(p, (m.get(p) || 0) + 1); });
    return [...m].map(([p, n]) => ({ id: "p" + p, k: "s", n, ll: D.campusLL[p], p, st: D.campusState[p] }));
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
    const top = states.filter(s => s[k] && !(k === "d" && s.nodata)).sort((a, b) => b[k] - a[k]).slice(0, 3);
    const data = top.map(s => {
      const f = feats.find(f => f.s === s.s);
      return { s: s.s, f, txt: `${short(s.name)} · ${fmt(s[k])}`, x: f.c[0], y: f.c[1] - 12 };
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

  function drawLegend(sc, max) {
    const dem = S.mode === "demand";
    const stops = d3.range(0, 1.0001, 0.1).map(t => sc(t * t * max)).join(",");
    $("#legend").innerHTML = `<span class="ttl">${dem ? X("Vacantes que la piden", "Postings that ask for it") : X("Programas de asignatura", "Course syllabi")}</span>
      <div class="bar" style="background:linear-gradient(90deg,${stops})"></div>
      <div class="ticks"><span>${fmt(0)}</span><span>${fmt(max / 4)}</span><span>${fmt(max)}</span></div>
      <div class="keys"><span><i class="zero"></i>${X("Ninguna", "None")}</span>${dem ? "" : `<span><i class="nodata"></i>${X("Sin programas recopilados", "No syllabi collected")}</span>`}
      <span><svg width="12" height="12"><circle cx="6" cy="6" r="5" fill="${css(dem ? "--d" : "--s")}"/></svg>${dem ? X("Ciudad", "City") : X("Plantel", "Campus")}</span></div>`;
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
      <div class="r"><span><i class="sw d"></i>${X("Vacantes", "Job postings")}</span><span>${fmt(st.v)}</span></div>
      <div class="r" style="margin-top:6px"><span><i class="sw s"></i>${X("Programas de asignatura", "Course syllabi")}</span><span>${st.nodata ? "—" : fmt(st.d)}</span></div>
      ${st.nodata ? `<div class="muted">${X("Sin programas recopilados en este estado", "No syllabi collected in this state")}</div>` : ""}
      <div class="muted" style="margin-top:6px">${S.focus === s ? X("Clic para volver a todo México", "Click to go back to all of Mexico") : X("Clic para ver el detalle", "Click for details")}</div>`;
  }
  function dotTip(d) {
    const st = d.st != null ? D.states[d.st] : "";
    const name = d.k === "d" ? d.name : I.campus(d.p);
    return `<b>${esc(name)}</b><div class="muted">${esc(st)}</div>
      <div class="r" style="margin-top:4px"><span><i class="sw ${d.k}"></i>${d.k === "d" ? X("Vacantes", "Job postings") : X("Programas de asignatura", "Course syllabi")}</span><span>${fmt(d.n)}</span></div>`;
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
      ${rows.length > 6 ? `<button class="more" data-x="${id}">${open ? X("Ver menos", "Show less") : X("Ver más", "Show more")}</button>` : ""}</div>`;
  }
  let kpiPrev = {};
  function renderPanel() {
    const r = result();
    const vs = inScopeVac(r), ds = inScopeDoc(r);
    const f = S.focus;
    $("#scopeEyebrow").textContent = f < 0 ? X("Ámbito · todo el país", "Scope · whole country") : `${X("Ámbito · estado", "Scope · state")} (${region(f)})`;
    $("#scopeName").textContent = f < 0 ? I.mexico() : D.states[f];
    $("#resetState").hidden = f < 0;
    const dt = f < 0 ? D.meta.n_syllabi_total : sylTot()[f];
    const emps = new Set(vs.map(v => D.vac.e[v])).size;
    const camps = new Set(ds.map(d => D.docs.p[d])).size;
    const degs = new Set(ds.flatMap(d => D.docs.d[d])).size;
    const nCities = new Set(vs.map(v => D.vac.c[v])).size, nCourses = new Set(ds.map(d => D.docs.a[d])).size;
    const K = [
      { k: "v", c: "d", v: vs.length, l: X("Vacantes que la piden", "Postings that ask for it"),
        x: nCities ? X("en ", "in ") + count(nCities, "ciudad", "ciudades", "city", "cities") : "" },
      { k: "e", c: "d", v: emps, l: X("Empleadores", "Employers"), x: "" },
      { k: "d", c: "s", v: ds.length, l: X("Programas de asignatura", "Course syllabi"),
        x: !dt ? X("Sin programas recopilados", "No syllabi collected") : nCourses ? X("en ", "in ") + count(nCourses, "asignatura", "asignaturas distintas", "course", "distinct courses") : "" },
      { k: "p", c: "s", v: camps, l: X("Planteles · carreras", "Campuses · degrees"), x: degs ? count(degs, "carrera", "carreras", "degree", "degrees") : "" },
    ];
    $("#kpis").innerHTML = K.map(o => `<div class="kpi ${o.c}"><div class="v" data-k="${o.k}">${fmt(kpiPrev[o.k] ?? o.v)}</div><div class="l">${o.l}</div><div class="x">${o.x}</div></div>`).join("");
    K.forEach(o => {
      const el = $(`.kpi .v[data-k="${o.k}"]`), from = kpiPrev[o.k] ?? o.v;
      d3.select(el).transition().duration(T(700)).ease(d3.easeCubicOut)
        .tween("t", () => t => { el.textContent = fmt(from + (o.v - from) * t); });
      kpiPrev[o.k] = o.v;
    });
    document.querySelectorAll(".tabs button").forEach(b => b.classList.toggle("on", b.dataset.tab === S.tab));
    const pu = X("vacantes", "postings"), su = X("programas", "syllabi");
    let h = "";
    if (S.tab === "demand") {
      if (!vs.length) h = `<p class="empty">${f < 0 ? X("Ninguna vacante menciona la selección.", "No posting mentions the selection.") : X("Ninguna vacante de este estado menciona la selección.", "No posting in this state mentions the selection.")}</p>`;
      else {
        h += blist("occ", X("Ocupaciones (SINCO)", "Occupations (SINCO)"), pu, topCounts(vs, v => D.vac.o[v], 15), "d", k => I.occ(k));
        h += blist("tit", X("Puestos más frecuentes", "Most frequent job titles"), pu, topCounts(vs, v => D.vac.t[v], 15), "d", k => D.titles[k]);
        h += blist("ind", X("Industria (SCIAN)", "Industry (NAICS)"), pu, topCounts(vs, v => D.vac.i[v], 15), "d", k => I.ind(k));
        h += blist("emp", X("Empleadores", "Employers"), pu, topCounts(vs, v => D.vac.e[v], 15), "d", k => D.employers[k]);
        h += blist("cty", X("Ciudades", "Cities"), pu, topCounts(vs, v => D.vac.c[v], 15), "d",
          k => (D.cities[k] || X("Sin ciudad", "No city")) + (f < 0 && D.cityState[k] != null ? " · " + short(D.states[D.cityState[k]]) : ""));
      }
    } else {
      if (dt === 0) h = `<p class="empty">${X("No se recopilaron programas de estudio de planteles de este estado", "No syllabi were collected from campuses in this state")}${S.offered ? "" :
        X(". Activa la casilla bajo el mapa para contar los programas nacionales que también se publican aquí", ". Tick the box under the map to count national syllabi also published here")}.</p>`;
      else if (!ds.length) h = `<p class="empty">${f < 0 ? X("Ningún programa de asignatura enseña la selección.", "No syllabus teaches the selection.") : X("Ningún programa de asignatura de este estado enseña la selección.", "No syllabus in this state teaches the selection.")}</p>`;
      else {
        h += blist("deg", X("Carreras", "Degrees"), su, topCounts(ds, d => D.docs.d[d], 15), "s", k => I.degree(k));
        h += blist("crs", X("Asignaturas", "Courses"), su, topCounts(ds, d => D.docs.a[d], 15), "s", k => I.course(k));
        h += blist("cmp", X("Planteles", "Campuses"), su, topCounts(ds, d => D.docs.p[d], 15), "s",
          k => I.campus(k) + (f < 0 || D.campusState[k] !== f ? " · " + short(D.states[D.campusState[k]]) : ""));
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
    const rows = st.slice().sort((a, b) => (key === "name" ? a.name.localeCompare(b.name, "es") : (b[key] - a[key]) || (b.v - a.v)));
    const mv = d3.max(st, s => s.v) || 1, md = d3.max(st, s => s.d) || 1;
    const th = (k, label) => `<th data-k="${k}" class="${key === k ? "sorted" : ""}">${label}</th>`;
    $("#rank").innerHTML = `<thead><tr>${th("name", X("Estado", "State"))}<th>${X("Región", "Region")}</th>${th("v", X("Vacantes", "Postings"))}${th("d", X("Programas", "Syllabi"))}</tr></thead>
      <tbody>${rows.map(s => `<tr data-s="${s.s}" class="${S.focus === s.s ? "focus" : ""}"><td>${esc(s.name)}</td><td class="rg">${esc(region(s.s))}</td>
        <td><div class="cellbar"><span class="n">${fmt(s.v)}</span><div class="track"><div class="fill d" style="width:${s.v / mv * 100}%"></div></div></div></td>
        <td>${s.nodata ? `<span class="na">${X("sin datos", "no data")}</span>` : `<div class="cellbar"><span class="n">${fmt(s.d)}</span><div class="track"><div class="fill s" style="width:${s.d / md * 100}%"></div></div></div>`}</td></tr>`).join("")}</tbody>`;
  }
  $("#rank").addEventListener("click", e => {
    const h = e.target.closest("th[data-k]");
    if (h) { sortKey = h.dataset.k; renderRank(); return; }
    const tr = e.target.closest("tr[data-s]");
    if (tr) setFocus(S.focus === +tr.dataset.s ? -1 : +tr.dataset.s, true);
  });

  // ── breakdown: selected skills in scope, and the skills that appear with them ──
  function renderBreakdown() {
    const r = result(), f = S.focus, scope = f < 0 ? I.mexico() : D.states[f];
    const inV = v => f < 0 || D.vac.s[v] === f;
    const inD = d => f < 0 || (S.offered ? docOffer(d).includes(f) : D.docs.s[d] === f);
    let h = "";
    if (S.sel.length) {
      $("#breakHint").textContent = X("En ", "In ") + scope;
      h += `<table class="brk"><thead><tr><th>${X("Habilidad", "Skill")}</th><th style="text-align:right">${X("Vacantes", "Postings")}</th><th style="text-align:right">${X("Programas", "Syllabi")}</th><th></th></tr></thead><tbody>`;
      S.sel.forEach(x => {
        const ms = x.t === "c" ? [x.i] : famMembers[x.i];
        const mv = new Set(), md = new Set();
        ms.forEach(c => { D.jobLinks[c].forEach(v => inV(v) && mv.add(v)); D.sylLinks[c].forEach(d => inD(d) && md.add(d)); });
        const sub = x.t === "c" ? I.family(C.fam[x.i]) : `${X("Familia", "Family")} · ${count(ms.length, "habilidad", "habilidades", "skill", "skills")}`;
        h += `<tr><td>${esc(selName(x))}<div class="fm">${esc(sub)}</div></td><td class="n2">${fmt(mv.size)}</td><td class="n2">${fmt(md.size)}</td>
          <td><button data-t="${x.t}" data-i="${x.i}" aria-label="${X("Quitar", "Remove")}">×</button></td></tr>`;
      });
      h += `</tbody></table>`;
    } else $("#breakHint").textContent = X("Elige una en el buscador, o agrega una de abajo", "Pick one in the search box, or add one below");
    inverse();
    const vs = inScopeVac(r, f), ds = inScopeDoc(r, f);
    const top = (list, idx, n) => { const m = new Map(); list.forEach(x => idx[x].forEach(c => { if (!r.cs.has(c)) m.set(c, (m.get(c) || 0) + 1); }));
      return [...m].sort((a, b) => b[1] - a[1]).slice(0, n); };
    const tv = top(vs, vacConcepts, 8), td = top(ds, docConcepts, 8);
    const col = (title, rows, cls, unit) => `<div class="blist ${cls}"><h4>${title}<small>${unit}</small></h4>${rows.length ? rows.map(([c, n], i) =>
      `<div class="brow"><span class="t"><button class="rchip" data-i="${c}" style="border:0;padding:0;background:none">+ ${esc(I.concept(c))}</button></span><span class="n">${fmt(n)}</span>
       <div class="track"><div class="fill" style="width:${n / rows[0][1] * 100}%;animation-delay:${i * 30}ms"></div></div></div>`).join("")
      : `<p class="empty">${X("Sin coincidencias en este ámbito.", "No matches in this scope.")}</p>`}</div>`;
    const withSel = r.cs.size > 0;
    h += `<div class="ex"><h4>${withSel ? X(`Habilidades que aparecen junto con la selección en ${esc(scope)}`, `Skills that appear together with the selection in ${esc(scope)}`)
      : X(`Habilidades AM más frecuentes en ${esc(scope)}`, `Most frequent AM skills in ${esc(scope)}`)}</h4><div class="cols">
      <div>${col(withSel ? X("Se piden en las mismas vacantes", "Requested in the same postings") : X("En vacantes", "In job postings"), tv, "d", X("vacantes", "postings"))}</div>
      <div>${col(withSel ? X("Se enseñan en los mismos programas", "Taught in the same syllabi") : X("En programas TecNM", "In TecNM syllabi"), td, "s", X("programas", "syllabi"))}</div></div></div>`;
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
      el.innerHTML = `<p class="empty">${X("Cargando ejemplos…", "Loading examples…")}</p>`;
      if (!exLoading) { exLoading = true; const s = document.createElement("script"); s.src = "data/examples.js"; s.onload = renderExamples; document.body.appendChild(s); }
      return;
    }
    const E = window.AM_EXAMPLES, en = I.lang === "en";
    el.innerHTML = `<div class="ex">${cs.map(c => {
      const syl = en && E.s_en && E.s_en[c].length ? E.s_en[c] : E.s[c];
      return `<div><h4>${X("Cómo aparece", "How it appears:")} «${esc(I.concept(c))}»</h4><div class="cols">
      <div class="col d"><b>${X("En vacantes", "In job postings")}${en ? " <small>(original)</small>" : ""}</b>${E.j[c].length ? E.j[c].map(t => `<q>${esc(t)}</q>`).join("") : `<span>${X("No aparece en vacantes.", "Not found in job postings.")}</span>`}</div>
      <div class="col s"><b>${X("En programas de estudio", "In syllabi")}</b>${syl.length ? syl.map(t => `<q>${esc(t)}</q>`).join("") : `<span>${X("No aparece en programas del TecNM.", "Not found in TecNM syllabi.")}</span>`}</div>
      </div></div>`;
    }).join("")}</div>`;
  }

  // ── controls ──────────────────────────────────────────────────────────────
  const note = () => (S.mode === "demand"
    ? X("Color: vacantes que mencionan la selección. Puntos: ciudades (tamaño = vacantes).", "Colour: job postings that mention the selection. Dots: cities (size = postings).")
    : X("Color: programas de asignatura del TecNM que la enseñan. Puntos: planteles. Rayado: estado sin programas recopilados.",
        "Colour: TecNM course syllabi that teach it. Dots: campuses. Hatched: state with no syllabi collected."));
  function setMode(m, fromTour) {
    if (!fromTour) stopTour();
    S.mode = m;
    S.tab = m;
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

  // guided tour: demand → supply
  const TOUR = () => [
    { m: "demand", b: X("1 de 2 · Dónde la piden", "1 of 2 · Where it is requested"), t: X("Vacantes que mencionan la selección, por estado y ciudad.", "Job postings that mention the selection, by state and city.") },
    { m: "supply", b: X("2 de 2 · Dónde se enseña", "2 of 2 · Where it is taught"), t: X("Programas de asignatura del TecNM vinculados, por estado y plantel.", "Linked TecNM course syllabi, by state and campus.") },
  ];
  const playLabel = on => ($("#playBtn span").textContent = on ? X("Detener", "Stop") : X("Recorrido", "Tour"));
  function startTour() {
    stopTour();
    tourStep = 0;
    $("#playBtn").classList.add("on"); playLabel(true);
    const run = () => {
      const steps = TOUR();
      if (tourStep >= steps.length) { stopTour(); return; }
      const st = steps[tourStep];
      $("#caption").innerHTML = `<b>${st.b}</b><span>${st.t}</span>`;
      $("#caption").hidden = false;
      setMode(st.m, true);
      tourStep++;
      tourTimer = setTimeout(run, 4200);
    };
    run();
  }
  function stopTour() {
    clearTimeout(tourTimer); tourTimer = null;
    if (tourStep >= 0) { tourStep = -1; $("#caption").hidden = true; }
    $("#playBtn").classList.remove("on"); playLabel(false);
  }
  $("#playBtn").addEventListener("click", () => (tourTimer ? stopTour() : startTour()));

  // ── URL hash: shareable views ─────────────────────────────────────────────
  function writeHash() {
    const p = new URLSearchParams();
    if (S.sel.length) p.set("h", S.sel.map(x => (x.t === "c" ? C.id[x.i] : "f" + x.i)).join(","));
    if (S.mode !== "demand") p.set("m", S.mode);
    if (S.offered) p.set("o", "1");
    if (S.focus >= 0) p.set("e", D.states[S.focus]);
    if (I.lang === "en") p.set("lang", "en");
    const h = p.toString();
    history.replaceState(null, "", h ? "#" + h : location.pathname + location.search);
  }
  function readHash() {
    const p = new URLSearchParams(location.hash.slice(1));
    S.sel = (p.get("h") || "").split(",").filter(Boolean).map(x => (x[0] === "f" && /^f\d+$/.test(x)
      ? { t: "f", i: +x.slice(1) } : CIDX.has(x) ? { t: "c", i: CIDX.get(x) } : null))
      .filter(x => x && (x.t === "c" || x.i < D.families.length));
    S.mode = p.get("m") === "supply" ? "supply" : "demand";   // old links with m=both open on demand
    S.tab = S.mode;
    S.offered = p.get("o") === "1";
    S.focus = D.states.indexOf(p.get("e") || "");
    document.querySelectorAll("[data-mode]").forEach(b => b.classList.toggle("on", b.dataset.mode === S.mode));
    $("#offered").checked = S.offered;
    touredOnce = S.sel.length > 0;
  }

  // ── update ────────────────────────────────────────────────────────────────
  function update({ animate = false, keepTour = false } = {}) {
    if (!keepTour && tourTimer && !animate) stopTour();
    const names = S.sel.map(selName);
    $("#mapTitle").textContent = !names.length ? X("Toda la manufactura avanzada", "All advanced manufacturing")
      : names.length <= 2 ? names.join(" + ") : `${names[0]} + ${names.length - 1} ${X("más", "more")}`;
    $("#modeNote").textContent = note();
    renderChips();
    drawMap(animate);
    renderPanel();
    renderRank();
    renderBreakdown();
    writeHash();
  }

  function renderAbout() {
    const m = D.meta;
    $("#aboutBody").innerHTML = X(`
    <p>Este atlas cruza dos fuentes mediante la <b>taxonomía de habilidades de manufactura avanzada (AM) verificada</b>
      (${fmt(m.n_concepts)} conceptos, construida con el marco de competencias del NIST AMS 600-20 y validada por expertos).</p>
    <ul>
      <li><b>Demanda:</b> ${fmt(m.n_vacancies_total)} vacantes de Indeed México (junio de 2026); ${fmt(m.n_vacancies_am)} mencionan al menos una habilidad AM.
        Una vacante cuenta una vez aunque mencione varias habilidades seleccionadas.</li>
      <li><b>Oferta:</b> ${fmt(m.n_syllabi_total)} programas de asignatura publicados por planteles del TecNM; ${fmt(m.n_syllabi_am)} enseñan al menos una habilidad AM.
        Un programa se asigna al estado del plantel que lo publica. Como muchos programas del TecNM son nacionales,
        la casilla bajo el mapa permite contarlos también en los estados que publican el mismo archivo.</li>
      <li>Los estados <b>rayados</b> no tienen programas recopilados: no significa que no se enseñe la habilidad allí.</li>
      <li>Las sugerencias de <b>habilidades similares</b> provienen de la similitud semántica entre conceptos (embeddings);
        «más amplias» y «más específicas» provienen de la jerarquía de la taxonomía.</li>
    </ul>
    <p>Los datos agregados se generan con <code>build/build_data.py</code> a partir del conjunto de datos del proyecto.</p>`, `
    <p>This atlas links two sources through the <b>verified advanced-manufacturing (AM) skills taxonomy</b>
      (${fmt(m.n_concepts)} concepts, built on the NIST AMS 600-20 competency framework and validated by experts).</p>
    <ul>
      <li><b>Demand:</b> ${fmt(m.n_vacancies_total)} job postings from Indeed México (June 2026); ${fmt(m.n_vacancies_am)} mention at least one AM skill.
        A posting counts once even if it mentions several selected skills.</li>
      <li><b>Supply:</b> ${fmt(m.n_syllabi_total)} course syllabi published by TecNM campuses; ${fmt(m.n_syllabi_am)} teach at least one AM skill.
        A syllabus is assigned to the state of the campus that publishes it. Many TecNM syllabi are national,
        so the box under the map can also count them in every state that publishes the same file.</li>
      <li><b>Hatched</b> states have no syllabi collected: this does not mean the skill is not taught there.</li>
      <li><b>Similar skill</b> suggestions come from semantic similarity between concepts (embeddings);
        "broader" and "narrower" come from the taxonomy hierarchy.</li>
      <li>Skill names are shown in English; job titles, employers and job-posting phrasings stay in their original language.</li>
    </ul>
    <p>The aggregated data are produced by <code>build/build_data.py</code> from the project dataset.</p>`);
  }
  $("#aboutBtn").addEventListener("click", () => $("#about").showModal());

  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => update());
  addEventListener("hashchange", () => { readHash(); update({ animate: true }); });
  addEventListener("langchange", () => { renderAbout(); playLabel(!!tourTimer); if (!sug.hidden) renderSuggest(); update(); });

  readHash();
  renderAbout();
  statePaths.attr("fill", css("--zero"));   // first paint: states sweep in from the west
  update({ animate: true });
})();
