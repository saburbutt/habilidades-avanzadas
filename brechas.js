/* Brechas: occupation ↔ degree coverage of AM skills. Uses the same data file as the map (data/data.js).
   Coverage of an occupation by a degree = share of the occupation's AM skill demand (each skill weighted by the
   number of postings that mention it) that the degree's collected syllabi teach:
     exact    — the degree (or the common core every student takes) teaches that same concept;
     related  — it teaches a broader, narrower or very similar concept (taxonomy hierarchy + 5 nearest by embedding). */
(() => {
  "use strict";
  const D = window.AM_DATA, C = D.concepts, NC = C.id.length, V = D.vac, DO = D.docs, I = window.I18N, X = I.X;
  const NV = V.s.length, NG = D.degrees.length;
  const MIN_DOCS = 20, MIN_OCC_VAC = 15;
  const nf = new Intl.NumberFormat("es-MX");
  const fmt = v => nf.format(Math.round(v));
  const pc = v => Math.round(v * 100) + " %";
  const $ = s => document.querySelector(s);
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const strip = s => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const COMP_ORDER = ["Diseño/Desarrollo de Procesos de Manufactura", "Gestión de Operaciones",
    "Mantenimiento, Instalación y Reparación (M/I/R)", "Producción en la Cadena de Suministro/Logística de la Cadena de Suministro",
    "Aseguramiento de la Calidad y Mejora Continua", "Salud, Seguridad y Medio Ambiente de Procesos y Equipos",
    "Fabricación Aditiva", "Tecnología de Manufactura Inteligente", "Tecnologías de la Información", "Marco NICE/Ciberseguridad",
    "Experimentos, Pruebas y Análisis", "Producción Biomanufacturera", "Diseño y Producción de Materiales"];
  const COMP_SHORT_ES = ["Diseño de procesos", "Gestión de operaciones", "Mantenimiento", "Cadena de suministro", "Calidad y mejora",
    "Seguridad y ambiente", "Fabricación aditiva", "Manufactura inteligente", "Tecnologías de la información", "Ciberseguridad",
    "Experimentos y pruebas", "Biomanufactura", "Materiales"];
  const COMP_SHORT_EN = ["Process design", "Operations management", "Maintenance", "Supply chain", "Quality & improvement",
    "Safety & environment", "Additive manufacturing", "Smart manufacturing", "Information technology", "Cybersecurity",
    "Experiments & testing", "Biomanufacturing", "Materials"];
  const compShort = k => X(COMP_SHORT_ES[k], COMP_SHORT_EN[k]);
  const count = (n, es1, esN, en1, enN) => `${fmt(n)} ${n === 1 ? X(es1, en1) : X(esN, enN)}`;
  const compIdx = COMP_ORDER.map(n => D.competencies.indexOf(n));   // display order → data index
  const compPos = new Map(compIdx.map((ci, k) => [ci, k]));

  // ── supply: degree → concept → syllabi (exact), with the common core added to every degree ──
  const TRONCO = D.degrees.indexOf("Tronco común (todas las carreras)");
  const SINESP = D.degrees.indexOf("Sin especificar");
  const degDocs = new Array(NG).fill(0), degCamp = Array.from({ length: NG }, () => new Set());
  DO.d.forEach((gs, d) => gs.forEach(g => { degDocs[g]++; degCamp[g].add(DO.p[d]); }));
  const degConc = Array.from({ length: NG }, () => new Map());
  D.sylLinks.forEach((docs, c) => docs.forEach(d => DO.d[d].forEach(g => {
    const m = degConc[g]; if (!m.has(c)) m.set(c, []); m.get(c).push(d);
  })));
  const eligible = d3.range(NG).filter(g => g !== TRONCO && g !== SINESP && degDocs[g] >= MIN_DOCS)
    .sort((a, b) => degDocs[b] - degDocs[a]);
  const rel = d3.range(NC).map(c => [...new Set([...D.parents[c], ...D.children[c], ...D.similar[c].slice(0, 5)])]);
  const covCache = new Map();
  function coverOf(g) {
    if (covCache.has(g)) return covCache.get(g);
    const exact = new Map(degConc[g]);
    if (TRONCO >= 0) degConc[TRONCO].forEach((docs, c) => { if (!exact.has(c)) exact.set(c, docs); });
    const related = new Map();
    for (let c = 0; c < NC; c++) {
      if (exact.has(c)) continue;
      for (const r of rel[c]) if (exact.has(r)) { related.set(c, r); break; }
    }
    const o = { exact, related };
    covCache.set(g, o);
    return o;
  }

  // ── demand in scope (state filter) ─────────────────────────────────────────
  const vacConcepts = Array.from({ length: NV }, () => []);
  D.jobLinks.forEach((vs, c) => vs.forEach(v => vacConcepts[v].push(c)));
  const occVacs = D.occupations.map(() => []);
  for (let v = 0; v < NV; v++) occVacs[V.o[v]].push(v);
  const titleOcc = (() => {   // each free-text title → its most frequent occupation
    const m = new Map();
    for (let v = 0; v < NV; v++) { const k = V.t[v] * 4096 + V.o[v]; m.set(k, (m.get(k) || 0) + 1); }
    const best = new Map();
    m.forEach((n, k) => { const t = Math.floor(k / 4096), o = k % 4096; if (!best.has(t) || best.get(t)[1] < n) best.set(t, [o, n]); });
    return best;
  })();
  const nTitles = D.titles.map(strip);
  const nOcc = D.occupations.map((o, i) => strip(o + " | " + ((D.en && D.en.occupations[i]) || "")));

  const S = { view: "job", state: -1, occ: -1, deg: -1, filter: "all", comp: -1, gap: "none", more: false };
  const inScope = v => S.state < 0 || V.s[v] === S.state;
  const occWCache = new Map();
  function occWeights(o) {
    const key = o + "|" + S.state;
    if (occWCache.has(key)) return occWCache.get(key);
    const w = new Map(); let n = 0;
    occVacs[o].forEach(v => { if (!inScope(v)) return; n++; vacConcepts[v].forEach(c => w.set(c, (w.get(c) || 0) + 1)); });
    const r = { w, n, tot: d3.sum(w.values()) };
    occWCache.set(key, r);
    return r;
  }
  let allWCache = { state: null };
  function allWeights() {
    if (allWCache.state === S.state) return allWCache;
    const w = new Float64Array(NC);
    D.jobLinks.forEach((vs, c) => { let n = 0; for (const v of vs) if (inScope(v)) n++; w[c] = n; });
    allWCache = { state: S.state, w };
    return allWCache;
  }
  function coverage(g, W) {
    const { exact, related } = coverOf(g);
    let ex = 0, rl = 0;
    W.w.forEach((n, c) => { if (exact.has(c)) ex += n; else if (related.has(c)) rl += n; });
    return { ex: W.tot ? ex / W.tot : 0, rl: W.tot ? rl / W.tot : 0 };
  }

  // ── shared UI bits ────────────────────────────────────────────────────────
  const covBar = (cv, sel) => `<div class="cov"><div class="cov-track">
      <i class="cx" style="width:${cv.ex * 100}%"></i><i class="cr" style="width:${cv.rl * 100}%"></i></div>
      <span class="cov-n"><b>${pc(cv.ex)}</b> ${X("exacta", "exact")} · <b>${pc(cv.ex + cv.rl)}</b> ${X("con relacionadas", "with related")}</span></div>`;
  const renderLegends = () => document.querySelectorAll(".cov-legend").forEach(el => (el.innerHTML =
    `<span><i class="cx"></i>${X("Se enseña (exacta)", "Taught (exact)")}</span><span><i class="cr"></i>${X("Se enseña una relacionada", "A related skill is taught")}</span><span><i class="cn"></i>${X("No se enseña", "Not taught")}</span>`));
  const tip = $("#tip");
  function showTip(e, html) {
    tip.innerHTML = html; tip.hidden = false;
    const w = tip.offsetWidth, h = tip.offsetHeight;
    let x = e.clientX + 14, y = e.clientY + 14;
    if (x + w > innerWidth - 8) x = e.clientX - w - 14;
    if (y + h > innerHeight - 8) y = e.clientY - h - 14;
    tip.style.left = x + "px"; tip.style.top = y + "px";
  }
  const hideTip = () => (tip.hidden = true);
  const mapLink = c => `index.html#h=${C.id[c]}${S.state >= 0 ? "&e=" + encodeURIComponent(D.states[S.state]) : ""}${I.lang === "en" ? "&lang=en" : ""}`;
  const scopeName = () => (S.state < 0 ? X("todo México", "all of Mexico") : D.states[S.state]);
  const courseNames = docs => [...new Set(docs.map(d => I.course(DO.a[d])))];

  // state select
  const stateSel = $("#state");
  const amByState = new Array(D.states.length).fill(0);
  V.s.forEach(s => s >= 0 && amByState[s]++);
  const fillStates = () => {
    stateSel.innerHTML = `<option value="-1">${X("todo México", "all of Mexico")}</option>` +
      D.states.map((s, i) => [s, i]).sort((a, b) => a[0].localeCompare(b[0], "es"))
        .map(([s, i]) => `<option value="${i}">${esc(s)} (${fmt(amByState[i])} ${X("vacantes", "postings")})</option>`).join("");
    stateSel.value = S.state;
  };
  stateSel.addEventListener("change", () => { S.state = +stateSel.value; render(); });

  // ── view 1: occupation → degrees ─────────────────────────────────────────
  const occQ = $("#occQ"), occSug = $("#occSug");
  let sugItems = [], active = -1;
  function occSuggest() {
    const nq = strip(occQ.value.trim());
    const occs = d3.range(D.occupations.length).filter(o => D.occupations[o] && occWeights(o).n > 0 && (!nq || nq.split(/\s+/).every(t => nOcc[o].includes(t))))
      .sort((a, b) => occWeights(b).n - occWeights(a).n).slice(0, 8);
    // job titles that differ only in case/accents are merged; each group points to its most frequent occupation
    const groups = new Map();
    if (nq) D.titles.forEach((_, t) => {
      if (!titleOcc.has(t) || !nTitles[t].includes(nq)) return;
      const k = nTitles[t].trim(), [o, n] = titleOcc.get(t);
      const g = groups.get(k) || { t, n: 0, occ: new Map() };
      g.n += n; g.occ.set(o, (g.occ.get(o) || 0) + n);
      if (n > (titleOcc.get(g.t)[1])) g.t = t;
      groups.set(k, g);
    });
    const titles = [...groups.values()].sort((a, b) => b.n - a.n).slice(0, 5)
      .map(g => ({ t: g.t, n: g.n, o: [...g.occ].sort((a, b) => b[1] - a[1])[0][0] }));
    sugItems = [];
    let h = "";
    if (occs.length) {
      h += `<div class="sg-head">${X("Ocupaciones (SINCO)", "Occupations (SINCO)")} <span style="float:right">${X("vacantes AM en", "AM postings in")} ${esc(scopeName())}</span></div>`;
      occs.forEach(o => { const k = sugItems.push(o) - 1;
        h += `<div class="sg" data-k="${k}" id="og${k}" role="option"><div class="nm">${esc(I.occ(o))}</div>
          <div class="counts"><span><i class="sw d"></i>${fmt(occWeights(o).n)}</span></div></div>`; });
    }
    if (titles.length) {
      h += `<div class="sg-head">${X("Puestos con ese nombre", "Job titles with that name")} <span style="float:right">${X("vacantes AM de la ocupación", "AM postings of the occupation")}</span></div>`;
      titles.forEach(({ t, n, o }) => { const k = sugItems.push(o) - 1;
        h += `<div class="sg" data-k="${k}" id="og${k}" role="option"><div class="nm">${esc(D.titles[t])}</div>
          <div class="meta">${count(n, "vacante", "vacantes", "posting", "postings")} ${X("con este puesto → se analiza como", "with this title → analysed as")} «${esc(I.occ(o))}»</div>
          <div class="counts"><span><i class="sw d"></i>${fmt(occWeights(o).n)}</span></div></div>`; });
    }
    occSug.innerHTML = h || `<div class="sg-empty">${X("Sin coincidencias.", "No matches.")}</div>`;
    active = sugItems.length ? 0 : -1; markActive();
    occSug.hidden = false; occQ.setAttribute("aria-expanded", "true");
  }
  function markActive() { occSug.querySelectorAll(".sg").forEach(el => el.setAttribute("aria-selected", String(+el.dataset.k === active))); }
  function pickOcc(o) { S.occ = o; S.deg = -1; S.more = false; occQ.value = ""; occSug.hidden = true; render(); }
  occQ.addEventListener("input", occSuggest);
  occQ.addEventListener("focus", occSuggest);
  occQ.addEventListener("keydown", e => {
    if (e.key === "ArrowDown") { e.preventDefault(); active = Math.min(active + 1, sugItems.length - 1); markActive(); }
    else if (e.key === "ArrowUp") { e.preventDefault(); active = Math.max(active - 1, 0); markActive(); }
    else if (e.key === "Enter" && active >= 0) { e.preventDefault(); pickOcc(sugItems[active]); }
    else if (e.key === "Escape") occSug.hidden = true;
  });
  occSug.addEventListener("mousedown", e => { const el = e.target.closest(".sg"); if (el) { e.preventDefault(); pickOcc(sugItems[+el.dataset.k]); } });
  document.addEventListener("click", e => { if (!e.target.closest("#v-job .search-wrap")) occSug.hidden = true; });

  function renderJob() {
    if (S.occ < 0 || !D.occupations[S.occ] || !occWeights(S.occ).n)
      S.occ = d3.greatest(d3.range(D.occupations.length).filter(o => D.occupations[o]), o => occWeights(o).n);
    const W = occWeights(S.occ);
    const titles = new Map();
    occVacs[S.occ].forEach(v => inScope(v) && titles.set(V.t[v], (titles.get(V.t[v]) || 0) + 1));
    const topT = [...titles].sort((a, b) => b[1] - a[1]).slice(0, 5);
    $("#occHead").innerHTML = `<h2>${esc(I.occ(S.occ))}</h2>
      <p><b>${fmt(W.n)}</b> ${X("vacantes con habilidades AM en", "postings with AM skills in")} ${esc(scopeName())} · <b>${fmt(W.w.size)}</b> ${X("habilidades AM distintas.", "distinct AM skills.")}
      ${X("Puestos frecuentes:", "Frequent job titles:")} ${topT.map(([t, n]) => `<span class="tag">${esc(D.titles[t])} <small>${fmt(n)}</small></span>`).join(" ")}</p>`;
    const ranked = eligible.map(g => ({ g, cv: coverage(g, W) })).sort((a, b) => (b.cv.ex + b.cv.rl) - (a.cv.ex + a.cv.rl) || b.cv.ex - a.cv.ex);
    if (S.deg < 0 || !eligible.includes(S.deg)) S.deg = ranked[0].g;
    $("#degRank").innerHTML = ranked.slice(0, 15).map((r, i) => `<button class="rk${r.g === S.deg ? " on" : ""}" data-g="${r.g}">
      <span class="rk-n">${i + 1}</span><span class="rk-t">${esc(I.degree(r.g))}<small>${count(degDocs[r.g], "programa recopilado", "programas recopilados", "syllabus collected", "syllabi collected")} · ${count(degCamp[r.g].size, "plantel", "planteles", "campus", "campuses")}</small></span>
      ${covBar(r.cv)}</button>`).join("") +
      `<p class="hint">${X(`Se muestran ${Math.min(15, ranked.length)} de ${ranked.length} carreras con al menos ${MIN_DOCS} programas recopilados.`,
        `Showing ${Math.min(15, ranked.length)} of ${ranked.length} degrees with at least ${MIN_DOCS} syllabi collected.`)}</p>`;
    renderSkills(W);
  }
  $("#degRank").addEventListener("click", e => { const b = e.target.closest(".rk"); if (b) { S.deg = +b.dataset.g; S.more = false; render(); } });

  function renderSkills(W) {
    const { exact, related } = coverOf(S.deg);
    const rows = [...W.w].sort((a, b) => b[1] - a[1]).map(([c, n]) => ({ c, n, st: exact.has(c) ? "ok" : related.has(c) ? "rel" : "miss" }));
    const cnt = { all: rows.length, ok: 0, rel: 0, miss: 0 };
    rows.forEach(r => cnt[r.st]++);
    document.querySelectorAll("#skillFilter button").forEach(b => {
      b.classList.toggle("on", b.dataset.f === S.filter);
      b.textContent = { all: X("Todas", "All"), miss: X("✗ Faltan", "✗ Missing"), rel: X("~ Relacionadas", "~ Related"), ok: X("✓ Se enseñan", "✓ Taught") }[b.dataset.f] + ` (${fmt(cnt[b.dataset.f])})`;
    });
    $("#skillTitle").textContent = `${I.occ(S.occ).split(" ").slice(0, 4).join(" ")}… × ${I.degree(S.deg)}`;
    const list = rows.filter(r => S.filter === "all" || r.st === S.filter);
    const shown = list.slice(0, S.more ? 150 : 25), max = rows[0] ? rows[0].n : 1;
    const ICON = { ok: ["✓", X("Se enseña", "Taught")], rel: ["~", X("Relacionada", "Related")], miss: ["✗", X("No se enseña", "Not taught")] };
    $("#skillList").innerHTML = shown.length ? shown.map(r => {
      let det;
      if (r.st === "ok") det = X("En: ", "In: ") + courseNames(exact.get(r.c)).slice(0, 3).map(esc).join(" · ");
      else if (r.st === "rel") { const via = related.get(r.c); det = `${X("Se enseña", "Taught:")} «${esc(I.concept(via))}» ${X("en", "in")} ${courseNames(exact.get(via)).slice(0, 2).map(esc).join(" · ")}`; }
      else det = X("Ninguna asignatura recopilada de esta carrera la enseña", "No collected course of this degree teaches it");
      return `<div class="sk ${r.st}"><span class="ic" title="${ICON[r.st][1]}">${ICON[r.st][0]}</span>
        <div class="sk-b"><a href="${mapLink(r.c)}" title="${X("Ver en el mapa", "See on the map")}">${esc(I.concept(r.c))}</a><small>${det}</small></div>
        <div class="sk-d"><span>${fmt(r.n)}</span><div class="track"><div class="fill d" style="width:${r.n / max * 100}%"></div></div></div></div>`;
    }).join("") + (list.length > 25 ? `<button class="more" id="skMore">${S.more ? X("Ver menos", "Show less") : X(`Ver ${fmt(Math.min(list.length, 150) - 25)} más`, `Show ${fmt(Math.min(list.length, 150) - 25)} more`)}</button>` : "")
      : `<p class="empty">${X("No hay habilidades en esta categoría.", "No skills in this category.")}</p>`;
    $("#skillList").insertAdjacentHTML("afterbegin", `<div class="sk head"><span></span><span>${X("Habilidad (clic para verla en el mapa)", "Skill (click to see it on the map)")}</span><span>${X("Vacantes que la piden", "Postings asking for it")}</span></div>`);
  }
  $("#skillFilter").addEventListener("click", e => { const b = e.target.closest("button"); if (b) { S.filter = b.dataset.f; S.more = false; render(); } });
  $("#skillList").addEventListener("click", e => { if (e.target.id === "skMore") { S.more = !S.more; render(); } });

  // ── view 2: degree → occupations ─────────────────────────────────────────
  const degSel = $("#degSel");
  const fillDegrees = () => (degSel.innerHTML = eligible.map(g => `<option value="${g}">${esc(I.degree(g))} (${fmt(degDocs[g])} ${X("programas", "syllabi")})</option>`).join(""));
  degSel.addEventListener("change", () => { S.deg = +degSel.value; render(); });
  function renderDegree() {
    if (S.deg < 0 || !eligible.includes(S.deg)) S.deg = eligible[0];
    degSel.value = S.deg;
    const { exact } = coverOf(S.deg);
    const own = degConc[S.deg].size;
    $("#degHead").innerHTML = X(`<p><b>${fmt(degDocs[S.deg])}</b> programas de asignatura recopilados en <b>${fmt(degCamp[S.deg].size)}</b> planteles ·
      enseñan <b>${fmt(own)}</b> habilidades AM distintas (<b>${fmt(exact.size)}</b> contando el tronco común).</p>`,
      `<p><b>${fmt(degDocs[S.deg])}</b> course syllabi collected at <b>${fmt(degCamp[S.deg].size)}</b> campuses ·
      they teach <b>${fmt(own)}</b> distinct AM skills (<b>${fmt(exact.size)}</b> including the common core).</p>`);
    const occs = d3.range(D.occupations.length).filter(o => D.occupations[o]).map(o => ({ o, W: occWeights(o) })).filter(x => x.W.n >= MIN_OCC_VAC)
      .map(x => ({ ...x, cv: coverage(S.deg, x.W) })).map(x => ({ ...x, reach: x.W.n * (x.cv.ex + 0.5 * x.cv.rl) }))
      .sort((a, b) => b.reach - a.reach);
    $("#occRank").innerHTML = occs.length ? occs.slice(0, 15).map((x, i) => `<button class="rk" data-o="${x.o}">
      <span class="rk-n">${i + 1}</span><span class="rk-t">${esc(I.occ(x.o))}<small>${fmt(x.W.n)} ${X("vacantes AM en", "AM postings in")} ${esc(scopeName())} · ${X("alcance ≈", "reach ≈")} ${fmt(x.reach)} ${X("vacantes", "postings")}</small></span>
      ${covBar(x.cv)}</button>`).join("") + `<p class="hint">${X(`Ordenadas por alcance = vacantes × cobertura (exacta completa, relacionada a la mitad), para que pesen los empleos grandes y no solo los pequeños con pocas habilidades. Ocupaciones con al menos ${MIN_OCC_VAC} vacantes AM.`,
        `Sorted by reach = postings × coverage (exact counts fully, related counts half), so large occupations weigh more than small ones with few skills. Occupations with at least ${MIN_OCC_VAC} AM postings.`)}</p>`
      : `<p class="empty">${X(`Ninguna ocupación tiene ${MIN_OCC_VAC} o más vacantes AM en ${esc(scopeName())}.`, `No occupation has ${MIN_OCC_VAC} or more AM postings in ${esc(scopeName())}.`)}</p>`;
    // butterfly: demand (postings per competency) vs supply (distinct concepts the degree teaches per competency)
    const dem = new Array(13).fill(0), sup = new Array(13).fill(0);
    for (let v = 0; v < NV; v++) {
      if (!inScope(v)) continue;
      const seen = new Set(vacConcepts[v].map(c => C.comp[c]));
      seen.forEach(ci => { const k = compPos.get(ci); if (k != null) dem[k]++; });
    }
    exact.forEach((_, c) => { const k = compPos.get(C.comp[c]); if (k != null) sup[k]++; });
    const md = d3.max(dem) || 1, ms = d3.max(sup) || 1;
    $("#butterfly").innerHTML = `<div class="bf head"><span>${X("Vacantes", "Postings")}</span><span></span><span>${X("Habilidades enseñadas", "Skills taught")}</span></div>` +
      COMP_SHORT_ES.map((_, k) => `<div class="bf"><div class="bf-l"><span>${fmt(dem[k])}</span><i style="width:${dem[k] / md * 100}%"></i></div>
      <span class="bf-n" title="${esc(I.comp(compIdx[k]))}">${esc(compShort(k))}</span>
      <div class="bf-r"><i style="width:${sup[k] / ms * 100}%"></i><span>${fmt(sup[k])}</span></div></div>`).join("");
  }
  $("#occRank").addEventListener("click", e => {
    const b = e.target.closest(".rk"); if (!b) return;
    S.occ = +b.dataset.o; S.view = "job"; S.filter = "miss"; S.more = false; render(); scrollTo({ top: 0, behavior: "smooth" });
  });

  // ── view 3: national gaps ────────────────────────────────────────────────
  const compSel = $("#compSel");
  const fillComps = () => {
    compSel.innerHTML = `<option value="-1">${X("Todas las competencias", "All competencies")}</option>` + COMP_SHORT_ES.map((_, k) => `<option value="${compIdx[k]}">${esc(compShort(k))}</option>`).join("");
    compSel.value = S.comp;
  };
  compSel.addEventListener("change", () => { S.comp = +compSel.value; render(); });
  const nSyl = D.sylLinks.map(a => a.length);
  const W_S = 640, H_S = 440, M = { l: 54, r: 14, t: 12, b: 40 };
  const sv = d3.select("#scatter").attr("viewBox", `0 0 ${W_S} ${H_S}`);
  function renderNation() {
    const { w } = allWeights();
    const pts = d3.range(NC).filter(c => (S.comp < 0 || C.comp[c] === S.comp) && (w[c] >= 3 || nSyl[c] >= 3))
      .map(c => ({ c, x: w[c], y: nSyl[c] }));
    const x = d3.scaleSymlog().constant(3).domain([0, d3.max(pts, p => p.x) || 10]).range([M.l, W_S - M.r]).nice();
    const y = d3.scaleSymlog().constant(3).domain([0, d3.max(pts, p => p.y) || 10]).range([H_S - M.b, M.t]).nice();
    const gapX = 30, gapY = 3;
    sv.selectAll("*").remove();
    sv.append("rect").attr("class", "gapzone").attr("x", x(gapX)).attr("y", y(gapY)).attr("width", W_S - M.r - x(gapX)).attr("height", H_S - M.b - y(gapY));
    sv.append("text").attr("class", "gaplbl").attr("x", W_S - M.r - 6).attr("y", H_S - M.b - 6).attr("text-anchor", "end").text(X("Brecha: muy pedidas, poco enseñadas", "Gap: often requested, rarely taught"));
    const ticks = [0, 1, 3, 10, 30, 100, 300, 1000, 3000].filter(t => t <= x.domain()[1]);
    sv.append("g").attr("class", "ax").attr("transform", `translate(0,${H_S - M.b})`).call(d3.axisBottom(x).tickValues(ticks).tickFormat(fmt).tickSizeOuter(0));
    sv.append("g").attr("class", "ax").attr("transform", `translate(${M.l},0)`).call(d3.axisLeft(y).tickValues(ticks.filter(t => t <= y.domain()[1])).tickFormat(fmt).tickSizeOuter(0));
    sv.append("text").attr("class", "axl").attr("x", W_S - M.r).attr("y", H_S - 6).attr("text-anchor", "end").text(`${X("Vacantes que la piden", "Postings asking for it")} (${scopeName()}) →`);
    sv.append("text").attr("class", "axl").attr("transform", `translate(14,${M.t}) rotate(-90)`).attr("text-anchor", "end").text(X("Programas del TecNM que la enseñan →", "TecNM syllabi teaching it →"));
    const jit = c => ((c * 2654435761) % 1000) / 1000 - 0.5;   // deterministic jitter so stacked points separate
    sv.append("g").selectAll("circle").data(pts).join("circle")
      .attr("class", p => "pt" + (p.x >= gapX && p.y <= gapY ? " gap" : ""))
      .attr("cx", p => x(p.x) + jit(p.c) * 6).attr("cy", p => y(p.y) + jit(p.c * 7) * 6).attr("r", 0)
      .on("mousemove", (e, p) => showTip(e, `<b>${esc(I.concept(p.c))}</b><div class="muted">${esc(I.family(C.fam[p.c]))}</div>
        <div class="r" style="margin-top:4px"><span><i class="sw d"></i>${X("Vacantes", "Postings")}</span><span>${fmt(p.x)}</span></div>
        <div class="r"><span><i class="sw s"></i>${X("Programas", "Syllabi")}</span><span>${fmt(p.y)}</span></div><div class="muted">${X("Clic para verla en el mapa", "Click to see it on the map")}</div>`))
      .on("mouseleave", hideTip).on("click", (e, p) => (location.href = mapLink(p.c)))
      .transition().duration(500).delay(p => Math.min(600, x(p.x))).attr("r", p => (p.x >= gapX && p.y <= gapY ? 4 : 2.6));
    // label the biggest gaps
    const lab = pts.filter(p => p.x >= gapX && p.y <= gapY).sort((a, b) => b.x - a.x).slice(0, 3);
    const cut = s => (s.length > 30 ? s.slice(0, 29) + "…" : s);
    lab.forEach((p, i) => {
      const lx = x(p.x), ly = y(gapY) - 10 - i * 14;
      sv.append("line").attr("class", "ptk").attr("x1", lx).attr("y1", y(p.y) - 4).attr("x2", lx).attr("y2", ly + 3);
      sv.append("text").attr("class", "ptl").attr("x", lx - 4).attr("y", ly).attr("text-anchor", "end").text(cut(I.concept(p.c)));
    });

    // gap list
    document.querySelectorAll("#gapFilter button").forEach(b => b.classList.toggle("on", b.dataset.g === S.gap));
    const cand = d3.range(NC).filter(c => (S.comp < 0 || C.comp[c] === S.comp) && w[c] > 0 &&
      (S.gap === "none" ? nSyl[c] === 0 : nSyl[c] >= 1 && nSyl[c] <= 3)).sort((a, b) => w[b] - w[a]).slice(0, 25);
    const mx = cand.length ? w[cand[0]] : 1;
    $("#gapList").innerHTML = cand.length ? cand.map(c => {
      const taughtRel = rel[c].filter(r => nSyl[r] > 0).sort((a, b) => nSyl[b] - nSyl[a])[0];
      const note = S.gap === "none"
        ? (taughtRel != null ? `${X("Se enseña una relacionada:", "A related skill is taught:")} «${esc(I.concept(taughtRel))}» (${count(nSyl[taughtRel], "programa", "programas", "syllabus", "syllabi")})` : X("Tampoco se enseña nada relacionado", "Nothing related is taught either"))
        : `${count(nSyl[c], "programa", "programas", "syllabus", "syllabi")}: ${courseNames(D.sylLinks[c]).slice(0, 2).map(esc).join(" · ")}`;
      return `<div class="sk ${S.gap === "none" ? "miss" : "rel"}"><span class="ic">${S.gap === "none" ? "✗" : "~"}</span>
        <div class="sk-b"><a href="${mapLink(c)}">${esc(I.concept(c))}</a><small>${note}</small></div>
        <div class="sk-d"><span>${fmt(w[c])}</span><div class="track"><div class="fill d" style="width:${w[c] / mx * 100}%"></div></div></div></div>`;
    }).join("") : `<p class="empty">${X("Ninguna habilidad en esta categoría.", "No skills in this category.")}</p>`;
    renderHeat(w);
  }
  $("#gapFilter").addEventListener("click", e => { const b = e.target.closest("button"); if (b) { S.gap = b.dataset.g; render(); } });

  function renderHeat(w) {
    const totC = new Array(13).fill(0);
    for (let c = 0; c < NC; c++) { const k = compPos.get(C.comp[c]); if (k != null) totC[k] += w[c]; }
    const rows = eligible.map(g => {
      const { exact, related } = coverOf(g), cov = new Array(13).fill(0);
      for (let c = 0; c < NC; c++) if (w[c] && (exact.has(c) || related.has(c))) { const k = compPos.get(C.comp[c]); if (k != null) cov[k] += w[c]; }
      const all = d3.sum(cov) / (d3.sum(totC) || 1);
      return { g, cells: cov.map((v, k) => v / (totC[k] || 1)), all };
    }).sort((a, b) => b.all - a.all);
    const keep = d3.range(13).filter(k => totC[k] >= 100);   // competencies with too few mentions are left out
    const col = d3.scaleSequential(d3.interpolateRgbBasis(["#eef4fd", "#9ec5f4", "#3987e5", "#184f95", "#0d366b"])).domain([0, 1]);
    $("#heat").innerHTML = `<thead><tr><th>${X("Carrera", "Degree")}</th><th>Total</th>${keep.map(k => `<th title="${esc(I.comp(compIdx[k]))}"><span>${esc(compShort(k))}</span></th>`).join("")}</tr>
      <tr class="dem"><td>${X("Menciones en vacantes", "Mentions in postings")}</td><td></td>${keep.map(k => `<td>${fmt(totC[k])}</td>`).join("")}</tr></thead><tbody>` +
      rows.map(r => `<tr data-g="${r.g}"><td>${esc(I.degree(r.g))}</td><td class="tot">${pc(r.all)}</td>${keep.map(k => [r.cells[k], k]).map(([v, k]) =>
        `<td style="background:${col(v)};color:${v > 0.55 ? "#fff" : "inherit"}" title="${esc(I.degree(r.g))} · ${esc(compShort(k))}: ${pc(v)}">${Math.round(v * 100)}</td>`).join("")}</tr>`).join("") + `</tbody>`;
  }
  $("#heat").addEventListener("click", e => { const tr = e.target.closest("tr[data-g]"); if (tr) { S.deg = +tr.dataset.g; S.view = "degree"; render(); scrollTo({ top: 0, behavior: "smooth" }); } });

  // ── routing ──────────────────────────────────────────────────────────────
  document.querySelectorAll("[data-view]").forEach(b => b.addEventListener("click", () => { S.view = b.dataset.view; render(); }));
  function writeHash() {
    const p = new URLSearchParams({ v: S.view });
    if (S.occ >= 0) p.set("o", D.occupations[S.occ]);
    if (S.deg >= 0) p.set("g", D.degrees[S.deg]);
    if (S.state >= 0) p.set("e", D.states[S.state]);
    if (S.comp >= 0) p.set("c", D.competencies[S.comp]);
    if (I.lang === "en") p.set("lang", "en");
    history.replaceState(null, "", "#" + p.toString());
  }
  function readHash() {
    const p = new URLSearchParams(location.hash.slice(1));
    if (["job", "degree", "nation"].includes(p.get("v"))) S.view = p.get("v");
    const find = (list, k) => (p.get(k) ? list.indexOf(p.get(k)) : -1);   // a missing parameter must not match an empty label
    S.occ = find(D.occupations, "o");
    S.deg = find(D.degrees, "g");
    S.state = find(D.states, "e");
    S.comp = find(D.competencies, "c");
    fillStates(); fillComps(); fillDegrees();
  }
  function render() {
    document.querySelectorAll("[data-view]").forEach(b => b.classList.toggle("on", b.dataset.view === S.view));
    ["job", "degree", "nation"].forEach(v => ($("#v-" + v).hidden = v !== S.view));
    if (S.view === "job") renderJob(); else if (S.view === "degree") renderDegree(); else renderNation();
    writeHash();
  }
  const renderFoot = () => ($("#footNote").textContent = X(
    `Demanda: ${fmt(D.meta.n_vacancies_am)} vacantes de Indeed México (junio de 2026) con habilidades AM. ` +
    `Oferta: ${fmt(D.meta.n_syllabi_am)} programas de asignatura del TecNM; la oferta es nacional y el filtro de estado solo cambia la demanda. ` +
    `Las asignaturas de tronco común cuentan para todas las carreras. «No se enseña» = no aparece en los programas recopilados de esa carrera.`,
    `Demand: ${fmt(D.meta.n_vacancies_am)} Indeed México job postings (June 2026) with AM skills. ` +
    `Supply: ${fmt(D.meta.n_syllabi_am)} TecNM course syllabi; supply is national, so the state filter changes demand only. ` +
    `Common-core courses count for every degree. "Not taught" = not found in that degree's collected syllabi. ` +
    `Skill, degree and course names are in English; job titles stay in their original language.`));
  addEventListener("langchange", () => { fillStates(); fillComps(); fillDegrees(); renderLegends(); renderFoot(); if (!occSug.hidden) occSuggest(); render(); });
  readHash();
  renderLegends();
  renderFoot();
  render();
})();
