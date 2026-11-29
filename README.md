# bookmark-search

A local search engine for your saved posts on Instagram and LinkedIn. It searches by keyword and by meaning at the same time, and everything runs on your machine: SQLite for the data and Ollama for the embeddings. Nothing leaves your computer.

## Requirements

- Node 24 or newer.
- [Ollama](https://ollama.com) running, with the `bge-m3` model pulled.

## Installation

```powershell
git clone https://github.com/RodrigaoCabrera/bookmark-search.git
cd bookmark-search
npm install
npx playwright install chromium
ollama pull bge-m3
```

Create a `.env` file in the project root with your Instagram username. The Instagram saved-posts URL needs it; LinkedIn does not. The file is ignored by git.

```powershell
Set-Content -Path .env -Value "INSTAGRAM_USERNAME=your.username" -Encoding ascii
```

Use `-Encoding ascii`: in Windows PowerShell 5.1, `-Encoding utf8` adds a BOM and Node does not read the variable.

## Usage

There are two sources: `instagram` and `linkedin`. The commands below use `instagram`; for LinkedIn they are the same with the name changed.

**1. First login.** A Chromium window opens. You log in by hand, and the window closes by itself once the saved-posts page shows up. The session is stored in `data/.session/`. The app never asks for or stores your password.

```powershell
npm run sync -- instagram --login
```

**2. Sync.** Fetches new saved posts and computes their embeddings. The first run walks the whole history: a few minutes of scrolling and about 15 minutes of embeddings for around 2,700 posts. After that it only fetches what is new and takes seconds.

```powershell
npm run sync -- instagram
```

On LinkedIn the first run is about 1,100 posts across 118 pages: around 8 minutes. If LinkedIn answers with its own error midway, the sync retries that page up to 3 times (after 10, 30 and 60 seconds).

Options:

- `--limit N`: imports at most N new posts.
- `--full`: walks the whole feed even if the history is already complete. Useful to recover missing posts or old thumbnails.

**3. Pending embeddings.** If Ollama was off during the sync, fill in the missing ones:

```powershell
npm run embed
```

**4. Search.**

```powershell
npm run build; npm start
```

Open `http://127.0.0.1:4321`. For development, `npm run dev`.

You can also sync from the web page with the "Sync Instagram" and "Sync LinkedIn" buttons at the top right. If the session expired, the page offers "Log in" and opens the same Chromium window.

**5. Evaluate the search.** Reads `data/golden-queries.json`, in the format `[{ "q": "...", "expected": ["shortcode"] }]`, and shows whether each expected post shows up in the top 10.

```powershell
npm run eval
```

**Other commands:**

- `npm run readapt -- instagram`: reprocesses the stored posts when the adapter changes, without opening the browser.
- `npm test` and `npm run typecheck`.

## Sync exit codes

| Code | Meaning |
|---|---|
| 0 | Finished successfully. |
| 1 | Error: no response from the feed, an unexpected response, or invalid arguments. The watermark does not advance and the next run picks up from there. |
| 2 | The session expired or the site asks for a verification. Run `npm run sync -- <source> --login`. |
| 3 | Another sync is already running. |
| 130 | Interrupted with Ctrl+C. |

## Privacy

Each person runs the app on their own computer and logs in with their own account. The session, the database and the thumbnails stay in `data/`, which never goes into git. The server listens only on `127.0.0.1` and rejects requests from other hosts and other sites. Do not expose it to the network: it has no login of its own.

The fixtures in `tests/fixtures/` are real responses, anonymized: names, usernames, ids, texts and signed URLs replaced with sample values. If you add new fixtures, anonymize them before committing.

## What is in `data/` (do not share)

All of `data/` is outside git.

- `app.db`: the database with your posts and their embeddings.
- `media/`: the thumbnails.
- `.session/`: the Chromium profile with your Instagram and LinkedIn sessions. **It holds live cookies: do not share it or upload it anywhere.**
- `export/`: Instagram's official data export, if you downloaded it. It is personal data.
- `golden-queries.json`: your evaluation queries.

## Design

The full technical design is in [`docs/designs/bookmark-search.md`](docs/designs/bookmark-search.md).

## License

[MIT](LICENSE).
