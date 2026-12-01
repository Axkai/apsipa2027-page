# Project Instructions

## Gotchas & Invariants
- **Generated files**: Never hand-edit `src/payload-types.ts` (run `pnpm generate:types` after schema changes) and run `pnpm generate:importmap` when adding custom admin components.
- **Windows / Turbopack**: Keep `sassOptions.loadPaths` in `next.config.ts` intact (workaround for Payload UI SCSS resolution on Windows).
- **Testing env**: `vitest.setup.ts` and `playwright.config.ts` load `.env` (not `.env.local`). Use `pnpm test:unit` for DB-free Vitest suites; `pnpm test:int` and `pnpm test:e2e` require `.env` (`DATABASE_URL`, `PAYLOAD_SECRET`, and matching `BLOB_READ_WRITE_TOKEN` when testing Blob media).
- **Build side effect**: `pnpm build` automatically runs `postbuild` sitemap generation (`next-sitemap`).

## Context Pointers
- **Code review & conventions**: Read `CODING_STANDARDS.md` when reviewing diffs or adding new blocks, routes, or commits.
- **Media / storage architecture**: Read `docs/adr/0001-direct-vercel-blob-media-delivery.md` before changing `media` access control, storage plugins, or media URL construction.
- **Issue tracker**: Local markdown specs and tickets live under `.scratch/<feature-slug>/`. Read `docs/agents/issue-tracker.md` when creating, claiming, or resolving tickets.
- **Triage labels**: Read `docs/agents/triage-labels.md` when applying triage states.
- **Domain docs**: Single-context layout (`GLOSSARY.md` and `docs/adr/`). Read `docs/agents/domain.md` when updating terminology or ADRs.
