# Workspace

## Overview

MM2 Value Discord Bot — `artifacts/api-server` runs both an Express HTTP API and a Discord.js bot in one Node process. The bot answers MM2 (Roblox Murder Mystery 2) value, demand and trade-calculator queries with the `.` command prefix.

## Discord Bot

- Token: `DISCORD_BOT_TOKEN` secret (set via Replit Secrets).
- Required Discord intents: `Guilds`, `GuildMessages`, `MessageContent` (must be enabled in the Discord Developer Portal).
- Commands: `.help`, `.value <item>`, `.demand <item>`, `.calc <items>` (sum) / `.calc <a + b> vs <c + d>` (compare), `.search <query>`, `.list [tier]` (interactive: dropdown + paging + search modal), `.tiers`, `.refresh` (admin), `.status` (admin).
- Tier-prefix abbreviations on lookups: `c seer` → "Chroma Seer" (also `ch`, `chr`, `chrom`; same for `v`/vintage, `a`/ancient, `u`/unique, `g`/godly).
- `.refresh` and `.status` require Discord `Administrator` permission.
- **Live data**: `lib/scraper.ts` scrapes 12 categories from `https://supremevalues.com/mm2/<slug>` (chromas, ancients, vintages, godlies, uniques, sets, legendaries, rares, uncommons, commons, pets, misc) — ~506 items including value, demand, stability, origin, last change, image URL, and aliases. Initial scrape runs on bot startup; auto-refresh every 4 hours; `.refresh` command for on-demand reload (5-min cooldown).
- **Gun vs Knife typing**: supremevalues doesn't expose this, so `lib/fandom-types.ts` fetches `Category:Guns` and `Category:Knives` from `murder-mystery-2.fandom.com` (MediaWiki API) and caches the lists in `data/fandom-types.json` (7-day TTL). The scraper consults this lookup first, falling back to a name-suffix heuristic for unknown items.
- **Image enrichment**: `lib/fandom-images.ts` backfills any item missing an image (notably sets — supremevalues only has component images) by querying `prop=pageimages` on the MM2 fandom wiki in batches of 50 with normalize/redirect resolution. For sets, we also try the base name without the " Set" suffix. Results (including misses) are cached in `data/fandom-images.json` so repeat scrapes don't re-query.
- **Set components**: parsed from supremevalues "Contains - X, Y" row data and shown in an `Includes` embed field.
- **Smart search**: `findItem` and `suggestItems` in `lib/values.ts` apply (1) tier-prefix expansion (`c seer` → "Chroma Seer", plus l/r/un/com/p prefixes), (2) common-typo correction (`legenday` → "legendary", `plazma` → "plasma", etc.), (3) repeated-character collapsing, (4) filler-word stripping (`set`, `knife`, `gun`, `the`...), (5) shortest-substring preference, and (6) fuzzy fallback with length-adapted thresholds. When `.value` doesn't find a match, the not-found embed shows up to 5 "Did you mean…" suggestions.
- **Fallback**: `src/data/mm2-values.json` (~80 curated items) used only if a scrape returns 0 items.
- Item search uses both display names and supremevalues' `data-aliases` for fuzzy matching.

## HTTP API (mounted at `/api`)

- `GET /api/healthz` — health check
- `GET /api/values` — full dataset
- `GET /api/values/search?q=<query>` — fuzzy search
- `GET /api/values/tier/:tier` — items in a tier
- `GET /api/values/:name` — single item by name (fuzzy)

## Stack

- **Monorepo tool**: pnpm workspaces
- **Node.js version**: 24
- **Package manager**: pnpm
- **TypeScript version**: 5.9
- **API framework**: Express 5
- **Database**: PostgreSQL + Drizzle ORM
- **Validation**: Zod (`zod/v4`), `drizzle-zod`
- **API codegen**: Orval (from OpenAPI spec)
- **Build**: esbuild (CJS bundle)

## Key Commands

- `pnpm run typecheck` — full typecheck across all packages
- `pnpm run build` — typecheck + build all packages
- `pnpm --filter @workspace/api-spec run codegen` — regenerate API hooks and Zod schemas from OpenAPI spec
- `pnpm --filter @workspace/db run push` — push DB schema changes (dev only)
- `pnpm --filter @workspace/api-server run dev` — run API server locally

See the `pnpm-workspace` skill for workspace structure, TypeScript setup, and package details.
