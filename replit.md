# Workspace

## Overview

MM2 Value Discord Bot — `artifacts/api-server` runs both an Express HTTP API and a Discord.js bot in one Node process. The bot answers MM2 (Roblox Murder Mystery 2) value, demand and trade-calculator queries with the `.` command prefix.

## Discord Bot

- Token: `DISCORD_BOT_TOKEN` secret (set via Replit Secrets).
- Required Discord intents: `Guilds`, `GuildMessages`, `MessageContent` (must be enabled in the Discord Developer Portal).
- Commands: `.help`, `.value <item>`, `.demand <item>`, `.calc <a + b> vs <c + d>`, `.search <query>`, `.list <tier>`, `.tiers`.
- Data lives in `artifacts/api-server/src/data/mm2-values.json` (curated) — edit this file and restart the workflow to update values. `lib/values.ts` also exposes `refreshFromUrl()` for future remote loading.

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
