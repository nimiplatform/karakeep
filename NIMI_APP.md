# Karakeep — Real Karakeep Bookmark & Read-It-Later Companion

Karakeep for Nimi Desktop is a **Real Karakeep Companion** that connects directly to your own self-hosted Karakeep (formerly Hoarder) instance (`http://` on LAN/loopback or `https://` over the internet) via the official Karakeep REST API (`/api/v1/*`) using Bearer API Key authentication. It does not bundle a Next.js server, Meilisearch index, or headless Chrome crawler worker stack, and it ships zero fake demo bookmarks; every bookmark, list, tag, search result, archived screenshot, and note comes live from your own Karakeep server.

## First Steps

1. **Create an API Key in Your Karakeep Server** — Sign in to your self-hosted Karakeep web UI, open **Settings → API Keys**, and generate a Bearer API key.
2. **Connect to Your Karakeep Server** — Enter your Karakeep server URL (for example, `http://192.168.1.50:3000` or `https://karakeep.example.com`) and paste your API key. Click **Test Connection** to verify your identity against `GET /api/v1/users/me`, then click **Connect & Save**.
3. **Browse, Search, Capture & Read Live Bookmarks** — Filter across **All Bookmarks**, **Favourites**, **Archived**, your real **Lists** (`GET /api/v1/lists`, `GET /api/v1/lists/{listId}/bookmarks`), and **Tags** (`GET /api/v1/tags`, `GET /api/v1/tags/{tagId}/bookmarks`), run server-side full-text search (`GET /api/v1/bookmarks/search?q=...`), capture real links or text notes directly to your server (`POST /api/v1/bookmarks`), and inspect archived reader content, proxied screenshots (`/api/v1/assets/{assetId}`), and editable titles, notes, favourite, and archive flags (`PATCH /api/v1/bookmarks/{bookmarkId}`).
4. **Switch or Disconnect Anytime** — Click **Switch Server** or **Disconnect** in the sidebar to delete the saved server profile and immediately revoke the proxy origin allowlist.

## On-Demand Reading Digest Copilot (`Alt+K`)

Press **`Alt+K`** or click **Reading Digest** while connected to open the on-demand Nimi AI assistant powered by the required `digest` (`text.generate`) model slot:

- **Article Executive Summary** — Distills the active bookmark's live Karakeep title, archived content, summary, tags, and personal notes into a crisp executive brief and key takeaways.
- **Cross-Bookmark Synthesis** — Synthesizes themes, comparisons, and actionable insights across selected real bookmarks from your connected Karakeep server (or the currently loaded view).
- **Tags & Note Suggestions** — Proposes concise tags and a structured study note grounded strictly in the active bookmark's live Karakeep payload, with an optional one-click **Save to Bookmark Note** action that writes `[AI Reading Digest]` back to your server via `PATCH /api/v1/bookmarks/{bookmarkId}`.

If Nimi Runtime is not connected or `digest` is not configured yet, triggering Reading Digest Copilot guides you to Nimi Center while keeping your Karakeep server connection and reading workflow completely unaffected.

## Cross-App Bookmark Integration

When connected to Nimi Runtime, Karakeep Companion registers `io.github.nimiplatform.karakeep.bookmarks.v1` backed live by your connected Karakeep server:

- `bookmarks.list` (`read`) — Lists bookmarks from your connected Karakeep server with optional `archived`, `favourited`, `listId`, `tagId`, `sortOrder`, `limit`, and `cursor` filters.
- `bookmarks.search` (`read`) — Searches your connected Karakeep server via `GET /api/v1/bookmarks/search?q=...`.
- `bookmarks.save_link` (`write`) — Saves a validated `http://` or `https://` URL (with optional `title`, `note`, `favourited`, `archived`) directly into your connected Karakeep server via `POST /api/v1/bookmarks`.

All operations fail closed when no Karakeep server is connected or when inputs or URLs are invalid.

## Data Handling, Network & Storage

- **Direct Server Traffic via Scoped Main-Process Proxy** — All Karakeep API calls and archived asset fetches pass through an Electron main-process proxy restricted strictly to your selected Karakeep server origin, base path, and active connection session. The Bearer API key is injected solely in the main process (client-supplied `Authorization`, `Cookie`, and `x-api-key` headers are never forwarded) and never exposed to renderer storage. Unconfigured hosts, cloud metadata endpoints, path traversal, and cross-origin redirects carrying request bodies (`307`/`308` POST/PATCH) are rejected (`403`, zero bytes forwarded), and credential headers (`Authorization`, `Cookie`, `x-api-key`) and credential query parameters are stripped on any bodyless cross-origin redirect.
- **Local App Storage** — Connection settings and the proxy origin allowlist are stored atomically (`0600` permissions on POSIX) under your Nimi Host Electron `userData` directory in `karakeep-companion/connection.json` (Bearer API key encrypted with Electron `safeStorage`; never persisted to disk in plaintext—when OS encryption is unavailable, the API key stays in session-only memory and requires reconnecting on next launch, and any legacy plaintext keys are purged on load or disconnect) and `karakeep-companion/proxy-allowlist.json`.
- **Zero Telemetry** — Karakeep Companion collects no analytics or crash telemetry. Only explicit, user-triggered Reading Digest Copilot prompts send grounded bookmark context to your configured Nimi Runtime `digest` model.

## Limitations

- This app is a native desktop companion client and **does not bundle the Karakeep server, database, Meilisearch, or crawler worker stack**; you must run or have access to an existing Karakeep (Hoarder) server with an API key.
- Crawling, full-page archiving, and screenshot capture are performed by your self-hosted Karakeep server asynchronously after `POST /api/v1/bookmarks`.
- Always review AI-generated summaries, syntheses, and suggested notes before saving or relying on them.

## Help & Upstream Project

- Karakeep Nimi Companion issues: [Nimi Issues](https://github.com/nimiplatform/nimi/issues)
- Upstream Karakeep project (AGPL-3.0 License): https://github.com/karakeep-app/karakeep
- Official Karakeep API documentation: https://docs.karakeep.app/api/karakeep-api
