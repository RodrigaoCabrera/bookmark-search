---
version: 1
slug: "src-pages-index-astro"
primary_target: "src/pages/index.astro"
related_targets: []
---

# Surface brief: search page (`src/pages/index.astro`)

Scope: the single page of the app. Mode: Operate.
Audience and job: the author, at a desktop mid-work, finds a remembered saved post by words or meaning and opens it on Instagram. Frequent, short visits.
Content: real saved posts (thumbnail, author, caption excerpt with marked matches, origin), facets (source, type, author). States: browsing (empty q), results, no results, search error, semantic unavailable (Ollama off), deleting, missing thumbnail, loading more.
Constraints: Spanish (rioplatense) copy; no Instagram look; not decorated, not dense, not generic; captions are untrusted text (textContent only).

## Direction contract

THESIS: Finding a saved post reads like finding your way in the Buenos Aires subte: one clear sign at the top and line colours that tell where each result came from. Refuses the category default of a grey search bar over a uniform card grid with a blue accent.

OWN-WORLD: Night-navy signage band (#141a2e) with white bold grotesk; light grey ground; white cards. Line colours in full flat fill do real jobs only: media type roundels (video red, carrusel blue, imagen green) and origin roundels (palabra clave celeste, significado amarillo). Yellow highlight for matched words. Thumbnails keep their own colour, never tinted (raise from zoo map). Hierarchy by size and weight of one grotesk only, no decorative boxes or shadows (raise from specimen). Every card carries the same furniture in the same place: thumbnail, author sign strip, excerpt (raise from character roster).

STORY: The visitor types what they remember, sees results arrive as they type, recognizes the post by image and words, reads by the roundels whether it matched by keyword, meaning or both, and opens it on Instagram.

FIRST VIEWPORT: Navy band across the top: small brand line, then a 68px-tall white search field with the query in large bold type and the result count at its right; under it a row of filter chips as line roundels (type) plus author and source selects. Below on the grey ground: a one-line meta row (order, origin legend), then a four-column grid of cards (thumbnail 210px tall, author sign strip with type roundel and origin roundels, three-line excerpt).

FORM: Señalética del subte, candidate 4 of 7 on my ordered list, seed: 041c2c59bbf667b7. Signature move: the origin marker drawn as subte line roundels, with "los dos" as a combination-station glyph (two roundels joined by a bar), the same glyph in the legend and on every card.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
