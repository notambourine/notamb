# CLAUDE.md

## Commands

- `npm test` — build, then `node --test` against `dist/variants.json` (build is inlined in the script; pretest lifecycle hooks don't fire reliably here)
- `npm run build` — slice `src/notamb.ts` into `dist/` (site + variants.json)
- `npm run lint` — oxlint (`.oxlintrc.json`)
- `npm run typecheck` — tsc over `src/notamb.ts`; the build only strips types
- `npm run dev` — build + `wrangler dev` (use `run_in_background: true`)
- `npm run deploy` — build + deploy to Cloudflare Workers

## Architecture

- `src/notamb.ts` is the **single canonical source**. `scripts/build.mjs` slices its `// #region` blocks into every copy-paste variant — never hand-edit generated output, and keep region markers intact when editing.
- Comments and types inside `src/notamb.ts` regions ship verbatim in user-facing snippets. Write them for the person pasting the code, not for this repo.
- Variant keys are `format.lang.hook|plain.trackers.min|pretty` — `scripts/build.mjs` and `src/site/main.js` must derive them identically (canonical tracker order: ga4, umami, umami-shopify, shopify-cart).
- Excluded combos by design: inline+ts, inline+hook, ts+minified.
- `dist/variants.json` is `{ version, variants }`. The version comes from `package.json` and is stamped into every snippet header — bumping `package.json` is the whole release.
- The worker is assets-only (`wrangler.jsonc`, no `main`); `dist/` is gitignored and rebuilt on deploy.
- Live site: [notamb.notambourine.com](https://notamb.notambourine.com).
- Tests run against the *generated* variants, not the source — what users paste is what's tested.

## Ecosystem

Sister repo `../umami-shopify` (same workspace): its custom pixel subscribes to `umami:ab` publishes, which `notamb`'s umami-shopify emitter produces. Its README references `window.notamb('hero')` — keep the API compatible (returns 0-based int, sticky, one exposure per window).

## Brand

`NoTambourine` in prose/headers, `notambourine` in slugs/URLs, `NoTambourine LLC` only in LICENSE. Never `Notambourine`.

Site styling comes from `@notambourine/brand-kit`, pinned exact; the build copies its CSS, fonts, and logo into `dist/brand/`. Read `node_modules/@notambourine/brand-kit/SKILL.md` before changing design or public copy, not the `nt-brand` plugin copy, which can lag the pinned version. `src/site/style.css` is page layout only: use the kit's classes and semantic tokens, never a hardcoded color or font, and fix a brand problem in the kit.
