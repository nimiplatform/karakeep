> **Independent Nimi adaptation** of [karakeep-app/karakeep](https://github.com/karakeep-app/karakeep)
>
> Nimi maintains this unofficial fork. No upstream endorsement is implied. [Report issues with this version to Nimi](https://github.com/nimiplatform/nimi/issues).
>
> Upstream maintainers are welcome to take over the integration. We honor requests to remove it even when the license allows continued use. [Adaptation policy](https://github.com/nimiplatform/nimi/blob/main/OPEN_SOURCE_ADAPTATIONS.md) · [ecosystem@nimi.ai](mailto:ecosystem@nimi.ai)

# Karakeep — Real Karakeep Bookmark & Read-It-Later Companion (Nimi Native Desktop App)

Real **Karakeep (Hoarder) Bookmark & Read-It-Later Companion** (`native` Electron carrier) adapted for Nimi Desktop (AGPL-3.0 License). Connects directly to your own self-hosted Karakeep server (`http://` on LAN/loopback or `https://` remote) via the official Karakeep REST API (`/api/v1/*`, Bearer API Key authentication) through a scoped main-process proxy. No bundled Next.js/Meilisearch/headless-Chrome worker stack and zero fake/mock catalog data.

## Features

- **Real Karakeep v1 REST API Companion**: Connect via Server URL + Bearer API Key (`GET /api/v1/users/me`), browse live Bookmarks (`GET /api/v1/bookmarks`), full-text Search (`GET /api/v1/bookmarks/search?q=...`), Bookmark Detail & Reader Content (`GET /api/v1/bookmarks/{bookmarkId}`), Lists (`GET /api/v1/lists`, `GET /api/v1/lists/{listId}/bookmarks`), Tags (`GET /api/v1/tags`, `GET /api/v1/tags/{tagId}/bookmarks`), proxied archived screenshots/images (`GET /api/v1/assets/{assetId}`), Save Link/Note (`POST /api/v1/bookmarks`), and Update Title/Note/Archived/Favourited (`PATCH /api/v1/bookmarks/{bookmarkId}`).
- **Scoped Main-Process Proxy Security**: Strictly allows only the user-configured Karakeep server origin, injects `Authorization: Bearer <apiKey>` in the Electron main process, blocks cloud metadata hosts and unconfigured origins (`403`), fails closed (`403`, 0 bytes forwarded) on any cross-origin redirect carrying a request body, and strips `Authorization`/`Cookie` headers on any bodyless cross-origin redirect.
- **On-Demand Reading Digest Copilot (`Alt+K`, `digest` slot)**: Grounded executive article summaries, cross-bookmark topic synthesis across selected real bookmarks, and tag/note suggestions with optional one-click save back to bookmark note via `PATCH /api/v1/bookmarks/{bookmarkId}`.
- **Cross-App Bookmark Integration (`io.github.nimiplatform.karakeep.bookmarks.v1`)**: Exposes live Karakeep-server-backed operations (`bookmarks.list`, `bookmarks.search`, `bookmarks.save_link`), failing closed when disconnected or given invalid inputs/URLs.

## Upstream Attribution & Baseline

- **Upstream repository**: https://github.com/karakeep-app/karakeep
- **Baseline release / commit**: `v0.36.0` (`27bf814`)
- **Upstream owner & license**: [Localhost Labs Ltd](https://localhostlabs.co.uk) and Karakeep contributors, licensed under **AGPL-3.0** (preserved in [`LICENSE`](./LICENSE)).

## Development

```bash
pnpm install
pnpm run typecheck
pnpm run test:app
pnpm run build
pnpm run build:electron
pnpm exec nimi-app check
```

## License

AGPL-3.0 — see [`LICENSE`](./LICENSE).
