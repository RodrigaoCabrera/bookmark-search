# bookmark-search: local search for Instagram saved posts

*   **Author:** Rodrigo Cabrera
*   **Status:** Proposed
*   **Date:** 2026-11-15

--------------------------------------------------------------------------------

## Overview

A local, single-user web app that imports your saved Instagram posts into a SQLite database on your own machine and lets you search them by meaning, not just by exact keyword. A script (`npm run sync`) opens the browser with your session, walks the saved posts page, and stores each post with its text, author, thumbnail and URL. The web app shows a search box with filters and a grid of results that link to the original post. LinkedIn is planned as a second source for later. The data model already accounts for a source by name.

## The Problem

Saving a post on Instagram is easy. Finding it months later is not: the saved section is a grid of thumbnails, with no search, sorted by save date. With hundreds or thousands of posts, a saved resource (a library, a tutorial, a dashboard example) gets lost, and finding it means scrolling blindly or remembering who posted it.

Two things make searching hard even with the data at hand:

1. **Search is by idea, not by word.** You want to type "librería para crear un calendario" and find a post that says "React date picker component". The query is often in Spanish and the post in English, and they share few words or none. Keyword search does not solve that.
2. **The useful text is sometimes not in the caption.** Many resource posts have captions like "Guardalo 🔥 #webdev", and the library's name appears only in the image or in the video's audio.

**The proposed solution:**

- A sync that captures the JSON responses that the saved posts page already requests and stores them as is. It makes no calls of its own to the internal API.
- A hybrid search that combines two result lists:
  - **Keywords (SQLite FTS5):** good for exact library and author names.
  - **Local embeddings with Ollama:** find posts that are similar in meaning, even across languages.
- Text in images (OCR) and video transcription are left for phase 2. The MVP uses the alternative text that Instagram generates for images, if the JSON includes it.

## Goals

*   **Find a saved post in less time.** Today the only way is to scroll through Instagram's saved grid. This goal is measured by two things: search quality (the expected post appears in the top 10) and latency (the next two goals).
*   **Search quality measured before building the UI.** The test queries are put together after the first real sync and include:
    *   Spanish queries about English content;
    *   English-only queries;
    *   one-word queries, such as "dashboard".

    Each query carries the posts it is expected to find.
    *   Initial target: the expected post appears in the top 10 results for at least 80% of the queries. It can be adjusted after the first measurement.
*   **Search as you type.**
    *   Results update on every typing pause.
    *   If the query embedding is slow (step 0 decides this), keyword results arrive first and semantic ones are added afterwards.
    *   Initial target, with 2,000 posts and the model loaded:
        *   under 1 s at the 95th percentile end to end, which is what the user waits for;
        *   under 300 ms at the 95th percentile for the part without the embedding (FTS, vectors and fusion).
    *   Embedding latency on the local CPU is measured in step 0, and it decides whether search uses one speed or two.
*   **Complete import with no gaps.**
    *   The first run (or several, with `--limit`) imports the whole saved history.
    *   Later runs bring in only what is new.
    *   If a sync is cut off halfway, the next run ends with the same number of posts as a clean run.
*   **Data that can be reprocessed without going back to Instagram.**
    *   The original response for each post is stored, so a change to the adapter or to the embeddings model is applied to the local data.
*   **Persistent local deletion.**
    *   A post deleted in the app does not come back in later syncs.
    *   It stays saved on Instagram.
*   **No stored credentials.**
    *   The app never asks for or stores your username or password.
    *   Login is done by hand in a browser window, and the session is kept in a local profile.

## Non-Goals

*   **Use by more than one person, remote access or deployment.** The app runs only on `127.0.0.1`.
*   **Video transcription and image OCR.** Left for phase 2.
*   **Tags.** Manual tags are dropped entirely. Automatic ones (with Jev over a fixed list of tags) are left for phase 2.
*   **LinkedIn.** The model accounts for it, but it is not implemented in the MVP. The `article` and `document` types wait until then.
*   **Detecting posts you removed from saved on Instagram.** The sync only adds posts. To remove one from the app, you delete it by hand.
*   **Changing anything on Instagram.** The app never saves, unsaves or touches anything in your account.
*   **Downloading videos or every image in a carousel.** Only the thumbnail or the first image is stored. A full walk of the feed brings back current URLs if phase 2 needs them.
*   **Getting around Instagram's anti-bot detection.** The sync uses your real session and pauses of 2 to 5 seconds between pages. It uses no evasion techniques. Automating Instagram goes against its terms, and the author accepts that risk on his own account.

## Open Questions

*   **Shape of the saved posts JSON:** where do the shortcode, the caption, the author, `taken_at`, the media and `accessibility_caption` come in? Answered in step 0, with a HAR of the real traffic.
*   **Saving an old post again:** does it move it to the top of the feed? If it does, two things happen. The sync skips it as known, so it keeps its old order. And if that post is the watermark, the run stops at it before seeing the new saves that ended up below it. In that case the stop rule changes: stop at the end of the watermark's page, only if every item after it on that page is already known. Tested in step 0, by removing a post from saved and saving it again.
*   **Embeddings model:** is `bge-m3` available in Ollama? What latency does it have on your CPU? Does it work well with short, hashtag-heavy captions? Answered in step 0.
*   **Time to walk already-known pages:** depends on how many posts each page brings. Measured in step 0.

### Step 0 results

Measured on 2026-11-21 with the real account.

| Item | Value | Source |
|---|---|---|
| URL pattern | `https://www.instagram.com/api/v1/feed/saved/posts/`, and the following pages with `?max_id=<cursor>` | headed capture: 128 pages |
| Body format | plain JSON, `application/json; charset=utf-8`, no prefix | capture |
| First page | arrives as its own request (without `max_id`) and the listener captures it. It does **not** come inside the HTML. | capture |
| Items per page | 21 | capture |
| End signal | `more_available` (boolean) + `next_max_id` on the root object | capture |
| Field paths | `items[].media.code` (shortcode), `.caption.text` (may be missing), `.user.username`, `.user.full_name`, `.taken_at` (epoch in seconds), `.media_type` (1 image, 2 video, 8 carousel), `.product_type` (`clips`, `feed`, `carousel_container`, `igtv`, `ad`), `.image_versions2.candidates[]` (`width`, `height`, `url`), `.carousel_media[].accessibility_caption`, `.accessibility_caption` | capture |
| Alternative text | 624 of 632 carousels have it on their images; at the post level, only 30 of 2,687 | capture |
| Captions | 129 empty and 258 under 30 characters (out of 2,687) | capture |
| Posts without `user` | 13 of 2,687, all `product_type: 'ad'` | capture |
| Collections | each item has `saved_collection_ids`. Membership comes in the feed; names do not | capture |
| Number of saved posts | more than 2,687. The capture stopped after 4 scrolls with no new responses, but the last response said `more_available: true` | capture |
| Headless | works with `headless: true` and `channel: 'chromium'`: 4 pages, including the first | headless capture, 3 scrolls |
| Re-save | **pending**: requires the author to remove a post from saved and save it again | — |
| Model | `bge-m3`: 1024 dimensions, vectors already normalized | embeddings spike |
| Latency | cold load 1.9 s; with the model loaded, p50 71 ms and p95 82 ms (20 queries); batch of 32 real captions with alternative text ≈ 10.5 s (2,687 posts in 887 s) | embeddings spike |
| Warm-up | if the request is aborted during the cold load, Ollama **cancels** the load, and the next call takes 1.9 s again. `embed([''])` returns 200 | embeddings spike |
| Quality | specific queries, such as "herramientas OSINT", "componentes de UI para React" or "convertir una web en una API": 10 of 10 relevant results, with cosine from 0.57 to 0.71. Vague queries: "dashboard" gives 2 or 3 relevant results in the top 10, with cosine ≈ 0.49–0.54. "Librería para crear un calendario" mixes code libraries with bookstores (Spanish "librería" means both), with cosine ≈ 0.50–0.56, and a React post with "calendarios" shows up in another query but not in this one | quality spike, 2,687 posts |

**Decisions that come out of this:**

*   **`SEARCH_MODE = 'single'`:** the 82 ms p95 is well below the 200 ms threshold.
*   **`HEADLESS = true` and `BROWSER_CHANNEL = 'chromium'`.**
*   **`MIN_COSINE`:** starts at 0.52 and is tuned with `npm run eval`. It is a hypothesis: in the sample, relevant results scored 0.57 or more and noise stayed around 0.50.
*   **FTS5 stays** (Alternative H is not adopted). Vague queries fail with embeddings alone, and the exact word ("calendario") appears in posts that the semantic part does not rank near the top.
*   **Posts without `user`:** the adapter uses `author.handle = 'desconocido'` instead of throwing `AdaptError`. That way those 13 ads do not count as a failure on every run.
*   **First sync embeddings:** the full sync takes about 15 minutes with 2,700 posts. That is why it makes sense to run `embedPending` at the end of the sync, as the design already says, and not per page.
*   **Web grid cap (measured in step 2, 2026-11-21):** the grid requests exactly 128 pages (2,687 posts) and stops requesting, with `more_available: true`, with no failed requests or JS errors; End and scrolling up/down do not unstick it. A request with the last cursor returned page 129 (21 posts, `more_available: true`). Whether the cap is 128 pages on the client side is to be validated (seen twice, not isolated). **Author's decision: hybrid sync** (see item 22b): passive capture while the grid keeps requesting, and when it gets stuck with `more_available: true`, the run requests each following page from the same page with `fetch` and the headers of the grid's last request. This reopens Alternative A only for the tail of the history; if Instagram changes those headers, that part ends with an error and nothing is lost.
*   **The early stop confirms the end-of-feed rule:** with the old "N scrolls with no response" rule, the history would have been marked complete with posts missing. The cause of the stop is to be validated (an Instagram limit, the grid, or the wait time). In the sync, a timeout ends the run with an error and the next one picks up where it left off.

**Fixtures:** the bodies of the captured responses are in the session's scratchpad, without cookies. When scaffolding, `image.json`, `carousel.json`, `reel.json`, `page.json` and `last-page.json` are trimmed from there. `last-page.json` has not been captured yet, because the capture did not reach the end: it is built by trimming a page and setting `more_available: false`. The HAR, which had cookies, has already been deleted.

### LinkedIn spike results

Measured on 2026-11-23 with the real account: one headed capture (4 pages, clicking "Mostrar más resultados" (Show more results) by hand) and one headless walk to the end.

| Item | Value | Source |
|---|---|---|
| Saved posts page | `https://www.linkedin.com/my-items/saved-posts/` (does not need the username) | capture |
| URL pattern | `/voyager/api/graphql?variables=(start:N,paginationToken:T,query:(flagshipSearchIntent:SEARCH_MY_ITEMS_SAVED_POSTS))&queryId=voyagerSearchDashClusters.<hash>`. The first page has no `paginationToken` | capture |
| Body format | normalized JSON (`application/vnd.linkedin.normalized+json+2.1`): `data.data.searchDashClustersByAll` with `elements[].items[].item['*entityResult']`, which reference objects in `included` by `entityUrn`. Save order is the order of `elements`, not of `included` | capture |
| First page | arrives as its own request when the page loads, not inside the HTML | capture |
| Items per page | up to 10; several pages have 7 to 9 | walk |
| End signal | the page after the last one has `elements: []`, `paginationToken: ""` and `paging.total: 0` | walk: 118 pages |
| Number of saved posts | 1,126, no duplicates, from 2022-10 to 2026-11 | walk |
| Types | 1,124 `urn:li:activity` (posts) and 2 `urn:li:article` (saved links, no author) | walk |
| Field paths | `trackingUrn` (id), `title.text` (author name), `summary.text` (full post text), `entityEmbeddedObject.showPlayButton` (video), `.image.attributes[].detailData.vectorImage` (`rootUrl` + `artifacts[].fileIdentifyingUrlPathSegment`, `width`), `.title.text` and `.primarySubtitle.text` (title and domain of a link preview) | capture |
| Date | no absolute date comes in, only "1 semana" (1 week). The top 41 bits of the activity id are the epoch in ms: it matched the relative label on the 40 posts checked | capture |
| Partial errors | every page has GraphQL `errors` about a metadata field; they are ignored | walk |
| Server error | in one sync, at `start:160`, HTTP 200 arrived with `metadata.blockedQueryError` ("¡Es culpa nuestra!") and no token. It did not happen in the spike walk (pauses of 1.5 to 3 s) | sync |
| Adapter | all 1,126 adapt without failures: 480 videos, 527 images, 119 text-only; 3 with no text or preview | adapter against the walk |

**Decisions that come out of this:**

*   **`paging: 'scroll'` on LinkedIn, same as Instagram:** the saved posts page uses infinite scroll; headless, each mouse-wheel scroll made the page request the next 10 (4 of 4). The page requests `start:0` twice on load; the second one counts as known posts. If the grid stops requesting, the same hybrid fallback as Instagram is used, with `csrf-token` among the copied headers (in memory only).
*   **`TransientFeedError`:** with `blockedQueryError`, the sync requests that same page on its own after 10, 30 and 60 s, and from there keeps requesting the pages itself, as in the hybrid fallback. If all three retries fail, it ends with an error.
*   **Ids:** activities use the number; saved links use `article-<number>`, so they do not collide. The URL is `https://www.linkedin.com/feed/update/<urn>/`.
*   **Author:** LinkedIn does not include the person's username (only an opaque profile id), so `handle` is the display name. For saved links it is the domain.
*   **`article` and `document` types:** not added. Posts with a link preview stay as `image`, and the title and domain go into `altText`, so they can be searched. No post in the walk stood out as a document or carousel.

## Critical User Journeys (CUJs)

### CUJ 1: First sync

*   **Given**: the repo installed, Ollama running with the model downloaded, and no session saved in `data/.session/`.
*   **When**: you run `npm run sync -- instagram --login`, log in by hand in the window that opens, and then run `npm run sync -- instagram --limit 30`.
*   **Then**:
    *   There are 30 posts in the database, each with text, author, URL and a thumbnail in `data/media/`, and with its embedding.
    *   The console prints a summary line with new, skipped, failed and pending embeddings.
    *   No credential was stored, only the browser session.

### CUJ 2: Find a forgotten resource

*   **Given**: several hundred posts imported, among them one in English about a calendar component for React.
*   **When**: you open the app and type "librería para crear un calendario".
*   **Then**:
    *   Results appear as you type. With two speeds (`SEARCH_MODE = 'two-speed'`), keyword results arrive first and semantic ones are added afterwards. With a single speed, they all arrive together.
    *   The calendar post appears in the top 10.
    *   Each card shows the thumbnail, the author, an excerpt of the text and a label that says whether the result came from a keyword or from meaning.
    *   Clicking opens the original post on Instagram.

### CUJ 3: Sync after saving new posts

*   **Given**: the history already imported and 12 new posts saved on Instagram since the last sync.
*   **When**: you run `npm run sync -- instagram`.
*   **Then**:
    *   The 12 new posts come in.
    *   The walk stops when it reaches the watermark of the last complete run.
    *   The new posts end up first in save order.

### CUJ 4: Interrupted sync

*   **Given**: a sync in progress that saved part of the new posts.
*   **When**: the process is cut off (Ctrl+C, the browser closes or the network drops) and then you run it again.
*   **Then**:
    *   The second run imports the posts that were missing.
    *   The total matches that of a run with no interruptions.
    *   There are no duplicates.

### CUJ 5: Delete a post from the app

*   **Given**: an imported post you are no longer interested in.
*   **When**: you delete it from the UI and then run a sync.
*   **Then**:
    *   The post disappears from the results and its thumbnail is deleted from `data/media/`.
    *   The sync does not import it again.
    *   It stays saved on Instagram.

### CUJ 6: Ollama unavailable

*   **Given**: Ollama turned off.
*   **When**: you run a sync and then search.
*   **Then**:
    *   The sync stores the posts without embeddings and reports in the summary how many are pending.
    *   Search works by keyword only and the UI warns that semantic search is unavailable.
    *   When Ollama is back, `npm run embed` fills in the missing embeddings.

## Technical Plan (Architecture)

### Components

Four Node entry points share a single SQLite file (`data/app.db`):

1. **`npm run sync`** (`scripts/sync.ts`). Opens Chromium with Playwright, captures the saved posts, stores them and computes the embeddings. Run by hand.
2. **`npm run embed`** (`scripts/embed.ts`). Fills in the embeddings that are missing or that belong to another model.
3. **`npm run readapt`** (`scripts/readapt.ts`). Reruns the adapter over `raw_json` when `ADAPTER_VERSION` changes, without opening the browser.
4. **Astro server** (`output: 'server'`, `@astrojs/node` in `standalone` mode, listening on `127.0.0.1`). Serves the UI, the search API, deletion and thumbnails.

The three CLIs write to the database. The server only writes when deleting.

Ollama runs separately as a local service (`http://127.0.0.1:11434`). Both processes use it: the sync for the posts' embeddings and the server for each query's embedding.

**Post identity.** `externalId` is the post's shortcode (`DdMr42mADae`, from `/p/<code>/` or `/reel/<code>/`). It is stable, appears in the public URL and is the only piece of data it shares with Instagram's official export, which is left for a later phase (see Future Improvements).

**The official export is not part of the MVP.** What was measured in it (2026-11-15) is useful for the later phase:

- `saved_posts.html`: 1,163 posts from the last year, with URL, caption, author and date.
- `saved_collections.html`: 12 collections with 316 posts. There is no collection ID and two collections have the same name.

Checking that the first backfill left no gaps is done **once**, with a throwaway script in the scratchpad. The script compares the shortcodes in `data/export/saved_posts.html` with those in the database.

```mermaid
flowchart LR
  subgraph Sync["npm run sync (CLI)"]
    PW["Playwright<br/>profile data/.session"] -->|"page.on('response')<br/>saved posts JSON"| CL["instagram/client.ts<br/>extracts items"]
    CL --> AD["instagram/adapter.ts<br/>item → PostDraft"]
    AD --> RUN["sync/browser.ts + sync/run.ts<br/>async phase: adapt + thumbnail<br/>sync phase: order, insert, watermark"]
    RUN -->|"context.request"| MEDIA[("data/media/")]
    RUN --> EMB1["embeddings/ollama.ts"]
  end
  subgraph CLIs["npm run embed / readapt"]
    EMBCLI["scripts/embed.ts"] --> EMB1
    READ["scripts/readapt.ts<br/>raw_json → adapt"] --> REPO1
  end
  subgraph Server["Astro server (127.0.0.1)"]
    MW["middleware.ts<br/>Host check + warm()"] --> UI
    MW --> API
    UI["index.astro + components"] -->|"debounced fetch"| API["api/search.ts"]
    API --> HY["search/hybrid.ts<br/>FTS + vectors + RRF"]
    HY --> VI["search/vector-index.ts<br/>in-memory matrix"]
    HY --> EMB2["embeddings/ollama.ts"]
    DEL["api/posts/[id].ts<br/>DELETE"] --> REPO2
    MED["media/[...path].ts"] --> MEDIA
  end
  RUN --> REPO1["PostRepository"] --> DB[("data/app.db<br/>WAL")]
  HY --> REPO2["PostRepository"] --> DB
  VI --> REPO2
  EMB1 & EMB2 --> OLL["Ollama<br/>fixed model"]
```

Patterns:

- **Adapter:** `instagram/adapter.ts` turns a raw item into a `PostDraft`.
- **Strategy:** the `Source` interface defines `name`, `extractItems(json)` and `adapt(item): PostDraft`, plus the navigation constants. The source says which URL to open and which responses to listen to, and `sync/browser.ts` does the walk. See Alternative J for the cost with LinkedIn.
- **Registry:** an object literal `{ instagram }`.
- **Repository:** `PostRepository` is the only place with SQL.
- **Singleton:** `src/db/client.ts` exports the connection.

### Data model

`src/domain/post.ts` defines the domain types. The exact signatures are in item 11 of the detailed plan.

- **`PostDraft`:** what the adapter returns. It has `source`, `externalId` (the shortcode), `url`, `author { handle, name? }`, `text` (the caption), `altText` (the `accessibility_caption` values joined), `mediaType`, `thumbnailUrl`, `publishedAt` and `raw`. It has nothing that depends on the run.
- **`Post`:** `PostDraft` plus the run and local-state fields: `id` (`source:externalId`), `thumbnailPath`, `savedOrder`, `importedAt`, `deletedAt` and `adapterVersion`.
- **`SourceName`:** `'instagram' | 'linkedin'`, with LinkedIn not implemented.
- **`MediaType`:** `'image' | 'video' | 'carousel' | 'text'`.
- **`Filters`** and **`SearchResultDto`:** the API contracts (see Search).

Tables (SQLite, `journal_mode = WAL`):

**`posts`** (index on `saved_order`; indexes on `author_handle` and `media_type` for the filters):

| Column | Type (Drizzle) | Null | Notes |
|---|---|---|---|
| `id` | `text` PK | no | `source:external_id`. It is the only key. |
| `source` | `text` | no | `SourceName`. |
| `external_id` | `text` | no | The shortcode. |
| `url` | `text` | no | |
| `author_handle` | `text` | no | |
| `author_name` | `text` | yes | |
| `text` | `text` | no | The caption; `''` if it comes in empty. |
| `alt_text` | `text` | no | `''` if missing. |
| `media_type` | `text` | no | `MediaType`. |
| `thumbnail_url` | `text` | yes | The last URL seen; used for retries. |
| `thumbnail_path` | `text` | yes | Relative to `MEDIA_DIR`. |
| `published_at` | `integer({ mode: 'timestamp_ms' })` | yes | |
| `saved_order` | `integer` | no | See Sync. |
| `imported_at` | `integer({ mode: 'timestamp_ms' })` | no | |
| `deleted_at` | `integer({ mode: 'timestamp_ms' })` | yes | Soft delete. |
| `raw_json` | `text` | no | The item as it arrived. |
| `adapter_version` | `integer` | no | `readapt` processes only posts with a version lower than `ADAPTER_VERSION`. |
| `embedding` | `blob({ mode: 'buffer' })` | yes | Normalized `Float32`. |
| `embedding_model` | `text` | yes | |

**`posts_fts`:** `post_id UNINDEXED`, `text`, `alt_text`, `author` (`author_handle + ' ' + author_name`). It is a regular FTS5 table, without external content, with `tokenize='unicode61 remove_diacritics 2'`. Only `PostRepository` writes to it, in the same transaction as `posts`. Deleted posts are removed from this table.

**`sync_state`:** one row per source.

| Column | Type (Drizzle) | Null |
|---|---|---|
| `source` | `text` PK | no |
| `watermark_external_id` | `text` | yes |
| `backfill_complete` | `integer({ mode: 'boolean' })` | no (default `false`) |
| `last_run_at` | `integer({ mode: 'timestamp_ms' })` | yes |
| `last_status` | `text` (`'ok' \| 'limit' \| 'error'`) | yes |
| `last_error` | `text` | yes |

There are no foreign keys: there are no related tables in the MVP. The schema of the regular tables lives in Drizzle (`src/db/schema.ts`). `posts_fts` goes in a custom SQL migration (`drizzle-kit generate --custom --name=fts`), because Drizzle does not declare virtual tables. Migrations are applied with `migrate()` when the connection opens. `drizzle-kit push` is not used.

### Sync: a walk from the top with a watermark

**Terms.**

- **Watermark:** the `externalId` of the first post seen in the last run that ended at the previous watermark or at the end of the feed. It marks how far the feed has already been walked with no gaps.
- **Backfill:** importing the history, from the oldest posts in the feed up to the first already-known post.

**Steps of each run of `npm run sync -- instagram [--limit N] [--login] [--full]`:**

1. **Open the browser.** `scripts/sync.ts` opens Chromium with `chromium.launchPersistentContext(SESSION_DIR, { headless, channel: BROWSER_CHANNEL })` and closes it in a `finally`.
   - With `--login`, the window is visible: the CLI waits for you to log in and exits without importing anything.
   - Without `--login`, `headless` takes the value of `HEADLESS`, which step 0 sets.
2. **Register the listener and open the saved posts page.** The `page.on('response')` listener is registered **before** `page.goto`, so the first response is not lost. The exact URL comes from step 0. If the page redirects to login or to a verification (`challenge`), the CLI exits with code 2 and the message "session expired, run `--login`".
3. **Capture.** The listener filters responses by the URL pattern that step 0 confirms. Each response is read with `response.text()` and cleaned according to the format step 0 measures (for example, a `for (;;);` prefix). Then it is parsed, and `source.extractItems(json)` returns `{ items, hasMore }`. If the item list or the end signal is missing, `extractItems` **throws `FeedError`**. It never returns `hasMore: false` by default.
4. **Process each page in two phases: write first, download afterwards.** Items are processed in order, from newest to oldest.
   - **Sync phase, in a single `better-sqlite3` transaction per page.** `processItems` does the following for each item:
     - Gets the id with `source.externalIdOf(item)`. If it cannot, it counts an adapter failure and moves on to the next one.
     - If that id is the watermark, `backfill_complete` is true and `--full` was not passed, the run **ends successfully**.
     - If the post is already known (it exists, deleted ones included), it is skipped.
     - If it is not known, `adapt(item)` returns the draft. If a required field is missing, it throws `AdaptError`; that item counts as a failure and the run continues. If the draft is fine, `saved_order` is computed (see below) and the post is inserted into `posts` and `posts_fts` with `thumbnail_path = NULL`.
     - If the new posts reach `--limit`, the run **ends cut off by the limit**.
     - When done, it returns the pending thumbnails: those of the newly inserted posts and those of known, **non-deleted** posts that still do not have one.
   - **Async phase, outside the transaction.** Downloads the pending thumbnails with `context.request`, which shares the session cookies, using the URL that this response carries. Each one is stored in `data/media/instagram_<externalId>.<ext>` and saved with `setThumbnail`. If a download fails, that post is left without a thumbnail.
   - **Why this order.**
     - The transaction contains nothing asynchronous: better-sqlite3 rejects a transaction function that returns a promise.
     - Thumbnails are downloaded only for posts that were actually inserted.
     - If the run is cut off between the two phases, the post is left without a thumbnail. The next run downloads it, because the watermark did not advance and that post shows up as a known post without a thumbnail.
5. **Move to the next page or detect the end of the feed.**
   - If the response has `hasMore === false`, it is the **end of the feed**.
   - If not, there is a random pause of 2 to 5 seconds, a scroll to the bottom and a wait of up to `RESPONSE_WAIT_MS` for the next response.
   - If no response arrives in that time, or if `extractItems` throws `FeedError`, the run **ends with an error**. It can be a network outage, a rate limit, an expired session or a change in the JSON. An error never marks the end of the feed.
   - Exception: if step 0 finds no explicit end signal, `END_OF_FEED_RETRIES` scrolls with no response are used as the end of the feed, and that risk is accepted in Risks & Mitigations.
6. **Close the run.**
   - If the end of the feed was reached, `backfill_complete` becomes true.
   - The watermark advances to the first `externalId` seen in the run only if the run ended at the watermark or at the end of the feed. If it was cut off by the limit or by an error, it does not advance.
   - `sync_state` is updated with the date, the status and the error.
7. **Embeddings and summary.** `embedPending()` is called (see Embeddings) and one line is printed: new, skipped, adapter failures, failed thumbnails and pending embeddings.

**`--full` (recovery).**

- **What it does:** ignores the watermark for one run. It walks the whole feed, skips known posts, imports the missing ones and retries the thumbnails of known, non-deleted posts. If it reaches the end of the feed, it closes the same way as a backfill.
- **What it recovers:**
  - a post that ended up below the watermark;
  - a post that had failed in the adapter, after fixing the adapter;
  - missing old thumbnails.
- **If it ends with an error:** the state stays as it was.

**Completeness guarantee.**

- **When the walk stops:** only in three cases: when it reaches the limit, when it reaches the end of the feed (with the explicit signal) or when it reaches the watermark with the history complete.
- **What happens to each post:** every post the walk goes through is imported, was already known, or is counted as an **adapter failure** in the summary.
- **When the watermark advances:** only when the run saw everything between the top of the feed and the previous watermark.
- **Exception:** adapter failures do not hold back the watermark, because a permanent failure would block it forever. They are reported and recovered with `--full` after fixing the adapter.

Before the history is complete there is no watermark. That is why each run goes through the known posts, skips them and keeps going toward the older ones. A backfill done with repeated `--limit` walks everything known again on every run. For the complete history, a single run without `--limit` is better.

**`saved_order`.** It is an integer, sorted from highest to lowest, and it comes only from the position in the walk. The saved feed is already sorted by save date, so the app's order copies the feed's.

The run carries `prevSavedOrder`, which starts at `null`:

- **Known item:** `prevSavedOrder` becomes the value returned by `repo.savedOrderOf`.
- **New item:** gets `prevSavedOrder === null ? runStartMs : prevSavedOrder − 1`, and `prevSavedOrder` becomes that value. `runStartMs` is the run's start time in milliseconds.
- **Item that fails in the adapter:** does not change `prevSavedOrder`.

**Why it works in every case:**

- **New saves:** end up on top, because `runStartMs` is later than any previous run.
- **A cut-off head:** the missing new posts end up below the last one imported and above the old ones.
- **A backfill, with or without `--limit`:** the oldest posts end up below the last known one.

**Known limitation:**

- **Repeated value:** a post imported between two known posts with consecutive values (for example, an adapter failure recovered with `--full`) gets the same value as the known post below it. The tie is broken by `imported_at` descending and the two stay together.
- **Re-save:** if step 0 shows that saving a post again moves it to the top, that post keeps its old order.
- **No visible date:** the app does not show the date each post was saved.

### Embeddings

- **A single, fixed model.** The name is in the `EMBED_MODEL` constant in `src/config.ts`; the candidate is `bge-m3`, to be confirmed in step 0. The `/api/embed` endpoint is used, which accepts an array of texts and truncates long inputs.
- **Which text gets embedded.** `embeddingText(post)` builds a single text with the handle, the author's name, the caption and the alternative text.
- **Normalized vectors.** `/api/embed` already returns them normalized. They are normalized again anyway (L2 norm = 1) when stored, so comparing two vectors is a dot product. They are stored as a `Float32` BLOB, together with `embedding_model`.
- **`embedPending()`.** It is idempotent:
  - Takes the non-deleted posts with `embedding IS NULL OR embedding_model != CURRENT_MODEL`.
  - Sends them in batches of 32.
  - If Ollama does not respond, it stops and keeps the pending count.
  - It is called at the end of the sync and by `npm run embed`.
- **The sync never fails because of an embedding.** The post is stored anyway.

### Search

**Endpoint.** `GET /api/search` takes:

- `q`: the search text;
- `mode`: `fast` or `full`. It only exists if step 0 chooses two speeds. With a single speed, every search is `full` and the parameter is not implemented;
- the `source`, `author` (handle) and `type` filters;
- `offset`: only used with an empty `q`, to paginate browsing.

It does not take `limit`. With `q` it returns up to 30 results (`RESULT_LIMIT`); with an empty `q`, pages of 60 (`BROWSE_PAGE`).

**Contracts** (in `src/domain/post.ts`):

```ts
type Filters = { source?: SourceName; author?: string; type?: MediaType };
type SearchResultDto = {
  id: string; url: string; authorHandle: string; authorName: string | null;
  mediaType: MediaType; thumbnailPath: string | null;
  excerpt: string;               // raw text; with \u0002/\u0003 if there was a keyword match
  origin?: 'keyword' | 'semantic' | 'both'; // absent when browsing (empty q)
};
type SearchResponse =
  | { ok: true; data: { results: SearchResultDto[]; semanticAvailable?: boolean; hasMore?: boolean } }
  | { ok: false; error: string };
```

`hasMore` only comes in when browsing (with an empty `q`). It says whether there is another page of 60.

**With an empty `q`.** The non-deleted posts that match the filters are listed, by `saved_order` descending and then `imported_at` descending, 60 per page. This is the browsing mode.

**Keyword part (`fast` and `full`).** `search/query.ts` cleans the query:

1. Splits on spaces.
2. Removes about 30 Spanish and English stopwords.
3. Wraps each word in quotes, doubling any inner quotes.
4. Adds `*` to the last word so it works as you type.
5. Joins everything with `OR`.

If nothing is left after cleaning, this part does not run. Then it runs a MATCH on `posts_fts` with the filters, ordered by `rank` (`bm25`, lower is better), and takes the top 50. The excerpt comes from `snippet(posts_fts, -1, char(2), char(3), '…', 12)`. The `\u0002` and `\u0003` markers are not HTML. FTS5 **does not escape** the text: it returns the caption as is, with the markers inserted.

**Semantic part (`full` only).**

1. The query embedding is computed, with an `OLLAMA_TIMEOUT_MS` (2 s) timeout. There is no query cache: one person rarely repeats the same search. It is added only if `npm run eval` shows it is needed.
2. The dot product is computed against the in-memory matrix, restricted by the filters.
3. Results with a cosine below `MIN_COSINE` are dropped; it is a config constant tuned with the test queries.
4. The top 50 are taken.

If Ollama does not respond within the timeout, this part is skipped and `semanticAvailable` comes back as `false`. The same happens with the first search after Ollama unloaded the model, because loading it takes more than 2 s. That case is accepted: the next search already has it loaded. In `fast` mode, `semanticAvailable` is not sent, and the UI only reacts to the value a `full` response carries.

**Combining the two lists.** Reciprocal Rank Fusion is used: each post adds `1/(60 + position)` for each list it appears in, and the top 30 are returned. If a post came only from the semantic part, the excerpt is the first 150 characters of the text.

**In-memory matrix** (`search/vector-index.ts`).

- **What it holds:** a `Float32Array` with all the current-model vectors of the non-deleted posts, plus a parallel array of metadata (id, source, author and type) for filtering.
- **When it reloads:** when `PRAGMA data_version` changes, that is, when the sync process writes something. It is also invalidated by hand after a deletion made from the server itself: `data_version` does not change with writes from the same connection.
- **Copying the BLOBs:** each BLOB is copied before reading it as a `Float32Array`, because of memory alignment.
- **Filters in two places.** Author's decision: the in-memory matrix stays instead of reading the vectors per query. Filters live in SQL (for FTS and browsing) and in JS (for the matrix). So that they do not drift apart over time:
  - Both versions come from `src/search/filters.ts`, which defines once which `Post` field corresponds to each filter. The SQL `WHERE` and the JS predicate are generated from there.
  - A parity test runs the same filters over a fixture of posts through both paths and requires the same set of IDs.
- **Known limitation:** it compares against every vector, which is enough up to about 50,000 posts (about 200 MB of matrix, estimated). Beyond that, the replacement is `sqlite-vec`.

**Client (UI).**

The number of requests per search is decided by the step 0 measurement and stored in `SEARCH_MODE`.

- **One speed (`SEARCH_MODE = 'single'`):** if a query embedding with the model loaded takes **200 ms or less** at the 95th percentile. The input fires a single `full` search after 250 ms without typing, or on Enter.
- **Two speeds (`SEARCH_MODE = 'two-speed'`):** if it takes longer. The input fires `mode=fast` after 150 ms without typing and `mode=full` after 600 ms or on Enter. The `full` results replace the `fast` ones.
- **In both cases:** each new request cancels the previous one with `AbortController`, and the server passes that same signal to the Ollama call.

**Loaded model.**

- **`keep_alive`:** every call to `/api/embed`, from the server and from the sync, sends `keep_alive: KEEP_ALIVE` (`'1h'`). Ollama applies that value per request; if only the warm-up sent it, the next search would set it back to 5 minutes.
- **Warm-up:** the server does it on the first request it receives, from `src/middleware.ts`, only once and without waiting for the result. `@astrojs/node` in standalone mode has no startup event.
- **RAM:** while loaded, the model takes about 1.2 GB with `bge-m3`. With `'1h'`, the sync also leaves it loaded for an hour.

### Deletion

`DELETE /api/posts/:id` validates the id with `^instagram:[A-Za-z0-9_-]{5,40}$` and calls `PostRepository.softDelete(id)`, which returns `{ found, thumbnailPath }`. It responds 204 if it deleted it, 404 if the post does not exist or was already deleted, and 400 if the id is invalid. In a single transaction:

- sets `deleted_at` in `posts`;
- deletes the row from `posts_fts`.

Outside the transaction:

- deletes the thumbnail file;
- invalidates the in-memory matrix.

The sync treats the post as known and does not import it again.

### Thumbnails

`GET /media/[...path]` uses `resolveMediaPath(MEDIA_DIR, requested)` from `src/media.ts`:

1. decodes the path;
2. resolves it with `path.resolve(MEDIA_DIR, requested)`;
3. computes `rel = path.relative(MEDIA_DIR, resolved)`;
4. rejects it (404) if `rel` starts with `..` or is absolute.

`startsWith` is not used, because it would let `data/media2` through. If the path is valid, it returns the file with its content-type (`jpg`, `webp` or `png`) and `Cache-Control: public, max-age=31536000, immutable`. The file name does not change, so the browser caches it for a year.

### Local server security

Listening on `127.0.0.1` is not enough: a malicious page can make its own domain resolve to `127.0.0.1` (DNS rebinding) and read `/api/search` or call `DELETE`. `src/middleware.ts` responds 403 to any request whose `Host` header is not `127.0.0.1:<port>` or `localhost:<port>`. It has its own test. Astro's built-in origin check does not cover this case, because with DNS rebinding the attacker's origin matches the host (to be validated in the Astro docs).

### Step 0: exploration (before the scaffold)

Three tests capped at half a day in total. None of them writes production code.

1. **Instagram traffic.**
   - **How:** a throwaway script in the scratchpad with `launchPersistentContext` + `recordHar`. It logs in, opens the saved posts and scrolls to the end of the feed, to also capture the end signal on the last page.
   - **What gets noted:**
     - the response's URL pattern;
     - the content-type and the body format (plain JSON, a `for (;;);` prefix, or several JSON objects per line);
     - where the item list, the shortcode, the caption, the author, `taken_at`, the thumbnail and `accessibility_caption` come in;
     - **the explicit end-of-feed signal** (for example `more_available: false`) and what it looks like on the last page. The sync's end rule depends on this;
     - **whether the first page arrives as a capturable response** with the listener registered before `goto`, or whether it comes inside the initial HTML. In that case its extraction has to be designed before step 2;
     - whether it works headless, with `headless: true` and with `channel: 'chromium'`. `HEADLESS` and `BROWSER_CHANNEL` come from this;
     - **whether saving a post again moves it to the top of the feed.** Tested by removing an old post from saved and saving it again.
   - **How the HAR is recorded:** the script waits for an Enter on stdin and closes the context from code, because Playwright only writes the HAR on close. After extracting the fixtures, **it is deleted**, because it contains the session cookies.
   - **What remains:** 3 trimmed fixtures (image, carousel, reel) in `tests/fixtures/instagram/`, with no cookies or headers.
2. **Model.**
   - `ollama pull bge-m3`.
   - Measure the latency of one query with the model cold and already loaded: 20 short queries and the 95th percentile with the model loaded. If it is **200 ms or less**, `SEARCH_MODE = 'single'`; otherwise, `'two-speed'`.
   - Confirm the vector dimension.
   - Try the two example queries against about 50 real captions from the HAR.
3. **Database.** Verify that `better-sqlite3` installs with your Node version on Windows and that the custom FTS5 migration runs with `migrate()`.

If the model does not give useful results, `granite-embedding:278m` or `snowflake-arctic-embed2` are tried before moving on.

## Alternatives Considered

### Alternative A: own calls to the internal saved posts endpoint

*   **Pros**:
    *   Full control over pagination: it can resume from a cursor.
    *   No scrolling or browser waits.
*   **Cons**:
    *   The sync sends requests that the Instagram client would not make on its own.
    *   Internal headers (`x-ig-app-id`, CSRF) that may change have to be copied.
*   **Reason for rejection**: Rejected by the author. Replaced by passive capture of the responses the page already requests. That way the traffic is the same as in normal use.

### Alternative B: DOM scraping with Scrapling

*   **Pros**:
    *   Maintained library, with persistent sessions and a browser mode.
*   **Cons**:
    *   It is Python (≥3.10), which adds a second runtime to a TypeScript project.
    *   Under the hood it uses Playwright's Chromium.
    *   Its selling point is evading anti-bot detection, and that solves nothing here because the session is real.
    *   The saved grid's DOM probably does not show the caption, so each post would have to be opened (to be validated).
*   **Reason for rejection**: Rejected by the author. It adds a runtime without solving any of the project's constraints, and the situation regarding Instagram's terms is the same.

### Alternative C: reverse-api-engineer to discover the endpoints

*   **Pros**:
    *   Records the HAR and generates a typed client automatically.
*   **Cons**:
    *   It is Python (≥3.11).
    *   An LLM (Claude by default) reads the HAR. A HAR from a logged-in session includes the request headers, session cookies included. The README does not say whether it strips them (to be validated).
    *   The client it generates makes its own calls, which is Alternative A.
*   **Reason for rejection**: Rejected by the author. The useful part, recording the HAR, is already in step 0 with Playwright's `recordHar`.

### Alternative D: stored cursor to resume the history

*   **Pros**:
    *   Backfill runs do not walk known pages again.
*   **Cons**:
    *   It cannot be used with passive capture. The cursor is handled by the page's JS, which always starts from the top. Using it would require rewriting requests (`page.route`) or going back to Alternative A.
    *   It is unknown whether an Instagram cursor still works days later.
*   **Reason for rejection**: Rejected in the brainstorm review as incompatible with passive capture. Replaced by a single walk from the top. The cost is walking known pages again while the history is not complete.

### Alternative E: stop after K known posts in a row

*   **Pros**:
    *   Does not need to store run state.
*   **Cons**:
    *   If a run that was cut off imported more than K new posts, the next one finds K known posts in a row and stops. The posts left between those and the old ones are never imported.
*   **Reason for rejection**: Rejected in the brainstorm review. The watermark covers that case.

### Alternative F: freellmapi for the embeddings

*   **Pros**:
    *   Free, with many providers.
    *   Does not use the local CPU.
    *   Has `/v1/embeddings` and `/v1/audio/transcriptions`.
*   **Cons**:
    *   It spreads requests across providers based on available quota. If the embeddings model changes between requests, the vectors stop being comparable and search returns meaningless results, with no error to warn about it. Whether the model can be pinned is to be validated.
    *   The texts leave the machine.
    *   It has no SLA and the repo itself describes it as "Personal experimentation only".
*   **Reason for rejection**: Rejected by the author for the embeddings. It may be useful in phase 2 for transcription, where switching models breaks nothing.

### Alternative G: FTS5 only, no embeddings

*   **Pros**:
    *   No Ollama, no vectors and no model to keep loaded.
*   **Cons**:
    *   FTS5 compares words.
    *   The `unicode61` tokenizer does not stem words, does not know synonyms and does not translate.
    *   "librería para crear un calendario" does not find a post that says "React date picker".
*   **Reason for rejection**: Rejected by the author. It does not cover the main case, which is queries by idea and across languages.

### Alternative H: embeddings only, no FTS5

*   **Pros**:
    *   Removes the `posts_fts` table, query cleaning, stopwords and RRF fusion.
*   **Cons**:
    *   Worse for exact library names and author handles.
    *   Search as you type depends on embedding latency on the CPU.
    *   If Ollama is not running, there is no search.
*   **Reason for rejection**: Rejected by the author for now. To be revisited with the test queries: if none of them depends on FTS, it can be removed.

### Alternative I: triggers to keep `posts_fts` in sync

*   **Pros**:
    *   The index is updated even if someone writes to `posts` outside the repository.
*   **Cons**:
    *   The external-content variant needs a stable integer rowid and delete triggers with the exact old values.
    *   `INSERT OR REPLACE` does not fire the delete trigger if `recursive_triggers` is not on.
    *   It is a second mechanism to guard a case that does not exist: `PostRepository` is already the only writer.
*   **Reason for rejection**: Rejected by the author: the repository is already the only writer, so triggers protect nothing. The repository writes both tables in the same transaction.

### Alternative J: `fetchSaved` as an async generator inside the source

*   **Pros**:
    *   Each source encapsulates its way of paginating, and LinkedIn would not touch `run.ts`.
*   **Cons**:
    *   Each source reimplements scrolling and end-of-feed detection.
    *   Testing needs a browser or a `page` mock, instead of JSON fixtures.
*   **Reason for rejection**: Rejected by the author (2026-11-15). If LinkedIn paginates differently, the logic moves to the source at that point.

### Alternative K: store every image of each carousel (`media` table)

*   **Pros**:
    *   Leaves the images ready for OCR in phase 2.
*   **Cons**:
    *   Takes more disk (100 to 300 KB per image, to be validated).
    *   Adds a table and downloads that the MVP does not use.
*   **Reason for rejection**: Rejected by the author. The MVP only needs to find the post and its URL. For OCR, a full walk of the feed brings back current CDN URLs, and `raw_json` keeps the structure.

### Alternative L: manual tags

*   **Pros**:
    *   Full control over the tags.
*   **Cons**:
    *   Each post has to be classified by hand, which is the work the project aims to avoid.
*   **Reason for rejection**: with more than a thousand saved posts, classifying them by hand is not viable. Automatic tags are left for phase 2. The plan is to do them with Jev, a classification model from TypeSafe AI that answers yes/no questions with a probability, over a fixed list of tags.

### Alternative M: the export does the initial import and Playwright fills in the rest

*   **Pros**:
    *   The history (1,163 posts from the last year, measured) comes in within minutes with caption, author, date and collections, without scrolling.
    *   Search can be measured before writing the sync.
*   **Cons**:
    *   Two adapters for the same network, with different fields.
    *   Filling in the thumbnails and `accessibility_caption` of old posts still requires walking the whole feed once.
    *   If the structure of the export's HTML changes, the parser for the main import breaks.
*   **Reason for rejection**: two importers for the same network double the maintenance, and the feed still has to be walked for the thumbnails. A single import path is chosen, the Playwright one. The export moves to a later phase, only for collections (see Future Improvements). Using it for ordering was also ruled out: it depends on the date being the save date and on the time zone, and the feed's order is already enough.

### Alternative N: the export only, no Playwright

*   **Pros**:
    *   Zero automation against Instagram.
    *   The terms-of-service risk, the stored session and the watermark go away.
*   **Cons**:
    *   No thumbnails.
    *   No `accessibility_caption`, so posts with an empty or hashtag-only caption cannot be found.
    *   New saves arrive only when an export is requested by hand.
*   **Reason for rejection**: without thumbnails the cards are text only. Without `accessibility_caption`, posts with an empty or hashtag-only caption cannot be found, and that is the CUJ 2 case. Also, new saves only arrive when an export is requested by hand.

--------------------------------------------------------------------------------

## Risks & Mitigations

| Risk | Detection signal | Response |
|---|---|---|
| Instagram changes the URL pattern or the shape of the JSON | `extractItems` finds no items or `hasMore` is missing, and the run ends with an error. The `AdaptError` rate in the summary may also rise sharply. | Capture a HAR again, adjust `client.ts` and `adapter.ts`, bump `ADAPTER_VERSION`, and run `npm run readapt` and then `--full`. |
| Expired session or verification (challenge), at the start or mid-run | Redirect to login or challenge (code 2), or a timeout waiting for responses (code 1). | `npm run sync -- instagram --login`. An error does not touch the watermark or `backfill_complete`. |
| Account block or restriction | Recurring challenge or error responses. | The author accepts this risk (see Non-Goals). The only brake is the 2 to 5 s pause between pages. There is no evasion. |
| False end of feed | If the explicit signal is used, it cannot happen. If step 0 found no signal and retries are used, there is no way to detect it. | `--full`. With retries as the rule, the risk is explicitly accepted. |
| Removing the watermark post from saved | The run reaches the end of the feed without finding the watermark. | Accepted: it costs one full walk once, and then the watermark renews itself. |
| Missing thumbnails on old posts | `thumbnail_path` is `NULL`; the UI shows a placeholder. | `--full` retries with current CDN URLs. |
| Ollama down or missing the model | `semanticAvailable: false`, and pending embeddings in the sync summary. | See CUJ 6: search keeps working by keyword, and `npm run embed` is run afterwards. |
| Disk growth | — | Accepted. `raw_json` (a few KB per post) and the thumbnails (tens of KB) add up to a few hundred MB with a few thousand posts. |
| More than about 50,000 posts | The `searchMs` latency in `npm run eval`. | Move to `sqlite-vec` (see Future Improvements). |

--------------------------------------------------------------------------------

## Non-Functional Requirements

*   **Security and privacy.**
    *   The server listens only on `127.0.0.1`.
    *   `media/[...path].ts` rejects any path outside `data/media` (path traversal). The tests cover `../app.db`, `..%2F`, an absolute path and `data/media2`.
    *   `src/middleware.ts` rejects requests with a foreign `Host` (DNS rebinding).
    *   The snippet excerpt is rendered without `innerHTML` (XSS through third-party captions).
    *   `data/.session/` holds live session cookies:
        *   it is in `.gitignore`;
        *   it is never logged;
        *   it must not be in a folder that syncs to the cloud.
    *   The step 0 fixtures are stored with no headers or cookies, only the trimmed JSON body.
    *   The app never asks for or stores credentials.
    *   No data is sent to external services: Ollama is local.
*   **Performance.**
    *   Latency targets: those in the Goals section.
    *   The query embedding is measured in step 0.
    *   While the model is loaded, Ollama takes about 1.2 GB of RAM.
    *   The vector matrix takes about 8 MB with 2,000 posts of 1024 dimensions.
*   **Migrations and rollback.**
    *   Migrations only go forward.
    *   The backup is copying `data/app.db` (with the server and the sync stopped) and `data/media/`.
    *   If the embeddings model changes, changing the constant and running `npm run embed` is enough. Old vectors are ignored until they are replaced.

--------------------------------------------------------------------------------

## Additional Resources

*   Instagram's official export from 2026-11-15 (`saved_posts.html` and `saved_collections.html`): source of the export measurements. It contains personal data and does not go into the repo.
*   [SQLite FTS5 documentation](https://sqlite.org/fts5.html): MATCH syntax, `bm25`, `snippet` and tokenizers.
*   [Ollama, embeddings API](https://github.com/ollama/ollama/blob/main/docs/api.md): `/api/embed` and `keep_alive`.
*   [Playwright, `launchPersistentContext` and `recordHar`](https://playwright.dev/docs/api/class-browsertype#browser-type-launch-persistent-context).
*   [OpenRouter, Jev classification cookbook](https://openrouter.ai/docs/cookbook/evaluate-and-optimize/jev-classification.md): for phase 2.

## Future Improvements

*   **Phase 2, text in images:**
    *   OCR or a vision model over every image in the carousel.
    *   A full walk is needed to have current URLs.
*   **Phase 2, reel transcription:**
    *   Local Whisper, or freellmapi with `/v1/audio/transcriptions`.
    *   The audio is downloaded temporarily and deleted afterwards.
*   **Phase 2, automatic tags:**
    *   Jev, with a fixed list of tags written as yes/no questions.
    *   Tags show up as filters.
*   **LinkedIn as a second source:**
    *   Adds the `article` and `document` types.
    *   If it paginates with a button instead of scrolling, pagination moves to the source.
*   **`sqlite-vec`:** if it goes beyond about 50,000 posts.
*   **Collections from the official export:**
    *   A parser for `saved_collections.html` (with `node-html-parser`) and `npm run import-export`.
    *   The `collections` and `post_collections` tables, keyed on `(source, external_id)`.
    *   A filter by collection.
    *   To keep in mind: there is no collection ID, there are repeated names, and the HTML labels are in English.
    *   The same export works as a gap-check list with `--gaps`.
*   **Generated answers (turning it into RAG):**
    *   Today the app is the retrieval part of a RAG: it returns posts, not a written answer.
    *   Add a local generative model in Ollama that receives the top 10 results from `search()` (author, caption and alternative text) and answers questions like "¿qué librerías de calendario para React guardé?" with a summary that cites each post by its link.
    *   Everything existing is reused: `hybrid.ts` as the retriever and `embed()` unchanged. What is new is a separate endpoint (for example `/api/ask`), so search keeps responding in ~90 ms.
    *   To measure before deciding: the latency and RAM of a generative model on this machine, which add to the ~1.2 GB of `bge-m3`. Retrieval quality is already measured with `npm run eval`.
*   **Passive thumbnail capture:** take the images the grid already loads with `page.on('response')`, and keep `context.request` only for the ones that were not loaded.

--------------------------------------------------------------------------------

## Detailed Implementation Plan

The work order is the brief's: step 0 (exploration), 1 (scaffold, schema and repository), 2 (sync), 3 (search) and 4 (UI). Each file says in which step it is created.

Dependency versions are pinned exactly in `package.json` when scaffolding, with the latest stable at that time. Node measured on the author's machine: v24.15.0.

### Target Files to Create/Modify

**Tool-generated files, committed but not written by hand:**

- `package-lock.json`, generated by `npm install`;
- `src/db/migrations/meta/_journal.json` and `src/db/migrations/meta/*_snapshot.json`, generated by `drizzle-kit generate`;
- `.astro/`, generated by Astro and not committed.

**This same document** is edited at the end of step 0, in "Step 0 results", and at the end of step 1, with the installed versions.

### Step 0: exploration (no production code)

#### 1. `<scratchpad>/spike-capture.ts` (outside the repo, throwaway)

*   **Type / Scope**: exploration script.
*   **Proposed changes**:
    *   `launchPersistentContext('data/.session', { headless: false, recordHar: { path, content: 'embed' } })`.
    *   Manual login, open the saved posts and scroll to the end of the feed.
    *   The result is noted in the "Step 0 results" section of this document, with everything the Technical Plan (Step 0) asks for.
    *   The HAR does not go into the repo, because it has cookies.

#### 2. `tests/fixtures/instagram/{image,carousel,reel}.json` (create)

*   **Type / Scope**: test fixtures.
*   **Proposed changes**: one real item of each type, taken from the bodies of the HAR responses, plus a full response from a middle page (`page.json`) and another from the last page (`last-page.json`) to test `extractItems`. No headers or cookies. Texts can be trimmed.

#### 3. `<scratchpad>/spike-embed.ts` (outside the repo, throwaway)

*   **Type / Scope**: exploration script.
*   **Proposed changes**:
    *   **Latency:** after `ollama pull bge-m3`, measure the cold load time and the 95th percentile of 20 short queries with the model loaded.
    *   **Warm-up:** confirm that, after `embed(['warm'])` with a long timeout, the first search responds in less than `OLLAMA_TIMEOUT_MS`.
    *   Confirm the vector dimension.
    *   **Quality:** rank 50 captions from the HAR by similarity against "librería para crear un calendario" and "dashboard". The success threshold is that each query's expected post lands in the top 10.
    *   The result is noted in this document and sets `EMBED_MODEL`, `SEARCH_MODE` (200 ms or less gives `'single'`) and an initial `MIN_COSINE`.

### Step 1: scaffold, schema and repository

#### 4. `package.json` (create)

*   **Type / Scope**: project configuration.
*   **Proposed changes**:
    *   `"type": "module"` and `engines.node: ">=24"`.
    *   Scripts:
        *   `dev`: `astro dev`;
        *   `build`: `astro build`;
        *   `start`: `node dist/server/entry.mjs`;
        *   `sync`: `tsx scripts/sync.ts`;
        *   `embed`: `tsx scripts/embed.ts`;
        *   `readapt`: `tsx scripts/readapt.ts`;
        *   `eval`: `tsx scripts/eval.ts`;
        *   `test`: `vitest run`;
        *   `test:coverage`: `vitest run --coverage`;
        *   `typecheck`: `astro check && tsc --noEmit`;
        *   `db:generate`: `drizzle-kit generate`.
    *   Dependencies: `astro`, `@astrojs/node`, `better-sqlite3`, `drizzle-orm` and `playwright`. No package is used for Ollama: Node's native `fetch` is enough.
    *   Dev dependencies: `typescript`, `@astrojs/check`, `drizzle-kit`, `tsx`, `vitest`, `@vitest/coverage-v8`, `happy-dom` (for the `renderExcerpt` test), `@types/better-sqlite3`, `@types/node`.
    *   **Installed in step 1 (2026-11-21):** `astro` 7.4.13, `@astrojs/node` 11.1.14, `better-sqlite3` 13.2.0, `drizzle-orm` 0.45.4, `playwright` 1.65.1; dev: `typescript` 6.0.3, `@astrojs/check` 0.9.12, `drizzle-kit` 0.31.11, `tsx` 4.23.15, `vitest` 5.1.1, `@vitest/coverage-v8` 5.1.1, `happy-dom` 21.0.4, `@types/better-sqlite3` 9.6.0, `@types/node` 24.19.2.
        *   `typescript` stays on 6.x and not 7.0.2: `@astrojs/check` 0.9.12 requires `^5.0.0 || ^6.0.0`.
        *   `npm audit` reports 4 moderate vulnerabilities, all from an old `esbuild` that `drizzle-kit` brings in (GHSA-67mh-4wv8-2f99, about esbuild's development server). It is a dev dependency that the project does not use as a server; the fix npm proposes downgrades `drizzle-kit` to 0.18.1, so it is not applied.

#### 5. `tsconfig.json` (create)

*   **Type / Scope**: TypeScript configuration.
*   **Proposed changes**: extends `astro/tsconfigs/strictest`, which already includes `noUncheckedIndexedAccess` and `verbatimModuleSyntax`. `include` covers `.astro/types.d.ts`, `src`, `scripts` and `tests`. Imports are relative, with no path aliases, so that `scripts/` runs with `tsx` outside Astro.

#### 6. `astro.config.mjs` (create)

*   **Type / Scope**: Astro configuration.
*   **Proposed changes**:
    *   `output: 'server'`, `adapter: node({ mode: 'standalone' })` and `server: { host: '127.0.0.1', port: 4321 }`.
    *   `vite.ssr.external` is not configured: Vite already leaves `node_modules` dependencies out of the SSR bundle. The step 4 checkpoint (`npm run build` + `npm start`) verifies it.

#### 7. `drizzle.config.ts` (create)

*   **Type / Scope**: Drizzle Kit configuration.
*   **Proposed changes**: `dialect: 'sqlite'`, `schema: './src/db/schema.ts'`, `out: './src/db/migrations'`. `push` is not configured.

#### 8. `vitest.config.ts` (create)

*   **Type / Scope**: test configuration.
*   **Proposed changes**:
    *   v8 coverage over `src/domain`, `src/sources`, `src/sync`, `src/search`, `src/db`, `src/embeddings`, `src/media.ts`, `src/middleware.ts` and `src/scripts/excerpt.ts`, with an 80% threshold on lines and branches.
    *   `src/sync/browser.ts` and `src/sync/thumbnail.ts` are excluded, because they need a real Chromium. They are verified by hand with CUJs 1, 3 and 4.
    *   The DOM environment is not configured here. `tests/excerpt.test.ts` starts with the comment `// @vitest-environment happy-dom`, because `environmentMatchGlobs` no longer exists in Vitest 4.
    *   `src/pages` and `src/components` are left out: they are verified by hand with the CUJs.

#### 9. `.gitignore` (create)

*   **Type / Scope**: git configuration.
*   **Proposed changes**: `node_modules/`, `dist/`, `.astro/`, `data/` and `coverage/`.

#### 10. `src/config.ts` (create)

*   **Type / Scope**: TypeScript module.
*   **Proposed changes**:
    *   The project's single set of constants:
        *   paths:
            *   `DATA_DIR = join(ROOT, 'data')`;
            *   `DB_PATH = join(DATA_DIR, 'app.db')`;
            *   `MEDIA_DIR = join(DATA_DIR, 'media')`;
            *   `SESSION_DIR = join(DATA_DIR, '.session')`;
            *   `LOCK_PATH = join(DATA_DIR, '.sync.lock')`;
        *   Ollama:
            *   `OLLAMA_HOST = 'http://127.0.0.1:11434'`, `EMBED_MODEL`, `EMBED_BATCH = 32` and `KEEP_ALIVE = '1h'`;
            *   `OLLAMA_TIMEOUT_MS = 2000`, for searches;
            *   `OLLAMA_BATCH_TIMEOUT_MS = 60000`, for the sync batches and for `warm()`;
        *   readapt: `READAPT_BATCH = 500`;
        *   client-side search: `SEARCH_MODE` (`'single'` or `'two-speed'`, per step 0). **The client does not import this file**, because it uses `process` and `node:path`. `index.astro` passes it `SEARCH_MODE` and `BROWSE_PAGE` as `data-*` attributes (see item 37);
        *   search: `MIN_COSINE`, `FTS_TOP_N = 50`, `VECTOR_TOP_N = 50`, `RRF_K = 60`, `RESULT_LIMIT = 30`, `BROWSE_PAGE = 60`;
        *   sync: `PAGE_PAUSE_MS = [2000, 5000]`, `RESPONSE_WAIT_MS = 15000` and `END_OF_FEED_RETRIES = 3` (only if step 0 finds no end signal);
        *   browser: `HEADLESS` and `BROWSER_CHANNEL`, with the values step 0 sets.
    *   `ROOT = process.cwd()`. Every command is run with `npm` from the repo root, and `npm start` too. `import.meta.url` is not used, because after `astro build` it points to `dist/server/chunks/`.
    *   `MIGRATIONS_DIR = join(ROOT, 'src/db/migrations')`. `migrate()` reads the `.sql` files from disk at runtime, so they are not bundled.
    *   `PORT = 4321` and `ALLOWED_HOSTS = ['127.0.0.1:4321', 'localhost:4321']`.

#### 11. `src/domain/post.ts` (create)

*   **Type / Scope**: domain types.
*   **Proposed changes**:
    *   `SourceName = 'instagram' | 'linkedin'`.
    *   `MediaType = 'image' | 'video' | 'carousel' | 'text'`. `article` and `document` are added with LinkedIn.
    *   `Filters`, `SearchResultDto` and `SearchResponse`, as they are in the Search section of the Technical Plan.
    *   `PostDraft` and `Post` (`externalId` is the shortcode):

        ```ts
        type PostDraft = {
          source: SourceName; externalId: string; url: string;
          author: { handle: string; name?: string };
          text: string; altText: string; mediaType: MediaType;
          thumbnailUrl: string | null; publishedAt: Date | null; raw: unknown;
        };
        type Post = PostDraft & {
          id: string; thumbnailPath: string | null; savedOrder: number;
          importedAt: Date; deletedAt: Date | null; adapterVersion: number;
        };
        ```

    *   `toPostId(source, externalId)`.

#### 12. `src/sources/source.ts` (create)

*   **Type / Scope**: Strategy interface.
*   **Proposed changes**:
    *   The interface:

        ```ts
        interface Source {
          name: SourceName;
          /** The saved-posts page needs the account username, which the sync CLI provides. */
          savedUrl(username: string): string;
          isSavedResponse(url: string, contentType: string): boolean;
          isLoginRedirect(url: string): boolean;
          /** Throws FeedError if the item list or the end-of-feed signal is missing. */
          extractItems(json: unknown): { items: unknown[]; hasMore: boolean };
          /** Throws AdaptError if the item has no id. */
          externalIdOf(item: unknown): string;
          /** Throws AdaptError (with externalId) if a required field is missing. */
          adapt(item: unknown): PostDraft;
          adapterVersion: number;
        }
        ```

    *   `class AdaptError extends Error { externalId?: string }`, `class FeedError extends Error {}` and `class SessionError extends Error {}`.

#### 13. `src/sources/instagram/client.ts` (create)

*   **Type / Scope**: Instagram implementation, navigation part.
*   **Proposed changes**:
    *   `savedUrl(username)` (`https://www.instagram.com/<username>/saved/all-posts/`: the URL carries the username, so it is a function and the sync receives the username in step 2), `isSavedResponse`, `isLoginRedirect` (`/accounts/login`, `/challenge`), `extractItems` and `externalIdOf` (reads `item.code`), with the exact values that come out of step 0.
    *   `extractItems` throws `FeedError` if the item list or the end signal is missing. It **never** returns `hasMore: false` because the field is missing.
    *   It makes no network calls of its own.

#### 14. `src/sources/instagram/adapter.ts` (create)

*   **Type / Scope**: Adapter.
*   **Proposed changes**:
    *   `adapt(item): PostDraft` reads the fields from the paths confirmed in step 0.
    *   `altText` is the join of the media's `accessibility_caption` values, if present.
    *   `mediaType` comes from the item's media type.
    *   `thumbnailUrl` is the smallest image that is at least 320 px wide. If none reaches 320 px, the largest one is used. If there is no image, it is `null`.
    *   Strips control characters (`[\u0000-\u0008\u000B\u000C\u000E-\u001F]`) from `text`, `altText` and the author. That way a caption cannot carry the snippet's `\u0002` and `\u0003` sentinels.
    *   `externalId` is the shortcode (`code`).
    *   `url` is `https://www.instagram.com/reel/<code>/` for reels and `https://www.instagram.com/p/<code>/` for the rest.
    *   Validates `code` and `media_type` (1, 2 or 8): if either is missing, it throws `AdaptError`. If `user` is missing, as happens with some saved ads, it uses `author.handle = 'desconocido'`.
    *   `ADAPTER_VERSION = 1`.

#### 14b. `src/sources/instagram/index.ts` (create)

*   **Type / Scope**: assembles the source.
*   **Proposed changes**: `export const instagram: Source = { name: 'instagram', ...client, adapt, adapterVersion: ADAPTER_VERSION }`.

#### 15. `src/sources/registry.ts` (create)

*   **Type / Scope**: Registry.
*   **Proposed changes**: `export const sources = { instagram } satisfies Record<string, Source>` and `getSource(name: string): Source`, which throws an error with the list of valid sources if the name does not exist.

#### 16. `src/db/schema.ts` (create)

*   **Type / Scope**: Drizzle schema.
*   **Proposed changes**:
    *   `posts` and `sync_state` tables, with the columns from the Technical Plan table.
    *   `embedding` is `blob({ mode: 'buffer' })`.
    *   `deleted_at`, `published_at` and `imported_at` are integers (epoch in ms).

#### 17. `src/db/migrations/0000_*.sql` (generated) and `src/db/migrations/0001_fts.sql` (custom)

*   **Type / Scope**: migrations.
*   **Proposed changes**:
    *   `0000` is generated by `drizzle-kit generate`.
    *   `0001` is created with `npm run db:generate -- --custom --name=fts` and contains `CREATE VIRTUAL TABLE posts_fts USING fts5(post_id UNINDEXED, text, alt_text, author, tokenize='unicode61 remove_diacritics 2')`.

#### 18. `src/db/client.ts` (create)

*   **Type / Scope**: connection Singleton.
*   **Proposed changes**:
    *   Creates `DATA_DIR` and `MEDIA_DIR` if they do not exist.
    *   Opens `better-sqlite3` at `DB_PATH` and applies `journal_mode = WAL` and `foreign_keys = ON`.
    *   Runs `migrate(db, { migrationsFolder: MIGRATIONS_DIR })`.
    *   Exports `getDb()`, which opens the connection lazily the first time it is called. Importing the module does not create `data/` or open the database, so tests do not touch `data/app.db`.
    *   Stores the instance on `globalThis`, so that `astro dev`'s hot module reload (HMR) does not open extra connections.
    *   `createDb(path)` allows using `':memory:'` in tests.

#### 19. `src/db/post-repository.ts` (create)

*   **Type / Scope**: Repository, the only place with SQL.
*   **Proposed changes**: `createPostRepository(db)` returns an object with the methods below.
    *   **All methods are synchronous.** They use Drizzle's `.get()`, `.all()` and `.run()` (or `db.get`, `db.all` and `db.run` with `sql`), with no `async` and no `await`. `transaction(fn)` is `db.transaction(() => fn())` and returns whatever `fn` returns. This is what allows calling them from `processItems` inside a better-sqlite3 transaction.
    *   **Sync queries:**
        *   `savedOrderOf(source, externalId)`: returns the post's `saved_order` (deleted ones included), or `null` if it does not exist. A post is "known" if the result is not `null`;
        *   `needsThumbnail(source, externalId)`: returns true only if the post exists, is not deleted (`deleted_at IS NULL`) and has no `thumbnail_path`.
    *   **Writes:**
        *   `transaction(fn)`;
        *   `insert(post)`: writes `posts` (with `thumbnail_path = NULL`) and `posts_fts`;
        *   `setThumbnail(id, path, url)`;
        *   `softDelete(id): { found: boolean; thumbnailPath: string | null }`:
            *   if the post does not exist or already has `deleted_at`, it returns `found: false` and writes nothing;
            *   otherwise, it sets `deleted_at`, deletes the row from `posts_fts` and returns `found: true`.
    *   **Search:**
        *   `searchKeyword(ftsQuery, filters, limit)`: runs the MATCH with `snippet(posts_fts, -1, char(2), char(3), '…', 12)`, which returns raw text with sentinels and not HTML, and orders by `rank`;
        *   `browse(filters, offset, limit)`;
        *   `getByIds(ids)`;
        *   `facets()`: returns `{ sources: SourceName[]; types: MediaType[]; authors: { handle, name, count }[] }` for the filters. Authors are sorted by `count` descending;
    *   **Embeddings:**
        *   `pendingEmbeddings(model, limit)`;
        *   `setEmbedding(id, vector, model)`;
        *   `loadVectors(model)`: returns the ids, the buffers and the filter metadata, only for non-deleted posts.
    *   **Sync state:**
        *   `getSyncState(source)`;
        *   `saveSyncState(state)`.
    *   **Readapt:**
        *   `iterateRaw(source, belowVersion, afterId, limit)`: returns `id` and `raw_json` for posts with `adapter_version < belowVersion`. It paginates by key (`WHERE id > ? ORDER BY id LIMIT ?`) instead of using `.iterate()`, because better-sqlite3 does not allow writes while an iterator is open on the same connection;
        *   `updateFromDraft(id, draft, adapterVersion)`:
            *   updates `posts`;
            *   updates `posts_fts` **only if the post is not deleted**, so a deleted post does not show up in search again;
            *   if the embedded text changed, sets `embedding` to `NULL`;
            *   does not touch `saved_order`, `imported_at`, `deleted_at` or `thumbnail_path`.
    *   **Other:**
        *   `dataVersion()`.
    *   FTS queries use Drizzle's `sql` template with parameters, never concatenation.

#### 20. `tests/adapter.test.ts` (create)

*   **Type / Scope**: unit test.
*   **Proposed changes**:
    *   The three fixtures produce the expected `PostDraft`: type, url, author, text, altText and thumbnailUrl.
    *   An item without `code`: `externalIdOf` and `adapt` throw `AdaptError` with an undefined `externalId`.
    *   An item with `code` and no recognizable `media_type`: `adapt` throws `AdaptError` with `externalId === code`.
    *   An item without `user` (an ad): `author.handle === 'desconocido'`, no error.
    *   A caption with `\u0002` or `\u0003` comes out without those characters.
    *   `extractItems(page.json)` returns the expected number of items and `hasMore === true`.
    *   With a trimmed final page (`last-page.json`), it returns `hasMore === false`.
    *   With a JSON without the end signal, it throws `FeedError`.

#### 21. `tests/post-repository.test.ts` (create)

*   **Type / Scope**: integration test with in-memory SQLite.
*   **Proposed changes**:
    *   `insert` makes the post searchable by FTS.
    *   A search without accents finds text with accents (`remove_diacritics`).
    *   `softDelete` removes it from search and returns `found: true`, and `savedOrderOf` still returns its value.
    *   A second `softDelete` on the same post returns `found: false` and writes nothing. The same happens with a nonexistent id.
    *   `savedOrderOf` returns `null` for a nonexistent post.
    *   `updateFromDraft` on a deleted post does not put it back in `posts_fts`.
    *   `pendingEmbeddings` returns the posts with no vector and those from a different model, and not the deleted ones.

### Step 2: Instagram sync

#### 22. `src/sync/run.ts` (create)

*   **Type / Scope**: sync orchestration.
*   **Proposed changes**: the sync logic, without a browser. The phases follow the Technical Plan's order: write first, download afterwards.
    *   **`processItems(items, ctx): { stop: 'watermark' | 'limit' | null; pendingThumbnails: { id, externalId, url }[] }`** is the sync phase and runs inside `repo.transaction`.
        *   It contains no `await`.
        *   It applies the Technical Plan's algorithm: `externalIdOf`, watermark (ignored with `ctx.full`), known or new, `adapt`, `saved_order` with `ctx.prevSavedOrder` and `insert` with `thumbnail_path = NULL`. It stops when it reaches the limit.
        *   It collects the pending thumbnails: those of the inserted posts and those of known posts for which `needsThumbnail` is true. In both cases it uses this response's URL.
        *   `AdaptError`s are counted as failures and do not change `ctx.prevSavedOrder`.
    *   **`downloadPending(pending, ctx)`** is the async phase and runs outside the transaction. It calls the injected `downloadThumbnail` and, if the download works, `repo.setThumbnail`.
    *   **`ctx`** carries:
        *   `repo`, `source`, `full`, `limit` and `runStartMs`;
        *   the run state: `firstSeenId`, `newCount` and `prevSavedOrder` (which starts at `null`);
        *   `counts: SyncSummary`.
    *   **`closeRun(ctx, outcome: 'watermark' | 'end-of-feed' | 'limit' | 'error', error?)`**:
        *   with `watermark` or `end-of-feed`, sets the watermark to `firstSeenId`, and with `end-of-feed` marks `backfill_complete`;
        *   with `limit` or `error`, does not touch the watermark;
        *   always saves `sync_state`, with `last_status = 'ok'` for `watermark` and `end-of-feed`, `'limit'` or `'error'`, plus `last_error`.
    *   **`SyncSummary`** is `{ new, known, adaptFailures, thumbnailFailures, embedPending, stop }`.
    *   Unexpected errors are stored in `sync_state.last_error` and rethrown.

#### 22b. `src/sync/browser.ts` (create)

*   **Type / Scope**: the browser loop. Excluded from coverage because it needs a real Chromium; verified by hand with CUJs 1, 3 and 4.
*   **Proposed changes**: `runSync({ source, context, repo, limit, full }): Promise<SyncSummary>`.
    *   Uses the page the persistent context already has (`context.pages()[0] ?? await context.newPage()`).
    *   Registers `page.on('response')` **before** `page.goto(source.savedUrl)`, and queues each response that satisfies `source.isSavedResponse`.
    *   If the URL satisfies `source.isLoginRedirect`, it throws `SessionError`, which exits with code 2.
    *   **For each response:**
        1. `response.text()`;
        2. cleanup according to the format measured in step 0;
        3. `extractItems`;
        4. `repo.transaction(() => processItems(items, ctx))`;
        5. `downloadPending(pending, ctx)`.
    *   **End of the run:**
        *   if `processItems` returns a `stop` other than `null`, it calls `closeRun(ctx, stop)` and exits;
        *   with `hasMore === false`, it calls `closeRun(ctx, 'end-of-feed')` and exits.
    *   **Next page:** pause `PAGE_PAUSE_MS`, `page.mouse.move(width / 2, height / 2)` and `page.mouse.wheel(0, 5000)`. Then it waits for the next response with a `RESPONSE_WAIT_MS` timeout. During that wait it scrolls again every 3 s while nothing arrives (added in step 2: in the spike, a single scroll sometimes did not trigger the next page).
    *   **Errors:** a timeout, or a `FeedError` thrown by `extractItems`, call `closeRun(ctx, 'error', err)` and are rethrown as `FeedError`, which exits with code 1.
    *   **History tail (hybrid, added in step 2):** if no response arrives within `RESPONSE_WAIT_MS` and the last page had `more_available: true` and a cursor, the run switches to requesting `source.nextPageUrl(json)` itself with `fetch` inside the page, with the `x-*` and `accept` headers of the grid's last request. The response arrives through the same listener and follows the same path. From then on it requests each page this way, with the same pause. A non-2xx status is a `FeedError`.
    *   **Exception:** only if step 0 found no end signal, `END_OF_FEED_RETRIES` scrolls with no response count as the end of the feed.

#### 23. `src/sync/thumbnail.ts` (create)

*   **Type / Scope**: thumbnail download.
*   **Proposed changes**:
    *   `downloadThumbnail(request: APIRequestContext, url, source, externalId)` stores the file at `MEDIA_DIR/<source>_<externalId>.<ext>`.
    *   The extension comes from the content-type: `jpg`, `webp` or `png`.
    *   Returns the path relative to `MEDIA_DIR`, or `null` if it fails. A non-2xx status, another content-type (for example, avif or heic) and a network error count as failures. If it fails, it leaves a log line with the `externalId`.

#### 24. `scripts/sync.ts` (create)

*   **Type / Scope**: CLI.
*   **Proposed changes**:
    *   Reads the arguments with `parseArgs` from `node:util`, with `allowPositionals: true`:
        *   the source is positional;
        *   `--limit` is `type: 'string'` and is validated as a positive integer; if it is not, it exits with 1. Without `--limit`, there is no limit;
        *   `--login` and `--full` are booleans.
    *   **Instagram username (added in step 2):** the saved posts URL carries the username, so the CLI reads it from `INSTAGRAM_USERNAME` in a `.env` at the root (with `process.loadEnvFile()`, no dependencies). `.env` is in `.gitignore`. If it is missing or not a valid username, it exits with 1.
    *   Runs `mkdirSync(DATA_DIR, { recursive: true })` **before** taking the lock, because on the first sync `data/` does not exist yet.
    *   Takes the `LOCK_PATH` lock with `fs.openSync(path, 'wx')` and writes the PID into it.
        *   If it gets `EEXIST` and that PID is still alive, it exits with code 3. Alive means that `process.kill(pid, 0)` does not throw, or throws with `EPERM`.
        *   If the PID no longer exists (`ESRCH`), it deletes the stale lock and takes it again.
        *   The lock is deleted in a `finally`. There is no custom `SIGINT` handler: if the process dies, the PID check cleans up the lock on the next run.
    *   Opens `chromium.launchPersistentContext(SESSION_DIR, { headless: login ? false : HEADLESS, channel: BROWSER_CHANNEL })` and closes it in a `finally`.
    *   With `--login`:
        1. opens `source.savedUrl`, which redirects to login;
        2. waits with `page.waitForURL(<saved posts path>, { timeout: 0 })` for you to log in;
        3. closes.
    *   Without `--login`, it calls `runSync` and then `embedPending`. It prints the `SyncSummary` on one line.
    *   Exit codes:
        *   `0`: finished successfully;
        *   `1`: error;
        *   `2`: expired session or Instagram verification;
        *   `3`: the profile is locked because another sync is running;
        *   `130`: interrupted with Ctrl+C. Playwright closes the browser; the state is left as after an error and the lock is cleaned up on the next run.

#### 25. `tests/sync-run.test.ts` (create)

*   **Type / Scope**: integration test of `processItems` with in-memory SQLite and fixtures.
*   **Proposed changes**: a simulated 3-page feed built from the fixtures, with distinct ids.
    *   (a) The first run with limit 4 imports the first 4.
    *   (b) The second run imports the rest and marks `backfill_complete`.
    *   (c) Add 2 posts on top: the third run imports only those 2, stops at the watermark and gives them a higher `saved_order`.
    *   (d) Interruption: cut off after the first page of new posts and run again. The total and the **order** (`ORDER BY saved_order DESC`) are the same as in a run with no interruption.
    *   In (a), (b) and (c), besides the total, it checks that the order by `saved_order DESC` matches the order of the simulated feed.
    *   (e) A deleted post is not imported again and its thumbnail is not downloaded again.
    *   (f) An `AdaptError` counts as a failure and does not stop the run. If the failing one is the first item, the next new one gets `runStartMs`.
    *   (j) With `limit = 4` and a page of 12 new items, the (mocked) `downloadThumbnail` is called exactly 4 times.
    *   (k) A known, non-deleted post without a thumbnail goes into `pendingThumbnails`. A deleted one does not.
    *   (g) `--full` imports a post that ended up below the watermark.
    *   (h) A run that ends with an error (`closeRun(ctx, 'error')`) does not change the watermark or `backfill_complete`.
    *   (i) `processItems` is synchronous: the test calls it inside `repo.transaction` and checks that it does not return a promise.

#### 26. `src/embeddings/ollama.ts` (create)

*   **Type / Scope**: embeddings client.
*   **Proposed changes**:
    *   `embeddingText(post)`.
    *   `embed`:

        ```ts
        async function embed(
          texts: string[],
          opts: { signal?: AbortSignal; timeoutMs?: number } = {},
        ): Promise<Float32Array[]> {
          const signals = [AbortSignal.timeout(opts.timeoutMs ?? OLLAMA_TIMEOUT_MS)];
          if (opts.signal) signals.push(opts.signal); // AbortSignal.any() throws on undefined
          const res = await fetch(`${OLLAMA_HOST}/api/embed`, {
            method: 'POST',
            body: JSON.stringify({ model: EMBED_MODEL, input: texts, keep_alive: KEEP_ALIVE }),
            signal: AbortSignal.any(signals),
          });
          // ...status check, then L2-normalize each vector
        }
        ```

        *   Throws `OllamaUnavailableError` if the connection is refused, if the timeout expires or if the status is not 2xx.
        *   If the caller's signal is aborted (`opts.signal.aborted`), it rethrows the `AbortError` as is: it does not count as "Ollama is not responding".
        *   Normalizes each vector to L2 norm = 1.
    *   `embedPending(repo)` (uses `repo.pendingEmbeddingCount(model)`, added to the repository, to report the pending ones): processes in batches of `EMBED_BATCH` with `timeoutMs: OLLAMA_BATCH_TIMEOUT_MS` and returns `{ done, pending, error? }`. If Ollama does not respond, it stops.
    *   `warm()`: runs `embed(['warm'], { timeoutMs: OLLAMA_BATCH_TIMEOUT_MS })` without waiting for the result and ignores errors.
        *   The long timeout is needed because Ollama probably cancels the model load if the client cuts off first (to be validated in step 0).
        *   It is called by `src/middleware.ts` (item 34c).

#### 27. `scripts/embed.ts` (create)

*   **Type / Scope**: CLI.
*   **Proposed changes**: calls `embedPending` and prints how many were done and how many are pending. Exits with `1` if Ollama does not respond.

#### 27b. `scripts/readapt.ts` (create)

*   **Type / Scope**: CLI.
*   **Proposed changes**:
    *   Takes the source as a positional argument.
    *   Walks `iterateRaw(source, ADAPTER_VERSION, afterId, READAPT_BATCH)`, which brings only the posts with a lower version.
    *   For each post, it reruns `source.adapt(raw)` and calls `updateFromDraft`, in one transaction per batch.
    *   `AdaptError`s are counted and printed with the `externalId`, without stopping the process.
    *   At the end it calls `embedPending` and prints how many posts were updated, how many failed and how many embeddings are pending.
    *   It does not open the browser or make requests to Instagram.
    *   The `updateFromDraft` tests are in item 21: it changes the text and the FTS, keeps `saved_order` and `deleted_at`, sets `embedding` to `NULL` only if the text changed, and does not touch the FTS of a deleted post.

#### 28. `tests/embeddings.test.ts` (create)

*   **Type / Scope**: unit test with a mocked Ollama client.
*   **Proposed changes**:
    *   Vectors end up normalized.
    *   `embedPending` processes in batches and sets `embedding_model`.
    *   If Ollama fails, it returns the pending ones without throwing.
    *   `embed` without a `signal` does not throw; with an already-aborted `signal`, it rethrows the `AbortError`.
    *   `fetch` is mocked with `vi.spyOn(globalThis, 'fetch')`.
    *   `embeddingText` includes the alternative text.

### Step 3: search

#### 29. `src/search/query.ts` (create)

*   **Type / Scope**: pure function.
*   **Proposed changes**: `toFtsQuery(input): string | null` and `STOPWORDS`.
    *   **Steps:**
        1. Lowercases the query and splits it on spaces.
        2. Drops tokens that have no letter or digit (`/[\p{L}\p{N}]/u`) and those in `STOPWORDS`. Stopwords are compared lowercase and without accents.
        3. Wraps each remaining token in quotes, doubling any inner quotes.
        4. Adds `*` to the last token, only if it is alphanumeric (`/^[\p{L}\p{N}]+$/u`). With symbols, the `unicode61` tokenizer would split the token and the `*` would match too broad a prefix. For example, `"c++"*` in practice searches for `c*`.
        5. Joins everything with ` OR `. If no token is left, it returns `null`.
    *   **Initial `STOPWORDS`** (tuned with `npm run eval`):
        *   Spanish: `a, al, con, de, del, el, en, es, la, las, lo, los, para, por, que, se, sin, su, un, una, y, o, como`;
        *   English: `the, a, an, and, or, of, to, for, in, on, with, is`.
    *   **Table of expected cases** (used by `tests/query.test.ts`):

        | Input | Output |
        |---|---|
        | `dashboard` | `"dashboard"*` |
        | `librería para crear un calendario` | `"librería" OR "crear" OR "calendario"*` |
        | `c++` | `"c++"` |
        | `NOT react` | `"not" OR "react"*` |
        | `say "hi"` | `"say" OR """hi"""` |
        | `""` (empty), `para el`, `😀` | `null` |

    *   **Check against an in-memory database:**
        *   `c++` does not give a syntax error and finds a post that says "C++";
        *   `c++` does **not** find a post that says "calendario".

#### 30. `src/search/filters.ts` (created in step 1, because `searchKeyword` and `browse` already filter)

*   **Type / Scope**: the single definition of the filters.
*   **Proposed changes**:
    *   A map `FILTER_FIELDS = { source: 'source', author: 'author_handle', type: 'media_type' }`.
    *   `toSqlWhere(filters)`: returns a Drizzle `sql` fragment with the parameters.
    *   `toPredicate(filters)`: returns `(meta) => boolean` for the in-memory matrix.
    *   Both functions walk the same map.

#### 30b. `src/search/vector-index.ts` (create)

*   **Type / Scope**: in-memory index.
*   **Proposed changes**:
    *   `createVectorIndex(repo, model)` builds the matrix, copying each buffer before reading it as a `Float32Array`. Alongside each vector it stores its metadata: `id`, `source`, `author_handle` and `media_type`.
    *   `query(vector, filters, topN, minCosine)` filters with `toPredicate(filters)`.
    *   `invalidate()`.
    *   `refreshIfStale()`: compares `repo.dataVersion()` with the last version read.

#### 31. `src/search/hybrid.ts` (create)

*   **Type / Scope**: search orchestration.
*   **Proposed changes**:
    *   `fuse(lists, k)` is a pure function.
    *   `createSearch({ repo, embed, index })` returns `search({ q, mode = 'full', filters, offset = 0, signal })`:
        *   without `q`, it calls `browse(filters, offset, BROWSE_PAGE + 1)` and returns `BROWSE_PAGE` results plus `hasMore`. When browsing, `origin` is absent and `excerpt` is the first 150 characters;
        *   with `q`, it runs the keyword part and, in `full` mode, the semantic part, with no query cache. It passes `signal` to `embed`;
        *   it combines the two lists with `fuse`, fills in the posts with `getByIds` and returns the top `RESULT_LIMIT`;
        *   it marks each result's origin and picks the excerpt;
        *   the "first 150 characters" are cut with `Array.from(text).slice(0, 150).join('')`, so an emoji is not split;
        *   it returns `SearchResponse['data']`.
    *   **`getSearchServices(): { search, index, repo }`**:
        *   it is built only on the first call, with `getDb()`, `embed` and `createVectorIndex`, and memoized on `globalThis`;
        *   **there is no module-level instance**, so importing `hybrid.ts` from a test does not open `data/app.db`;
        *   it is used by `api/search.ts` (`.search`) and `api/posts/[id].ts` (`.repo` and `.index`).
    *   The tests use `createSearch` with an in-memory repo and a mocked `embed`.

#### 32. `src/pages/api/search.ts` (create)

*   **Type / Scope**: Astro endpoint.
*   **Proposed changes**:
    *   `GET` validates the parameters:
        *   `q`: up to 200 characters;
        *   `mode`: `fast` or `full` (`full` by default), only with `SEARCH_MODE = 'two-speed'`;
        *   `source` and `type`: values of `SourceName` and `MediaType`;
        *   `author`: up to 100 characters;
        *   `offset`: an integer of 0 or more, a multiple of 60.
    *   Calls `getSearchServices().search({ ..., signal: context.request.signal })` and responds with `SearchResponse`. To be validated: that `@astrojs/node` aborts that signal when the client disconnects. If it does not, Ollama finishes an embedding nobody will use, which costs little.
    *   Responds `400` if a parameter is invalid and `500` with a generic message if something fails. The error detail goes to the log.

#### 33. `src/pages/api/posts/[id].ts` (create)

*   **Type / Scope**: Astro endpoint.
*   **Proposed changes**:
    *   `DELETE` validates the id with `^instagram:[A-Za-z0-9_-]{5,40}$` (otherwise it responds 400).
    *   Takes `{ repo, index } = getSearchServices()` and calls `repo.softDelete`, which returns `{ found, thumbnailPath }`.
    *   With `found: false`, it responds 404.
    *   Deletes the thumbnail file. If the file does not exist, it is not an error.
    *   Calls `index.invalidate()` and responds 204.

#### 34. `src/pages/media/[...path].ts` (create)

*   **Type / Scope**: Astro endpoint.
*   **Proposed changes**: `GET` calls `resolveMediaPath(MEDIA_DIR, params.path)` from `src/media.ts`. It responds 404 if it returns `null` or if the file does not exist. If it exists, it serves the file with its content-type and `Cache-Control: public, max-age=31536000, immutable`.

#### 34b. `src/media.ts` (create)

*   **Type / Scope**: testable pure function.
*   **Proposed changes**:
    *   `resolveMediaPath(root, requested): string | null`:
        *   applies `decodeURIComponent` and returns `null` if it throws `URIError` (for example, with `%E0%A4%A`);
        *   then applies `path.resolve` and `path.relative`;
        *   rejects if the result starts with `..` or is absolute.
    *   `CONTENT_TYPES = { jpg: 'image/jpeg', webp: 'image/webp', png: 'image/png' }`.

#### 34c. `src/middleware.ts` (create)

*   **Type / Scope**: Astro middleware.
*   **Proposed changes**:
    *   It is typed without the `astro:middleware` virtual module, so Vitest can import it: `import type { MiddlewareHandler } from 'astro'; export const onRequest: MiddlewareHandler = (ctx, next) => …`.
    *   Responds 403 if `ctx.request.headers.get('host')` is not in `ALLOWED_HOSTS` (`127.0.0.1:<PORT>` and `localhost:<PORT>`).
    *   On the first request, it calls `warm()` without waiting for the result, with a flag on `globalThis`.
    *   **Test** (`tests/middleware.test.ts`):
        *   runs `vi.mock('../src/embeddings/ollama.ts')`;
        *   calls `onRequest({ request: new Request('http://x/', { headers: { host } }) } as any, next)` with a mocked `next`.
        *   **What it checks:**
            *   `evil.example:4321` responds 403 and does not call `next`;
            *   `127.0.0.1:4321` and `localhost:4321` call `next`;
            *   `warm` is called only once after two requests.

#### 35. `tests/{query,hybrid,excerpt,vector-index,filters,media,middleware}.test.ts` (create)

*   **Type / Scope**: unit tests.
*   **Proposed changes**:
    *   **`query`:** the table of cases from item 29, plus the check against an in-memory database.
    *   **`hybrid`:**
        *   `fuse` with lists that overlap and lists that do not;
        *   if Ollama fails, it returns only keyword results and `semanticAvailable: false`;
        *   the origin is `keyword`, `semantic` or both, depending on which list the result appeared in;
        *   the excerpt is the `snippet()` with sentinels if there was a keyword match, or otherwise the first 150 characters of the text;
        *   a caption with `<img src=x onerror=alert(1)>` and another with `<script>` come out of the repository as raw text with sentinels.
    *   **`tests/excerpt.test.ts`** (starts with `// @vitest-environment happy-dom`):
        *   `renderExcerpt` with a caption that has `<script>` and `<img onerror>` creates no element other than `<mark>`, and the text stays visible as is;
        *   with unbalanced sentinels (`\u0003` without an opening one, or `\u0002` without a closing one), it creates no empty or nested marks.
    *   **`vector-index`:**
        *   respects the cosine threshold and the filters;
        *   with a misaligned buffer (a `Buffer` with an odd `byteOffset`) it returns the same results as with an aligned one;
        *   after `invalidate()`, it reads the database again.
    *   **`filters` (parity):** over a fixture of 20 posts with mixed sources, authors and types, `toSqlWhere` (against in-memory SQLite) and `toPredicate` return the same set of IDs for every filter combination.
    *   **`media`:** `resolveMediaPath` returns `null` for `../app.db`, `..%2Fapp.db`, an absolute path, `../media2/x.jpg` and `%E0%A4%A`. With a temporary directory (`fs.mkdtemp`) that contains `a.jpg`, it returns its path.

#### 36. `scripts/eval.ts` and `data/golden-queries.json` (create; the JSON stays out of git)

*   **Type / Scope**: evaluation.
*   **Proposed changes**:
    *   The JSON is `[{ q, expected: string[] }]`, with 15 to 20 queries the author puts together after the first real sync.
    *   The script builds its own `createSearch({ repo, index, embed: timedEmbed })`. `timedEmbed` wraps `embed` and adds up the time of each call in `embedMs`; `searchMs` is the total time minus `embedMs`.
    *   It runs `search` in `full` mode and prints, for each query, whether it found the expected post in the top 10, the position, `embedMs` (the query embedding) and `searchMs` (FTS, vectors and fusion). At the end it prints the total number of top-10 hits and the 95th percentile of `embedMs`, `searchMs` and the sum of the two.
    *   It is used to tune `MIN_COSINE` and the stopwords.

### Step 4: UI

#### 37. `src/pages/index.astro` (create)

*   **Type / Scope**: page.
*   **Proposed changes**:
    *   Renders on the server, inside `src/layouts/Layout.astro`, the search box, the filters with the options from `facets()` and the first page of `browse`.
    *   Includes the client script.
    *   Passes the configuration to the client through attributes on the `<form>`: `data-search-mode={SEARCH_MODE}` and `data-browse-page={BROWSE_PAGE}`. The client **does not import** `src/config.ts`, which uses Node APIs.
    *   If the URL has `q`, the server renders the first page of `browse` anyway, and the client fires the search as soon as it loads.

#### 37b. `src/layouts/Layout.astro` and `src/styles/global.css` (create)

*   **Type / Scope**: layout and global styles.
*   **Proposed changes**: the base `<html>` and the design tokens (colors, typography and spacing, with dark mode). The rest of the CSS goes in each component's `<style>`.

#### 38. `src/components/{SearchBar,Filters,PostCard,ResultsGrid}.astro` (create)

*   **Type / Scope**: components.
*   **Proposed changes**:
    *   `PostCard` shows the thumbnail (`/media/...` with `loading="lazy"`, or a placeholder), the author, the excerpt with `<mark>` and the origin label. It has a link to the original post (`target="_blank" rel="noopener"`) and a delete button that asks for confirmation first.
    *   `ResultsGrid` includes a card `<template>` so the client can render the results. It also has:
        *   a "Show more" button, which appears only without `q` and with `hasMore`, and requests `offset += data-browse-page`;
        *   the empty state: "No results for “…”";
        *   the error state: "Search failed. Try again.";
        *   the notice "Meaning search unavailable: Ollama is not responding", shown when a `full` response has `semanticAvailable: false`.
    *   The card's origin label has three values: "keyword", "meaning" and "both". When browsing, without `q`, it is not shown.
    *   The visual design is done with the `impeccable` and `apple-design` skills, installed in the project's `.claude/skills/`.

#### 39. `src/scripts/search-client.ts` (create)

*   **Type / Scope**: browser script.
*   **Proposed changes**:
    *   Reads `SEARCH_MODE` and `BROWSE_PAGE` from the `<form>`'s `data-search-mode` and `data-browse-page` attributes. It does not import `src/config.ts`.
    *   Debounce according to `SEARCH_MODE`:
        *   `'single'`: 250 ms (or Enter) for `full`;
        *   `'two-speed'`: 150 ms for `fast` and 600 ms (or Enter) for `full`.
    *   In both cases the previous request is cancelled with `AbortController`.
    *   Reads the filters and renders with the `<template>`. All text that comes from Instagram (caption, author and excerpt) is inserted with `textContent`; no Instagram text goes through `innerHTML`. The excerpt is built with `renderExcerpt` (item 39b). `tests/excerpt.test.ts` verifies it.
    *   Deletes a post with `fetch(url, { method: 'DELETE' })` and removes it from the grid.
    *   Stores the query and the filters in the URL (`history.replaceState`), so the state survives a reload.

#### 39b. `src/scripts/excerpt.ts` (create)

*   **Type / Scope**: browser function, testable with `happy-dom`.
*   **Proposed changes**: `renderExcerpt(excerpt: string): DocumentFragment`.
    *   Walks the text. Opens a `<mark>` on `\u0002` only if none is open, and closes it on `\u0003` only if one is open. Ignores unbalanced sentinels.
    *   Creates text nodes and `<mark>` elements with `textContent`, and never uses `innerHTML`.

#### 39c. Step 4 results (2026-11-21)

*   **Visual direction:** "Subway signage", chosen by the author in the `impeccable` round. The contract is in `.impeccable/surfaces/src-pages-index-astro.md` and the visual system in `DESIGN.md`.
*   **Added dependency:** `@fontsource-variable/archivo` 5.3.0, a self-hosted typeface so fonts are not requested from external services.
*   **Measured:** the nonsense query "zzqxwv" returns 14 semantic results with cosine ≥ 0.52, instead of the empty state. `MIN_COSINE` is low for queries with no real matches; tune it with `npm run eval` and more queries from the author.
*   **Not captured:** the Ollama-unavailable notice was verified only in the code.

#### 40. `README.md` (create)

*   **Type / Scope**: documentation.
*   **Proposed changes**:
    *   Requirements: Node 24 and Ollama with the model downloaded.
    *   Installation: `npm install` and `npx playwright install chromium`.
    *   First login, sync, embed, dev and eval.
    *   What is in `data/` and what must not be shared (`.session` and `export/`).
    *   The sync exit codes.

### Verification Plan

*   **Compilation/Build**: `npm run typecheck` and `npm run build`, and then `npm start` responding on `http://127.0.0.1:4321`.
*   **Unit and integration tests**: `npm test` (Vitest, in-memory SQLite, fixtures and mocked Ollama).
*   **Coverage**: `npm run test:coverage`, with a minimum of 80% on lines and branches over the files defined in `vitest.config.ts` (item 8).
*   **What has to pass when closing each step:**
    *   **step 1:** `npm run typecheck` and `npm test`;
    *   **step 2:** the above, plus CUJs 1, 3 and 4 by hand;
    *   **step 3:** the above, plus `npm run eval` with the quality and latency targets;
    *   **step 4:** `npm run build`, `npm start` and CUJs 2, 5 and 6 by hand.
*   **Search quality**: `npm run eval` over the test queries. The target is that the expected post appears in the top 10 for at least 80% of the queries, with a 95th percentile of `embedMs + searchMs` under 1 s and of `searchMs` under 300 ms. Measured before starting the UI.
*   **Manual user journeys**:
    *   CUJs 1 to 6 on the real account.
    *   The interruption (CUJ 4) is tested with Ctrl+C halfway through a sync and by comparing the count with `SELECT count(*) FROM posts`.
*   **Static analysis**: `astro check` and `tsc --noEmit` in strict mode. ESLint is not added in the MVP.

--------------------------------------------------------------------------------

*Drafted with EGM*
