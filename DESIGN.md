---
name: Guardados
description: Local search over saved Instagram posts, signed like the Buenos Aires subte.
colors:
  band: "#141a2e"
  band-raised: "#232b45"
  band-ink: "#ffffff"
  band-muted: "#aab2c8"
  ground: "#eef0f3"
  surface: "#ffffff"
  ink: "#14161a"
  ink-2: "#3a3f4b"
  ink-3: "#5b6170"
  rule: "#e1e4ea"
  line-video: "#e3302f"
  line-carousel: "#2c48b4"
  line-image: "#13994a"
  line-text: "#8b3fbf"
  origin-keyword: "#12a7b8"
  origin-semantic: "#f2bd1d"
  mark: "#ffe066"
  focus: "#12a7b8"
  danger: "#c4231f"
typography:
  display:
    fontFamily: "'Archivo Variable', 'Helvetica Neue', Arial, sans-serif"
    fontSize: "1.75rem"
    fontWeight: 700
    lineHeight: 1.5
    letterSpacing: "-0.02em"
  headline:
    fontFamily: "'Archivo Variable', 'Helvetica Neue', Arial, sans-serif"
    fontSize: "1.375rem"
    fontWeight: 750
    lineHeight: 1.5
    letterSpacing: "-0.015em"
  title:
    fontFamily: "'Archivo Variable', 'Helvetica Neue', Arial, sans-serif"
    fontSize: "1.125rem"
    fontWeight: 750
    lineHeight: 1.5
    letterSpacing: "-0.01em"
  title-sign:
    fontFamily: "'Archivo Variable', 'Helvetica Neue', Arial, sans-serif"
    fontSize: "1rem"
    fontWeight: 750
    lineHeight: 1.5
    letterSpacing: "-0.01em"
  body:
    fontFamily: "'Archivo Variable', 'Helvetica Neue', Arial, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.5
    fontFeature: "tnum"
  body-sm:
    fontFamily: "'Archivo Variable', 'Helvetica Neue', Arial, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.5
  label:
    fontFamily: "'Archivo Variable', 'Helvetica Neue', Arial, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 650
    lineHeight: 1.5
  brand:
    fontFamily: "'Archivo Variable', 'Helvetica Neue', Arial, sans-serif"
    fontSize: "0.9375rem"
    fontWeight: 700
    lineHeight: 1.5
    letterSpacing: "0.01em"
rounded:
  sm: "8px"
  md: "12px"
  pill: "999px"
  roundel: "50%"
spacing:
  xs: "0.5rem"
  sm: "0.625rem"
  card: "0.875rem"
  md: "1rem"
  lg: "1.25rem"
  xl: "1.5rem"
  gutter: "3.5rem"
components:
  search-field:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    typography: "{typography.display}"
    rounded: "{rounded.sm}"
    padding: "0 1.5rem"
    height: "4.25rem"
  chip-type:
    backgroundColor: "{colors.band-raised}"
    textColor: "{colors.band-ink}"
    typography: "{typography.label}"
    rounded: "{rounded.pill}"
    padding: "0 1rem 0 0.5rem"
    height: "2.5rem"
  chip-type-selected:
    backgroundColor: "{colors.band-ink}"
    textColor: "{colors.band}"
  field-band:
    backgroundColor: "{colors.band-raised}"
    textColor: "{colors.band-ink}"
    rounded: "{rounded.sm}"
    padding: "0 0.875rem"
    height: "2.5rem"
  roundel:
    textColor: "{colors.band-ink}"
    rounded: "{rounded.roundel}"
    size: "1.5rem"
  card:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
  card-sign:
    typography: "{typography.title-sign}"
    padding: "0.75rem 0.875rem"
  button-band:
    backgroundColor: "{colors.band}"
    textColor: "{colors.band-ink}"
    rounded: "{rounded.pill}"
    padding: "0 2rem"
    height: "3rem"
  button-band-hover:
    backgroundColor: "{colors.band-raised}"
  button-danger:
    backgroundColor: "{colors.danger}"
    textColor: "{colors.band-ink}"
    rounded: "{rounded.pill}"
    padding: "0 0.75rem"
    height: "2rem"
  notice:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink-2}"
    rounded: "{rounded.sm}"
    padding: "0.75rem 1rem"
---

# Design System: Guardados

## Overview

**Creative North Star: "Señalética del subte"**

Finding a saved post reads like finding your way in the Buenos Aires subte: one clear sign at the top and line colours that tell you where each result came from. A night-navy sign band carries the brand line, the search field and the filters in white bold grotesk; below it, a light grey ground holds a grid of white cards that all carry the same furniture in the same place.

Hierarchy comes from the size and weight of one grotesk, not from boxes, borders or ornament. Colour is reserved for wayfinding: flat line colours mark media type and match origin, a yellow highlighter marks matched words, and thumbnails keep their own colour untouched. Density is calm: generous gutters on desktop, a two-up grid on phones, nothing that slows a lookup.

The system refuses the category default of a grey search bar over a uniform card grid with a blue accent, and it must never read as Instagram's own feed.

**Key Characteristics:**
- One navy sign band across the top; everything below sits on a light grey ground.
- One typeface (Archivo Variable), hierarchy by size and weight only.
- Line roundels (flat circles with a single letter) name media type; origin roundels name how a result matched.
- "Los dos" is a combination-station glyph: two origin roundels joined by a bar, identical in the legend and on every card.
- Every card: thumbnail, author sign strip, three-line excerpt. Same order, same place.

## Colors

A night-and-signage palette: navy and white for the sign, neutral greys for the ground, and saturated flat line colours that only ever carry meaning.

### Primary
- **Night Sign Navy** (`band`): the sign band behind brand, search and filters; card thumbnail backdrop; the "Ver más" button and the confirm pill.
- **Raised Sign Navy** (`band-raised`): chips, band inputs and secondary buttons sitting on the band; hover state of navy buttons.
- **Sign White** (`band-ink`): all text on the band, roundel letters, and the fill of the selected chip.
- **Faded Sign Grey** (`band-muted`): field labels and placeholders on the band; the "Sin miniatura" label.

### Secondary (line colours)
- **Video Red** (`line-video`), **Carrusel Blue** (`line-carousel`), **Imagen Green** (`line-image`), **Texto Purple** (`line-text`): fill of the media-type roundel, in the filter chips and on every card's sign strip.
- **Palabra Celeste** (`origin-keyword`): the keyword-origin roundel. Shares its value with `focus`.
- **Significado Yellow** (`origin-semantic`): the semantic-origin roundel.

### Tertiary
- **Highlighter Yellow** (`mark`): background of matched words in excerpts and of text selection, always with ink-dark text (#14161a).
- **Platform Red** (`danger`): only the "Quitar de la app" confirm button.

### Neutral
- **Platform Grey** (`ground`): page background below the band.
- **Card White** (`surface`): cards, the search field, notices.
- **Ink** (`ink`), **Ink 2** (`ink-2`), **Ink 3** (`ink-3`): primary text; excerpts and notices; counts, legends, hints and placeholders.
- **Rule Grey** (`rule`): the single hairline under each card's sign strip.

Dark mode (`prefers-color-scheme: dark`) keeps the band and line colours, deepens the band, and swaps the ground, surface, ink and rule values; the highlighter becomes Significado Yellow. Values live in `.impeccable/design.json` under `extensions.darkMode`.

### Named Rules
**The Line Colour Rule.** Line and origin colours are flat fills that carry meaning (media type, match origin). They never decorate a surface, border, heading or background.

**The Untinted Thumbnail Rule.** Thumbnails show in their own colour; no overlay, filter or tint.

## Typography

**Display Font:** Archivo Variable (with Helvetica Neue, Arial, sans-serif)
**Body Font:** Archivo Variable (same family)

**Character:** A single bold grotesk doing the work of a transit sign: heavy weights (700-750) with slight negative tracking for names and the query, regular weight for reading text. Numerals are tabular throughout.

### Hierarchy
- **Display** (700, 1.75rem, -0.02em): the typed query inside the search field; 1.25rem on phones.
- **Headline** (750, 1.375rem, -0.015em): empty and error state titles.
- **Title** (750, 1.125rem, -0.01em): the results heading in the meta row.
- **Title Sign** (750, 1rem, -0.01em): the author handle on each card's sign strip; 0.875rem on phones.
- **Body** (400, 1rem, 1.5): base text; state hints capped at 34rem.
- **Body Small** (400, 0.875rem, 1.5): excerpts, clamped to three lines; legends and counts.
- **Label** (650, 0.875rem): chips, band field labels, card action buttons (0.8125rem).
- **Brand** (700, 0.9375rem, +0.01em): the "Guardados" line on the band.

### Named Rules
**The One Grotesk Rule.** Every level of hierarchy is a size or weight step of Archivo. No second family, no italics for emphasis, no uppercase labels.

## Layout

A full-width navy band (1.5rem top/bottom, 3.5rem side padding) holds three stacked rows: brand line, search field, filter row (chips then band fields, wrapping, 0.625rem/1.25rem gaps). Below, the results section (1.75rem top, 3.5rem sides, 4rem bottom) holds a meta row (heading left, origin legend right) then an auto-fill grid of cards, minimum 17.5rem per column with 1.25rem gaps, which lands four columns at 1440px. All content caps at 100rem and centres.

At 640px and below: band and results padding drop to 1rem, the search field shortens to 3.5rem and hides the count, and the grid becomes minimum 10rem columns with 0.75rem gaps (two-up on phones).

Spacing steps reused across components: 0.5rem, 0.625rem, 0.875rem, 1rem, 1.25rem, 1.5rem, with 3.5rem as the desktop gutter.

## Elevation & Depth

Flat by default. Depth comes from the band-versus-ground split and white cards on grey, not shadows. A single soft shadow appears only as a response to state: a card lifts 2px with `0 8px 24px -12px rgb(20 26 46 / 0.35)` on hover or focus-within. The search field's focus is a 3px celeste ring drawn as a box-shadow, not elevation.

### Named Rules
**The Flat Sign Rule.** Surfaces sit flat at rest. The only shadow in the system is the card's hover/focus lift; nothing else casts one.

## Shapes

Three shapes, each with one job. Circles (50%) are roundels: the type glyph, the origin marker and the brand ring. Pills (999px) are things you press: chips, "Ver más", card actions. Gently rounded rectangles hold content: 12px for cards, 8px for the search field, band fields and notices. Borders are nearly absent; the one hairline is the rule under each card's sign strip.

## Components

### Search Field
The product's centre: a white slab on the navy band.
- **Shape:** gently rounded (8px), 4.25rem tall (3.5rem on phones).
- **Text:** the query in Display; placeholder in Ink 3 at 500, 1.25rem.
- **Count:** result count at the right, 0.875rem/500 Ink 3; hidden on phones.
- **Focus:** 3px celeste ring around the whole field; caret in celeste.
- **Loading:** a 3px bar along the bottom edge, celeste to yellow, sweeping while a request is in flight; static at full width under reduced motion.

### Chips (type filter)
- **Style:** Raised Sign Navy pill, 2.5rem tall, a 1.5rem type roundel at the left, Label type in Sign White.
- **State:** selected chip inverts to Sign White fill with Night Sign Navy text. "Todos" uses a hollow ring roundel in the current text colour. Hover lightens the fill 12% toward white; press scales to 0.97.
- **Focus:** 3px celeste outline, 2px offset.

### Band Fields (author, source)
- **Style:** Raised Sign Navy, 8px radius, 2.5rem tall, Sign White text at 600; the label sits beside the field in Faded Sign Grey.
- **Focus:** 3px celeste outline, 2px offset.

### Cards
- **Corner Style:** 12px, content clipped.
- **Background:** Card White on Platform Grey.
- **Structure:** thumbnail 13.125rem tall on a navy backdrop ("Sin miniatura" when missing), sign strip (type roundel, author, origin marker pushed right) above a 1px Rule Grey hairline, excerpt in Body Small Ink 2, three lines max.
- **Shadow Strategy:** see Elevation; hover/focus lift only.
- **Internal Padding:** 0.75rem 0.875rem on the sign strip; excerpt margin 0.75rem 0.875rem 1rem.
- **Actions:** "Quitar" pill top-right over the thumbnail, translucent navy, visible on hover/focus (always on touch). Confirming swaps it for a navy pill holding a Platform Red "Quitar de la app" and a Raised Navy "Cancelar". Removal fades and scales the card to 0.97.

### Buttons
- **Primary (band):** "Ver más" is a Night Sign Navy pill, 3rem tall, 2rem side padding, weight 700; hover goes to Raised Sign Navy, press scales 0.97, disabled at 60% opacity.
- **Danger:** Platform Red pill, 2rem tall, used only to confirm removal.

### Roundel (signature)
The world's glyph. A 1.5rem flat circle in a line colour with a single white letter (V, C, I, T) at 750, 0.75rem. Used identically in the filter chips and on card sign strips (1.25rem on phones).

### Origin Marker (signature)
Small 0.95rem circles with a 2px border in the surface colour: celeste for palabra, yellow for significado. "Los dos" joins the two with a short ink bar, like a combination station. The same glyph appears in the meta-row legend and on every card; the semantic-unavailable notice leads with the yellow roundel.

## Do's and Don'ts

### Do:
- **Do** keep the navy band as the only dark region on a light page; brand, search and filters live in it.
- **Do** use line colours only as roundel fills that mean media type or match origin.
- **Do** build hierarchy from Archivo size and weight steps (400 to 750) with slight negative tracking on heavy text.
- **Do** give every card the same furniture in the same order: thumbnail, sign strip, excerpt.
- **Do** mark matched words with the highlighter yellow and ink-dark text.
- **Do** use the 3px celeste ring for every focus state.

### Don't:
- **Don't** tint, overlay or filter thumbnails.
- **Don't** add decorative boxes, borders or shadows; the card hover lift is the only shadow.
- **Don't** introduce a second typeface or uppercase labels.
- **Don't** use a blue accent on a grey search bar, the category default this world refuses.
- **Don't** imitate Instagram's feed or grid.
