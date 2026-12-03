# Atlas de habilidades de manufactura avanzada

An interactive map of Mexico. It shows where advanced-manufacturing (AM) skills are **requested**, using job postings from Indeed México (June 2026). It also shows where they are **taught**, using TecNM course syllabi. Both sources are linked through the verified AM taxonomy in `final_dataset/`.

It is a plain static site: HTML, CSS and JS, with D3 vendored. There is no build step and no server.

- **Locally:** double-click `index.html`. It also works from `file://`, because the data ships as `.js` files, not as JSON that would have to be fetched.
- **Live site:** https://habilidades-avanzadas.github.io/ (map) and https://habilidades-avanzadas.github.io/brechas.html (gaps).
  It is published from the `main` branch of the repository `habilidades-avanzadas/habilidades-avanzadas.github.io`.

## What it does

1. **Search** a skill in Spanish or English (accents are optional). Suggestions show how many job postings and how many syllabi contain each skill. You can also add a whole skill family.
2. After you pick a skill, related skills are offered:
   - **similar** skills, by semantic similarity of concept embeddings;
   - **broader** and **narrower** skills, from the taxonomy hierarchy.
3. **Map:** you can switch between two views. Both show counts, never percentages.
   - **Demanda:** postings by state, plus city dots.
   - **Oferta:** syllabi by state, plus campus dots. Hatched states mean no syllabi were collected there.
4. **Recorrido / Tour** animates the two views in turn. It runs automatically the first time a skill is selected.
5. Click a state, either on the map or in the ranking, to see:
   - the demand side: occupations (SINCO), job titles, industries (SCIAN), employers and cities;
   - the supply side: degrees, courses and campuses;
   - the most frequent AM skills in that state;
   - real phrasings of the selected skill, from postings and from syllabi.
6. The URL hash stores the view, for example `#h=<concept_id>&m=supply&e=Nuevo León`, so any view can be shared as a link.

## Gaps page (`brechas.html`)

Linked from the map. It uses the same data file. A state filter changes the **demand** side only; the TecNM curriculum is national.

- **Quiero este empleo:** pick an occupation (SINCO), or type a job title that maps to its occupation. It shows:
  - degrees ranked by how much of the occupation's AM skill demand their syllabi cover;
  - the occupation's skills marked ✓ taught, ~ related or ✗ missing, with the courses that teach them.
- **Estudié esta carrera:** occupations ranked by reach, i.e. vacancies × coverage, so large occupations count. It also shows a NIST competency profile: postings against skills the degree teaches.
- **Brechas nacionales:** a scatter plot of demand against supply for every skill, a list of the most-requested skills taught in no syllabus or in very few, and a degree × NIST competency coverage heatmap.

Coverage rules:
- Each skill is weighted by the number of postings that mention it.
- **Exact:** the degree, or the common core every student takes, teaches the same concept.
- **Related:** it teaches a broader, narrower or very similar concept, using the taxonomy hierarchy and the 5 nearest concepts by embedding.
- Only degrees with at least 20 collected syllabi are compared.
- "Not taught" means not found in that degree's collected syllabi.

## Language

An **ES | EN** switch in the header changes both pages. The choice is remembered in the browser and travels in links
(`#lang=en`).
- Interface text is translated in `i18n.js`, which also has the page-level text.
- Skill, family, NIST competency, industry (NAICS), degree, course and campus names come from the English fields of the data.
- The SINCO occupation names have no official English version. They are translated in `build/occupations_en.json`.
- Job titles, employers, cities and job-posting phrasings stay in their original language.

## Rebuilding the data

```bash
python3 build/build_data.py
```

The script reads `final_dataset/`, `report/data/geo/`, the Spanish and English syllabus metadata in `extracted_skills/signatures skills/dataset_syllabus/`, and the cached concept embeddings in `extracted_skills/AM_taxonomy_v2/data/`.

The embeddings are read from the local cache only, so no API call is made. If the cache is missing, the similar-skill suggestions fall back to the hierarchy.

It writes three files to `data/`:

| File | Contents |
|---|---|
| `data.js` | concepts, postings, syllabi, links, similar skills |
| `geo.js` | state and neighbouring-country shapes |
| `examples.js` | phrasings, loaded only when a skill is selected |

## Counting rules

- A posting counts once, however many of the selected skills it mentions. The same applies to a syllabus.
- A syllabus belongs to the state of the campus that published it. A checkbox under the map can also count it in every state that publishes the identical (national) file.
- Only counts are shown, never percentages. Many TecNM courses are common to several degrees, so shares of all collected syllabi would mislead.
