"""Build the static data files of the AM skills dashboard.

Reads final_dataset/ (jobs and TecNM syllabi aligned with the verified AM taxonomy), the state geometry
and geocodes in report/data/geo/, the Spanish syllabus metadata, and the cached concept embeddings, and
writes three JavaScript files into data/:

    data.js      window.AM_DATA      concepts, vacancies, syllabi, links, similar concepts
    geo.js       window.AM_GEO       Mexico states (+ neighbouring countries), rewound for d3
    examples.js  window.AM_EXAMPLES  up to 3 job phrasings and 3 syllabus items per concept

JavaScript (not JSON) is used so the page also works when index.html is opened from disk (file://).

Run:   python3 build/build_data.py          (or  TECNM_ROOT=/path/to/project python3 build/build_data.py)
"""
from __future__ import annotations

import json
import re
import unicodedata
from collections import Counter, defaultdict
from pathlib import Path

import numpy as np
import pandas as pd

import os

# The source data stay in the (private) TecNM scraper project; only the built files in data/ are published.
# Point TECNM_ROOT at that project, or keep it next to this repository.
HERE = Path(__file__).resolve().parents[1]
ROOT = Path(os.environ.get("TECNM_ROOT", HERE.parent / "TecNM scrapper")).resolve()
assert (ROOT / "final_dataset").exists(), f"TecNM project not found at {ROOT}; set TECNM_ROOT"
FD = ROOT / "final_dataset"
GEO = ROOT / "report" / "data" / "geo"
SYL = ROOT / "extracted_skills" / "signatures skills" / "dataset_syllabus"
EMB = ROOT / "extracted_skills" / "AM_taxonomy_v2" / "data"
OUT = HERE / "data"
OUT.mkdir(parents=True, exist_ok=True)
N_SIMILAR = 10


def key(s) -> str:
    s = unicodedata.normalize("NFKD", str(s)).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9]+", " ", s.lower()).strip()


# ── states ────────────────────────────────────────────────────────────────────
geo = json.loads((GEO / "mx_states.geojson").read_text(encoding="utf-8"))
STATES = sorted(f["properties"]["state"] for f in geo["features"])
ALIAS = {"state of mexico": "Estado de México", "mexico": "Estado de México", "mexico city": "Ciudad de México",
         "cdmx": "Ciudad de México", "distrito federal": "Ciudad de México",
         "coahuila de zaragoza": "Coahuila", "veracruz de ignacio de la llave": "Veracruz",
         "michoacan de ocampo": "Michoacán"}
SKEY = {key(s): s for s in STATES} | {k: v for k, v in ALIAS.items()}
SIDX = {s: i for i, s in enumerate(STATES)}
REGION = {  # regions used in the report (Norte / Centro) plus the rest, for the ranking table only
    **{s: "Norte" for s in ["Baja California", "Baja California Sur", "Sonora", "Chihuahua", "Coahuila",
                            "Nuevo León", "Tamaulipas", "Sinaloa", "Durango"]},
    **{s: "Centro-Occidente" for s in ["Zacatecas", "San Luis Potosí", "Aguascalientes", "Jalisco", "Nayarit",
                                        "Colima", "Michoacán", "Guanajuato", "Querétaro"]},
    **{s: "Centro" for s in ["Hidalgo", "Estado de México", "Ciudad de México", "Morelos", "Tlaxcala", "Puebla"]},
    **{s: "Sur-Sureste" for s in ["Guerrero", "Oaxaca", "Chiapas", "Veracruz", "Tabasco", "Campeche", "Yucatán",
                                   "Quintana Roo"]},
}


def state_idx(s) -> int:
    if pd.isna(s):
        return -1
    return SIDX.get(SKEY.get(key(s), ""), -1)


class Pool:
    """String interning: values are stored once and referenced by index."""

    def __init__(self):
        self.items, self.idx = [], {}

    def __call__(self, v) -> int:
        v = "" if pd.isna(v) else str(v)
        if v not in self.idx:
            self.idx[v] = len(self.items)
            self.items.append(v)
        return self.idx[v]


# ── concepts ──────────────────────────────────────────────────────────────────
tax = pd.read_csv(FD / "AM_taxonomy_final.csv")
CIDX = {c: i for i, c in enumerate(tax.concept_id)}
fam, comp, sub = Pool(), Pool(), Pool()
concepts = {
    "id": tax.concept_id.tolist(),
    "es": tax.concept_es.fillna("").tolist(),
    "en": tax.concept_en.fillna("").tolist(),
    "alias": [("" if pd.isna(a) else a) for a in tax.aliases_es],
    "fam": [fam(f) for f in tax.family_es],
    "comp": [comp(c) for c in tax.competencia_es],
    "sub": [sub(s) for s in tax.subcompetencia_es],
}

# ── vacancies (only those with at least one AM concept are stored) ────────────
post = pd.read_csv(FD / "jobs_postings.csv")
post["si"] = post.state.map(state_idx)
assert (post.si >= 0).sum() == post.state.notna().sum(), "unmatched job state"
jobs_total_by_state = post[post.si >= 0].groupby("si").size().reindex(range(len(STATES)), fill_value=0).tolist()

ment = pd.read_csv(FD / "jobs_AM_skill_mentions.csv",
                   usecols=["vacancy_id", "concept_id", "raw_skill_text", "sinco_unit_group_description",
                            "naics_2025_category"])
am_vac = post[post.vacancy_id.isin(set(ment.vacancy_id))].reset_index(drop=True)
VIDX = {v: i for i, v in enumerate(am_vac.vacancy_id)}

city_geo = pd.read_csv(GEO / "cities_geocoded.csv").dropna(subset=["lat", "lon"])
CITY_LL = {(state_idx(r.state), key(r.city)): (round(r.lat, 3), round(r.lon, 3)) for r in city_geo.itertuples()}


SCIAN_ES = {  # SCIAN subsector names in Spanish (long official names shortened)
    "311": "Industria alimentaria", "312": "Bebidas y tabaco", "313": "Insumos textiles",
    "314": "Productos textiles (excepto prendas)", "315": "Prendas de vestir", "316": "Cuero y piel",
    "321": "Industria de la madera", "322": "Industria del papel", "323": "Impresión e industrias conexas",
    "324": "Derivados del petróleo y del carbón", "325": "Industria química", "326": "Plástico y hule",
    "327": "Minerales no metálicos", "331": "Industrias metálicas básicas", "332": "Productos metálicos",
    "333": "Maquinaria y equipo", "334": "Equipo de cómputo, comunicación y electrónica",
    "335": "Equipo eléctrico y aparatos", "336": "Equipo de transporte", "337": "Muebles y productos relacionados",
    "339": "Otras industrias manufactureras", "NOT_MFG": "No manufacturera",
}


def tidy_title(t) -> str:
    t = re.sub(r"\s+", " ", str(t)).strip(" -–|·")
    return t[:1].upper() + t[1:] if t else t


emp, title, occ, ind, city = Pool(), Pool(), Pool(), Pool(), Pool()
IND_EN = {}
city_ll = {}
vac = {"s": [], "c": [], "e": [], "t": [], "o": [], "i": []}
for r in am_vac.itertuples():
    vac["s"].append(int(r.si))
    ci = city(r.city if pd.notna(r.city) else "")
    vac["c"].append(ci)
    if (r.si, key(r.city)) in CITY_LL:
        city_ll[ci] = CITY_LL[(r.si, key(r.city))]
    vac["e"].append(emp(r.empresa))
    vac["t"].append(title(tidy_title(r.puesto)))
    vac["o"].append(occ(r.sinco_unit_group_description))
    code = str(r.naics_2025_code)
    lab = "Sin clasificar" if code not in SCIAN_ES else SCIAN_ES[code] + ("" if code == "NOT_MFG" else f" ({code})")
    vac["i"].append(ind(lab))
    IND_EN[lab] = ("Unclassified" if code not in SCIAN_ES else "Not manufacturing" if code == "NOT_MFG"
                   else f"{r.naics_2025_category.replace(' Manufacturing', '')} ({code})")
city_state = {}
for s, c in zip(vac["s"], vac["c"]):
    city_state.setdefault(c, s)

job_links = defaultdict(set)
for v, c in zip(ment.vacancy_id, ment.concept_id):
    job_links[CIDX[c]].add(VIDX[v])

# ── syllabi (one unit = one course syllabus at one campus, as in syllabus_subjects.csv) ──
subj = pd.read_csv(FD / "syllabus_subjects.csv")
en = pd.read_csv(SYL / "resultado_english_ksa.csv",
                 usecols=["subject_row_id", "campus", "degree", "subject", "source_file", "states_offering_this_file"]
                 ).drop_duplicates("subject_row_id")
es = pd.read_csv(SYL / "resultado_spanish_ksa.csv",
                 usecols=["subject_row_id", "campus", "carrera", "asignatura"]).drop_duplicates("subject_row_id")
m = en.merge(es, on="subject_row_id", suffixes=("_en", "_es"))
m = m.drop_duplicates(["campus_en", "source_file", "degree", "subject"])
subj = subj.merge(m, left_on=["campus", "source_file", "degree", "subject"],
                  right_on=["campus_en", "source_file", "degree", "subject"], how="left")
print(f"syllabi: {len(subj)}; Spanish metadata found for {subj.asignatura.notna().sum()}")

LEAD = re.compile(r"^(ingenier[ií]a|licenciatura|arquitectura|contador|gastronom[ií]a|maestr[ií]a|medicina|t[eé]cnico|profesional|meteorolog[ií]a|econom[ií]a)", re.I)


def degrees(raw, raw_en) -> list[str]:
    """Clean the free-text degree field; a field that lists several degrees is split into each one."""
    t = str(raw if pd.notna(raw) else raw_en or "").strip().rstrip(".")
    t = re.sub(r"\bIng\.\s*|\bIngeniera\s+", "Ingeniería ", t)
    t = re.sub(r"\s*\n\s*", ", ", t)
    t = re.sub(r"^Innovación Agrícola", "Ingeniería en Innovación Agrícola", t)
    if not re.search(r"[A-Za-zÁÉÍÓÚáéíóú]{3}", t):
        return ["Sin especificar"]
    if re.match(r"^tod[ao]s?\s+las\s+carreras", t, re.I) or key(t) == "all degree programs":
        return ["Tronco común (todas las carreras)"]
    parts = re.split(r"[,;]\s*|\s+(?=Ingenier[ií]a\s)|\s+e\s+(?=Ingenier)|\s+y\s+(?=Ingenier|Gastronom|Profesional|Licenciatura|Contador|[mM]ecatr)", t)
    out, prefix = [], ""
    for p in parts:
        p = re.sub(r"^(y|e)\s+", "", p.strip())
        p = re.sub(r"\s+y afines$", "", p).strip()
        if not p or key(p) in {"afines"}:
            continue
        mt = LEAD.match(p)
        if mt:
            prefix = "Ingeniería" if mt.group(1).lower().startswith("ingenier") else ""
        elif prefix and len(parts) > 1:
            p = f"{prefix} {p}"
        p = re.sub(r"^Ingenier[ií]a\s+", "Ingeniería ", p[:1].upper() + p[1:])
        out.append(p)
    return out or ["Sin especificar"]


def degree_key(name: str) -> str:
    k = key(name)
    k = re.sub(r"^ingenieria (en |de )?", "ingenieria ", k)
    return k


campus_geo = pd.read_csv(GEO / "campuses_geocoded.csv").dropna(subset=["lat", "lon"])
CAMPUS_LL = {key(r.campus): (round(r.lat, 3), round(r.lon, 3)) for r in campus_geo.itertuples()}

campus, degree, course = Pool(), Pool(), Pool()
campus_ll, campus_state = {}, {}
docs = {"s": [], "p": [], "d": [], "a": [], "o": []}
syl_total_by_state = [0] * len(STATES)
syl_total_offered = [0] * len(STATES)
DOC = {}
course_en, campus_en, doc_deg_en = defaultdict(Counter), {}, []
for r in subj.itertuples():
    si = state_idx(r.state)
    assert si >= 0, r.state
    cname = r.campus_es if pd.notna(r.campus_es) else r.campus
    ci = campus(cname)
    campus_state.setdefault(ci, si)
    if key(cname) in CAMPUS_LL:
        campus_ll[ci] = CAMPUS_LL[key(cname)]
    offered = sorted({state_idx(x) for x in str(r.states_offering_this_file or "").split(";")} - {-1} | {si})
    syl_total_by_state[si] += 1
    for o in offered:
        syl_total_offered[o] += 1
    DOC[(r.campus, r.source_file, r.degree, r.subject)] = len(docs["s"])
    docs["s"].append(si)
    docs["p"].append(ci)
    docs["d"].append([degree(d) for d in degrees(r.carrera, r.degree)])
    docs["a"].append(course(r.asignatura if pd.notna(r.asignatura) else r.subject))
    course_en[docs["a"][-1]][r.subject] += 1
    campus_en.setdefault(ci, r.campus)
    doc_deg_en.append(r.degree)
    docs["o"].append(offered if offered != [si] else 0)

# merge spelling variants of the same degree ("Ingeniería en Electrónica" = "Ingeniería Electrónica")
groups = defaultdict(Counter)
for ds in docs["d"]:
    for d in ds:
        groups[degree_key(degree.items[d])][degree.items[d]] += 1


def display(c: Counter) -> str:  # most frequent spelling, preferring capitalised words
    return max(c, key=lambda v: (c[v] + 1000 * sum(w[:1].isupper() for w in v.split() if len(w) > 3), -len(v)))


canon = Pool()
remap = {}
for d, name in enumerate(degree.items):
    remap[d] = canon(display(groups[degree_key(name)])) if degree_key(name) in groups else canon(name)
docs["d"] = [sorted({remap[d] for d in ds}) for ds in docs["d"]]
degree = canon

# English degree names: the English field of syllabi that belong to exactly one degree
deg_en = defaultdict(Counter)
for ds, raw in zip(docs["d"], doc_deg_en):
    if len(ds) == 1 and isinstance(raw, str) and "," not in raw:
        deg_en[ds[0]][raw.strip().rstrip(".")] += 1
DEG_FIXED = {"Tronco común (todas las carreras)": "Common core (all degrees)", "Sin especificar": "Unspecified",
             # degrees whose syllabi never carry a single English degree name
             "Ingeniería Química": "Chemical Engineering", "Ingeniería en Nanotecnología": "Nanotechnology Engineering",
             "Ingeniería Aeronáutica": "Aeronautical Engineering", "Ingeniería en Materiales": "Materials Engineering",
             "Ingeniería en Industrias Alimentarias": "Food Industry Engineering", "Ingeniería Petrolera": "Petroleum Engineering",
             "Ingeniería en Geociencias": "Geosciences Engineering", "Ingeniería en Administración": "Administration Engineering",
             "Ingeniería en Logística": "Logistics Engineering", "Ingeniería Ferroviaria (Programas nuevos)": "Railway Engineering (new programmes)",
             "Ingeniería en Animación Digital y Efectos Visuales": "Digital Animation and Visual Effects Engineering",
             "Fisiología": "Physiology", "Anatomía y primeros auxilios": "Anatomy and First Aid",
             "Ingeniería Informática": "Informatics Engineering", "Licenciatura en Administración": "Bachelor in Administration",
             "Ingeniería Forestal": "Forestry Engineering", "Licenciatura en Biología": "Bachelor in Biology",
             "Ingenierías: Eléctrica": "Electrical Engineering", "Ingeniería Energía Renovables": "Renewable Energy Engineering",
             "Electrónica para Supervisión": "Electronics for Supervision", "Control y Protección": "Control and Protection",
             "Artes de Pesca Menores": "Small-scale Fishing Gear", "Administración y Contabilidad": "Administration and Accounting",
             "Inteligencia Artificial Aplicada.": "Applied Artificial Intelligence", "Ingeniero en Gestión Empresarial": "Business Management Engineering",
             "Ingenierías (Electromecánica": "Electromechanical Engineering", "Ingeniería Ambiental y afines)": "Environmental Engineering and related",
             "Ingeniería Industrial (Especialidad en logística": "Industrial Engineering (Logistics specialty)",
             "Ingeniería calidad y manufactura)": "Quality and Manufacturing Engineering", "Ciencia": "Science",
             "Ingeniería de calidad y productividad /": "Quality and Productivity Engineering", "Ingeniería en": "Engineering (unspecified)",
             "Ingeniería en Innovación Agrícola": "Sustainable Agricultural Innovation Engineering"}
degrees_en = [DEG_FIXED.get(nm) or (deg_en[i].most_common(1)[0][0] if deg_en[i] else nm) for i, nm in enumerate(degree.items)]

items = pd.read_csv(FD / "syllabus_AM_skill_items.csv",
                    usecols=["campus", "source_file", "degree", "subject", "concept_id", "item_es", "skill_text", "item_id"])
items["doc"] = [DOC.get(k, -1) for k in zip(items.campus, items.source_file, items.degree, items.subject)]
assert (items.doc >= 0).all(), "syllabus item without its syllabus row"
syl_links = defaultdict(set)
for d, c in zip(items.doc, items.concept_id):
    syl_links[CIDX[c]].add(int(d))

# ── similar concepts (cached embeddings; no API call is made) ─────────────────
def ctext(a, b):
    return f"{a} / {b}" if b and b != a else a


similar = [[] for _ in CIDX]
tf, vf = EMB / "emb_texts.json", EMB / "emb_vecs.npy"
if tf.exists() and vf.exists():
    texts = json.loads(tf.read_text(encoding="utf-8"))["texts"]
    ti = {t: i for i, t in enumerate(texts)}
    want = [ctext(a, b if isinstance(b, str) else "") for a, b in zip(tax.concept_es, tax.concept_en)]
    have = [ti.get(t, -1) for t in want]
    print(f"embeddings cached for {sum(h >= 0 for h in have)} of {len(want)} concepts")
    vecs = np.load(vf, mmap_mode="r")
    ok = np.array([h >= 0 for h in have])
    E = np.zeros((len(want), vecs.shape[1]), np.float32)
    E[ok] = vecs[[h for h in have if h >= 0]]
    E /= np.maximum(np.linalg.norm(E, axis=1, keepdims=True), 1e-9)
    np.seterr(all="ignore")  # spurious matmul warnings from Accelerate on Apple silicon
    for s in range(0, len(E), 1000):
        S = E[s:s + 1000] @ E.T
        for r in range(S.shape[0]):
            S[r, s + r] = -1
        top = np.argpartition(-S, N_SIMILAR, axis=1)[:, :N_SIMILAR]
        for r in range(S.shape[0]):
            if not ok[s + r]:
                continue
            t = top[r][np.argsort(-S[r, top[r]])]
            similar[s + r] = [int(j) for j in t if S[r, j] >= 0.45]
else:
    print("embedding cache not found: similar concepts fall back to hierarchy and family only")

hier = pd.read_csv(FD / "AM_concept_hierarchy.csv")
parents, children = defaultdict(list), defaultdict(list)
for p, c in zip(hier.parent_concept_id, hier.child_concept_id):
    if p in CIDX and c in CIDX:
        children[CIDX[p]].append(CIDX[c])
        parents[CIDX[c]].append(CIDX[p])

# ── English labels ────────────────────────────────────────────────────────────
v2 = pd.read_csv(ROOT / "extracted_skills" / "AM_taxonomy_v2" / "output" / "AM_taxonomy_v2.csv",
                 usecols=["hypernym_es", "hypernym_en"]).dropna().drop_duplicates("hypernym_es")
FAM_EN = dict(zip(v2.hypernym_es, v2.hypernym_en))
COMP_EN = dict(zip(tax.competencia_es, tax.competency_en))
OCC_EN = json.loads((HERE / "build" / "occupations_en.json").read_text(encoding="utf-8"))
miss = [f for f in fam.items if f not in FAM_EN] + [o for o in occ.items if o and o not in OCC_EN]
print("labels without English:", len(miss), miss[:5])

# ── write ─────────────────────────────────────────────────────────────────────
n = len(CIDX)
data = {
    "meta": {
        "source": "final_dataset/ (verified AM taxonomy; Indeed México job postings, June 2026; TecNM syllabi)",
        "n_concepts": n, "n_vacancies_total": int(len(post)), "n_vacancies_am": int(len(am_vac)),
        "n_syllabi_total": int(len(subj)), "n_syllabi_am": int(len({d for s in syl_links.values() for d in s})),
    },
    "states": STATES,
    "region": [REGION.get(s, "") for s in STATES],
    "jobsTotal": jobs_total_by_state,
    "sylTotal": syl_total_by_state,
    "sylTotalOffered": syl_total_offered,
    "concepts": concepts,
    "families": fam.items, "competencies": comp.items, "subcompetencies": sub.items,
    "vac": vac, "employers": emp.items, "titles": title.items, "occupations": occ.items, "industries": ind.items,
    "cities": city.items, "cityLL": {str(k): v for k, v in city_ll.items()},
    "cityState": {str(k): v for k, v in city_state.items()},
    "docs": docs, "campuses": campus.items, "degrees": degree.items, "courses": course.items,
    "campusLL": {str(k): v for k, v in campus_ll.items()},
    "campusState": {str(k): v for k, v in campus_state.items()},
    "jobLinks": [sorted(job_links.get(i, ())) for i in range(n)],
    "sylLinks": [sorted(syl_links.get(i, ())) for i in range(n)],
    "similar": similar,
    "parents": [parents.get(i, []) for i in range(n)],
    "children": [children.get(i, []) for i in range(n)],
    "en": {  # English labels, index-aligned with the Spanish lists above (Spanish is kept where none exists)
        "families": [FAM_EN.get(f, f) for f in fam.items],
        "competencies": [COMP_EN.get(c, c) for c in comp.items],
        "occupations": [OCC_EN.get(o) or o for o in occ.items],
        "industries": [IND_EN.get(i, i) for i in ind.items],
        "degrees": degrees_en,
        "courses": [course_en[i].most_common(1)[0][0] if course_en[i] else c for i, c in enumerate(course.items)],
        "campuses": [campus_en.get(i, c) for i, c in enumerate(campus.items)],
    },
}


def write_js(name, var, obj):
    p = OUT / name
    p.write_text(f"window.{var}=" + json.dumps(obj, ensure_ascii=False, separators=(",", ":")) + ";\n",
                 encoding="utf-8")
    print(f"{name}: {p.stat().st_size / 1e6:.2f} MB")


write_js("data.js", "AM_DATA", data)

# examples: the most frequent phrasings per concept
ex_j, ex_s, ex_se = defaultdict(Counter), defaultdict(Counter), defaultdict(Counter)
for c, t in zip(ment.concept_id, ment.raw_skill_text):
    if isinstance(t, str):
        ex_j[CIDX[c]][t.strip()] += 1
for c, t, te in zip(items.concept_id, items.item_es, items.skill_text):
    if isinstance(t, str):
        ex_s[CIDX[c]][t.strip()] += 1
    if isinstance(te, str):
        ex_se[CIDX[c]][te.strip()] += 1
write_js("examples.js", "AM_EXAMPLES", {
    "j": [[t for t, _ in ex_j[i].most_common(3)] for i in range(n)],
    "s": [[t for t, _ in ex_s[i].most_common(3)] for i in range(n)],
    "s_en": [[t for t, _ in ex_se[i].most_common(3)] for i in range(n)],
})


# geometry: round coordinates and rewind rings for d3 (exterior clockwise)
def area(ring):
    return sum(x0 * y1 - x1 * y0 for (x0, y0), (x1, y1) in zip(ring, ring[1:] + ring[:1])) / 2


def rewind(rings):
    out = []
    for k, ring in enumerate(rings):
        ring = [[round(x, 3), round(y, 3)] for x, y in ring]
        ring = [p for j, p in enumerate(ring) if j == 0 or p != ring[j - 1]]
        a = area(ring)
        out.append(ring[::-1] if (a > 0) == (k == 0) else ring)  # exterior: clockwise (negative area)
    return out


def prep(fc, name_key):
    feats = []
    for f in fc["features"]:
        g = f["geometry"]
        polys = [g["coordinates"]] if g["type"] == "Polygon" else g["coordinates"]
        feats.append({"type": "Feature", "properties": {"name": f["properties"][name_key]},
                      "geometry": {"type": "MultiPolygon", "coordinates": [rewind(p) for p in polys]}})
    return {"type": "FeatureCollection", "features": feats}


nb = json.loads((GEO / "neighbours.geojson").read_text(encoding="utf-8"))
write_js("geo.js", "AM_GEO", {"states": prep(geo, "state"), "neighbours": prep(nb, "admin")})

# sanity checks against the published numbers
assert len(am_vac) == 10870, len(am_vac)
assert sum(len(v) for v in job_links.values()) == ment.drop_duplicates(["vacancy_id", "concept_id"]).shape[0]
print("degrees:", len(degree.items), "| campuses:", len(campus.items), "with coords:", len(campus_ll),
      "| cities:", len(city.items), "with coords:", len(city_ll))
print("top degrees:", [(degree.items[d], n) for d, n in Counter(d for ds in docs["d"] for d in ds).most_common(60)])
