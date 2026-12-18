# Karakeep (Nimi App Adaptation)

Local-first bookmark, read-it-later, notes, code/design snippets, and reading highlights library adapted from [karakeep-app/karakeep](https://github.com/karakeep-app/karakeep) for Nimi (`managed-web` + `web`).

## Upstream Attribution & Baseline

- **Upstream repository**: https://github.com/karakeep-app/karakeep
- **Baseline release / commit**: `v0.36.0` (`27bf814`)
- **Upstream owner & license**: [Localhost Labs Ltd](https://localhostlabs.co.uk) and Karakeep contributors, licensed under **AGPL-3.0** (preserved in [`LICENSE`](./LICENSE)).
- **Adaptation notes**: Pruned the upstream Next.js / SQLite / Playwright crawler / Docker monorepo server stack into a fast, zero-login-wall, local-first Vite + React + TypeScript Nimi app while preserving Karakeep's iconic minimalist masonry bookmark UX, reader & colored highlighter drawer, lists, clickable tag cloud, Netscape Bookmark HTML import/export, Markdown highlights export, on-demand Nimi AI Knowledge Curator (`curator` slot), and cross-app `integration.provide` (`io.github.nimiplatform.karakeep.bookmarks.v1`).

## Development

```bash
pnpm install
pnpm run sync
pnpm run dev:web        # http://127.0.0.1:4468
pnpm run typecheck
pnpm run test:app
pnpm run build
pnpm run build:web
pnpm run check
pnpm run pack
```

## License

AGPL-3.0 — see [`LICENSE`](./LICENSE).
