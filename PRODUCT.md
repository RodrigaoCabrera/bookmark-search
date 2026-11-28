# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

One person, the author: a developer who saves Instagram posts about dev tools, UI libraries, AI and security as a personal reference. Main scene: at a desktop, in the middle of programming or designing, remembering "I saved something about this" and wanting to find it fast and get back to work.

## Product Purpose

A local-only search engine over the author's own saved Instagram posts (about 2,700, from 2015 to today). It exists because Instagram's saved feed has no search. Success is finding the remembered post in seconds and opening it on Instagram.

## Positioning

Searches by exact words and by meaning at once over posts Instagram itself cannot search, running entirely on the author's machine (SQLite, local Ollama model). Nothing leaves the computer.

## Operating Context

- Runs at `http://127.0.0.1:4321` (Astro server), opened in a desktop browser alongside the editor.
- `npm run sync` imports new saves from Instagram with a logged-in headless browser; the UI does not trigger it.
- Results open the original post on instagram.com in a new tab.

## Capabilities and Constraints

- Hybrid search (FTS5 keywords + bge-m3 embeddings fused with RRF), results as you type, filters by source, author and type, browse by save order when the query is empty, soft delete from the app only (never from Instagram).
- Each result carries a thumbnail (some old ones are missing), author, excerpt with matched words marked, and whether it matched by keyword, meaning or both.
- Semantic search can be unavailable (Ollama off); keyword search still works and the UI says so.
- UI copy in Spanish (rioplatense). LinkedIn is a planned second source, not built.

## Evidence on Hand

Real data: the author's 2,715 saved posts and thumbnails in `data/` (never committed, never shared). No testimonials, users or metrics beyond the author's own `npm run eval` queries.

## Product Principles

- Finding beats browsing: the search field is the product.
- Thumbnail and text carry equal weight in recognizing a post.
- The tool disappears into the task: no decoration that slows a lookup.
- Not Instagram: it reads Instagram's content but must not imitate its feed or grid.
- Neither cramped nor generic: calm density, not an admin panel and not a template dashboard.
