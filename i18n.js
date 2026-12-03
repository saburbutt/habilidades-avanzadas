/* Language switch (ES | EN) shared by both pages.
   Static text: elements carry the English text in data-en (and data-en-ph for placeholders); the Spanish
   original is kept in data-es the first time. Dynamic text: X("español", "English").
   Data labels: the English lists in AM_DATA.en (Spanish is used where no English exists).
   The choice is remembered in this browser and can be forced with #lang=en in the URL. */
(() => {
  "use strict";
  const KEY = "am-lang";
  const fromHash = new URLSearchParams(location.hash.slice(1)).get("lang");
  let stored = null;
  try { stored = localStorage.getItem(KEY); } catch (e) { /* storage blocked: default to Spanish */ }
  let lang = fromHash === "en" || fromHash === "es" ? fromHash : stored === "en" ? "en" : "es";

  const X = (es, en) => (lang === "en" ? en : es);
  function applyStatic() {
    document.documentElement.lang = lang;
    document.querySelectorAll("[data-en]").forEach(el => {
      if (el.dataset.es == null) el.dataset.es = el.innerHTML;
      el.innerHTML = lang === "en" ? el.dataset.en : el.dataset.es;
    });
    document.querySelectorAll("[data-en-ph]").forEach(el => {
      if (el.dataset.esPh == null) el.dataset.esPh = el.placeholder;
      el.placeholder = lang === "en" ? el.dataset.enPh : el.dataset.esPh;
    });
    document.querySelectorAll("[data-lang]").forEach(b => {
      b.classList.toggle("on", b.dataset.lang === lang);
      b.setAttribute("aria-pressed", String(b.dataset.lang === lang));
    });
    document.querySelectorAll("a[data-page]").forEach(a => (a.href = a.dataset.page + (lang === "en" ? "#lang=en" : "")));
  }
  function setLang(l) {
    if (l === lang) return;
    lang = l;
    try { localStorage.setItem(KEY, l); } catch (e) { /* not remembered; the URL still carries it */ }
    applyStatic();
    dispatchEvent(new Event("langchange"));
  }
  document.addEventListener("click", e => { const b = e.target.closest("[data-lang]"); if (b) setLang(b.dataset.lang); });
  addEventListener("hashchange", () => {   // a pasted link with #...&lang=en on the same page
    const l = new URLSearchParams(location.hash.slice(1)).get("lang");
    if (l === "en" || l === "es") setLang(l);
  });

  const D = window.AM_DATA, E = D.en || {};
  const pick = (es, en, i) => (lang === "en" && en && en[i] ? en[i] : es[i]);
  window.I18N = {
    get lang() { return lang; },
    X, applyStatic, setLang,
    concept: i => (lang === "en" && D.concepts.en[i] ? D.concepts.en[i] : D.concepts.es[i]),
    family: i => pick(D.families, E.families, i),
    comp: i => pick(D.competencies, E.competencies, i),
    occ: i => pick(D.occupations, E.occupations, i),
    ind: i => pick(D.industries, E.industries, i),
    degree: i => pick(D.degrees, E.degrees, i),
    course: i => pick(D.courses, E.courses, i),
    campus: i => pick(D.campuses, E.campuses, i),
    mexico: () => X("México", "Mexico"),
  };
  applyStatic();
})();
