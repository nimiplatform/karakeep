# Karakeep

Save links, articles, quick notes, code and design snippets, and colored reading highlights in a fast, private, local-first bookmark library—with on-demand AI auto-tagging, summarization, and grounded library Q&A.

## What you can do today

- **Capture anything in seconds**: Use the built-in quick-capture card at the top of your library to save web articles (with URL, title, excerpt, tags, and list), quick notes, syntax-tinted code or design snippets, or standalone reading highlights.
- **Browse your way**: Switch between Karakeep's signature **Masonry Grid** and dense **List View**, filter by **Home**, **Favourites**, **Highlights**, **Tags**, **Archive**, or custom emoji **Lists**, and search instantly across titles, domains, summaries, notes, tags, and highlight passages.
- **Read & highlight without distractions**: Click any card to open the **Reader & Highlighter Drawer**, inspect the saved excerpt and summary, edit your personal notes, manage tags and lists, and capture colored **Highlight Passages** (yellow, green, blue, or pink) with optional annotations.
- **Import & export in open formats**: Import standard browser **Netscape Bookmark HTML** files (`bookmarks.html`) preserving folder lists and tags, export your library back to Netscape HTML, export all reading highlights as clean **Markdown**, or back up and restore your full workspace as **JSON**.
- **Use the AI Knowledge Curator on demand**:
  - **Smart Auto-Tag, Summarize & Clip**: Paste any raw article text, URL with notes, or research excerpt to generate a structured bookmark card with a clean title, 2-sentence TL;DR summary, 3–5 canonical tags, key takeaway highlights, and a suggested list—then save to your library in one click.
  - **Library Topic Synthesis & Q&A**: Ask a question across your saved bookmarks and highlights to receive an answer grounded in your actual vault items with clickable inline citations.
- **Share knowledge across Nimi apps**: When connected in Nimi, Karakeep passively provides `Karakeep · Bookmarks & Highlights` (`bookmarks.search` and `bookmarks.list_highlights`) so other permitted Nimi apps can search your saved bookmarks and read your highlights.

## Setup and sign-in

- No sign-in or Nimi PC connection is required to capture, search, organize, read, highlight, or import/export bookmarks. Karakeep starts with 12 curated starter items across 4 lists so you can explore immediately.
- Connecting to Nimi PC is requested only on demand when you run **Smart Auto-Tag, Summarize & Clip** or **Library Topic Synthesis & Q&A** inside the **AI Knowledge Curator** drawer (`curator` text slot). Model selection lives inside Nimi Center (accessible via the model pill inside the AI Curator drawer), and cross-app integration permissions are managed in Nimi Home Integrations.

## Data and storage

- All bookmarks, notes, snippets, highlights, custom lists, tags, and view preferences are stored locally in your browser's `localStorage` so your library works offline and stays on your device.
- No self-hosted server, external database, crawler daemon, telemetry, or third-party account is required.
- When you use the AI Knowledge Curator, only the pasted clip text or the relevant matching excerpts from your library for your Q&A query are sent through your chosen Nimi Runtime model.

## Limits and help

- Because Karakeep runs fully local-first in the browser without a server-side crawler, saving a URL does not fetch remote web pages automatically; paste the excerpt or full article text when you want offline reader view, highlighting, or AI summarization.
- Always review AI-generated titles, summaries, tags, highlights, and synthesized answers before relying on them.
- Adapted from the AGPL-3.0-licensed [Karakeep](https://github.com/karakeep-app/karakeep) project by Localhost Labs Ltd and contributors. Report Nimi adaptation issues at [nimiplatform/karakeep](https://github.com/nimiplatform/karakeep/issues).
