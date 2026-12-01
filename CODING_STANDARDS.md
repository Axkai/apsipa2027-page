# Coding Standards

Consulted during code review. Formatting is enforced by Prettier (`.prettierrc.json`) and ESLint (`eslint.config.mjs`).

## Imports & Modules
- Use `@/*` for `src/*` and `@payload-config` for `src/payload.config.ts`.
- Never hand-edit `src/payload-types.ts`; run `pnpm generate:types` after Payload schema changes.
- Run `pnpm generate:importmap` when adding or moving custom Payload admin components.

## Payload Blocks
- Place each page-builder block in `src/blocks/<BlockName>/` with `config.ts` (Payload schema) and `Component.tsx` (React renderer).
- Register new blocks in both `src/collections/Pages/index.ts` and `src/blocks/RenderBlocks.tsx`.

## Media & Storage
- Public `media` is served directly from Vercel Blob CDN (`disablePayloadAccessControl: true`). Read `docs/adr/0001-direct-vercel-blob-media-delivery.md` before changing media access, storage, or URL handling.
- Any consumer building absolute media URLs must preserve already-absolute `http://` / `https://` URLs.

## Git Commits
- Commit feature work on `dev` and merge into `main` via merge commits (`Merge branch 'dev'`).
- Write commit messages in present-tense 3rd-person singular (e.g., `Adds ...`, `Updates ...`, `Fixes ...`).
