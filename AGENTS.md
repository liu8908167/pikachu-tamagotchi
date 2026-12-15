# AGENTS.md — AI Architecture & Modification Guide

This file is the authoritative reference for any AI coding assistant (Antigravity, Claude Code, Codex, Cursor, Copilot, etc.) working on `liu8908167/pikachu-tamagotchi`.

---

## 1. Project Overview & Live Infrastructure

- **Product**: 2.5D Living Pikachu Tamagotchi web app for a **2-person couple** (boyfriend `partner_a` & girlfriend `partner_b`).
- **Frontend**: Zero-build static HTML/CSS/Vanilla JS hosted on **GitHub Pages** (`https://liu8908167.github.io/pikachu-tamagotchi/`).
  - Entry files: `index.html`, `styles.css`, `app.js`, `assets/*`.
  - Room layout & 2.5D anchor rules: see `ROOM_SPEC.md`.
- **Backend**: **Cloudflare Workers + Cloudflare D1 (SQLite)** — **free forever, zero sleep, never auto-deleted**.
  - Live Worker URL: `https://pikachu-tamagotchi-api.liu8908167.workers.dev`
  - Worker name: `pikachu-tamagotchi-api` (`backend/src/index.js`, `backend/wrangler.toml`)
  - D1 Database: `pikachu-tamagotchi-db` (Region: `APAC`, ID: `fbb49e55-20ea-4996-8051-6341daa5753e`)
  - Schema: `backend/schema.sql`
  - Unit tests: `backend/test/api.test.mjs` (`npm --prefix backend test`)
  - Auth: 2 private Bearer tokens stored ONLY as Cloudflare Secrets (`PARTNER_A_TOKEN`, `PARTNER_B_TOKEN`), backed up locally in gitignored `backend/.dev.vars`. **NEVER commit tokens or `.dev.vars`.**

---

## 2. Current Integration Status (Frontend vs Backend)

- **Backend**: Deployed, D1 initialized with **2 separate partner saves** (`room_partner_a` for `partner_a`, `room_partner_b` for `partner_b`, plus future-ready `pokemon_id`, `room_theme`, and `extra_data` columns) + shared couple presence/notes (`couple_notes`), secrets uploaded, live-verified.
- **Frontend**: Configured for **100% local-only persistence** (`localStorage` + `IndexedDB` dual mirror + `PIKA1:` export/import backup code modal via `#localSaveBtn`) so it runs cleanly inside restricted sandboxes like `muse.ai` with zero network errors. Weather still attempts free Open-Meteo for 彰化縣/雲林縣 and falls back gracefully to local Taiwan seasonal/day-night display when outbound `fetch` is blocked. (The optional Cloudflare Workers + D1 backend remains preserved in `backend/`.)

---

## 3. Frontend ↔ Backend Field Alignment

Exact mapping between `app.js` (`createDefaultState()`) and `backend/schema.sql`:

| Frontend `state` key (`app.js`) | Backend storage (`backend/schema.sql`) | Sync Mode |
| :--- | :--- | :--- |
| `energy`, `mood`, `hunger`, `hygiene`, `bond`, `level`, `coins` | `pet_rooms` numeric columns (same names) | Cloud synced |
| `weatherIdx` | `pet_rooms.weather_idx` | Cloud synced |
| `isSleeping`, `isSick`, `glitchMode` | `pet_rooms.is_sleeping`, `is_sick`, `glitch_mode` (`0`/`1`) | Cloud synced |
| `accessory`, `pendingEventId`, `outingEndAt`, `outingPlace` | `pet_rooms.accessory`, `pending_event_id`, `outing_end_at`, `outing_place` | Cloud synced |
| `ownedAccessories`, `inventory`, `messes`, `gifts`, `snacks`, `memories` | `pet_rooms` JSON TEXT columns (flexible — new item IDs need NO schema change) | Cloud synced |
| `lastTickAt`, `lastEventAt`, `lastMessAt` | `pet_rooms.last_tick_at`, `last_event_at`, `last_mess_at` | Cloud synced |
| `diary` | `care_logs` table (normalized with `actor_id`, `action_type`, `message`, `payload`, `created_at`) | Cloud synced |
| *(Couple interaction — new)* | `couple_notes` table (`sender_id`, `receiver_id`, `note_type`: `love_note`/`poke`/`gift`/`wish`, `content`, `emoji`, `is_read`) | Cloud synced |
| *(Partner presence — new)* | `couple_members` (`id`, `display_name`, `avatar_emoji`, `last_seen_at`) | Cloud synced |
| `soundEnabled`, `timeSpeed`, `createdAt`, `relaxedMigrated` | Not in DB | **Local device only** (`localStorage`) |

---

## 4. Backend API Contract (`backend/src/index.js`)

All endpoints except `/api/health` require header:
`Authorization: Bearer <PARTNER_A_TOKEN | PARTNER_B_TOKEN>`

| Method | Path | Purpose | Key Request / Response Details |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/health` | Public health check | `{ ok: true, service, storage: "cloudflare-d1" }` |
| `GET` | `/api/me` | Get caller & partner profile | `{ me, partner }` (includes `isOnline`: seen within 120s) |
| `PATCH` | `/api/me` | Update caller profile | Body `{ displayName?, avatarEmoji? }` |
| `POST` | `/api/heartbeat` | Lightweight polling & presence | Updates `last_seen_at`; returns `{ now, roomVersion, roomUpdatedBy, roomUpdatedAt, unreadNotes, partner }` |
| `GET` | `/api/room` | Load caller's OWN room save | `{ room, partnerRoom, members, meId, logs, notes }` (reads `room_partner_a` or `room_partner_b` automatically) |
| `PUT` | `/api/room` | Save caller's OWN room | Body `{ expectedVersion, state, petName?, pokemonId?, roomTheme?, force?, careLog? }`. Returns `200 { ok, room }` or `409 { code: "VERSION_CONFLICT", latest }`. |
| `GET` | `/api/partner/room` | Peek partner's room (read-only) | `{ partner, room }` (lets you see partner's Pikachu status without modifying their save) |
| `GET / POST` | `/api/logs` | Shared care diary | `POST` body `{ actionType, message, payload? }` |
| `GET / POST` | `/api/notes` | Couple notes / pokes / gifts | `POST` body `{ noteType, content, emoji? }` |
| `PATCH` | `/api/notes/:id/read` | Mark partner's note read | Only marks notes where `receiver_id === caller` |

### Concurrency Rule for Frontend Integration
Always send `expectedVersion` on `PUT /api/room`. On `409 VERSION_CONFLICT`, read `latest` from the response, merge or adopt the server's newer state, update local `roomVersion = latest.version`, and retry only if needed. Poll `POST /api/heartbeat` (e.g. every 10–15s while tab is visible); if `roomVersion > localVersion`, call `GET /api/room` to pull partner's changes live.

---

## 5. How to Modify or Extend This Project Safely

### A. Changes that need NO backend modification
- Visual/UI tweaks, new Pikachu sprites (`assets/pika-*.png` — remember to bump `?v=` query strings in `app.js` & `index.html`).
- New foods, accessories, memories, or dropped snacks (already stored in flexible JSON columns in `pet_rooms`).
- New care log messages or couple note text/emojis.

### B. How to extend the Backend (New Columns, Tables, or Endpoints)
1. **Never edit `schema.sql` destructively** (no `DROP TABLE`). Add a new idempotent migration file under `backend/migrations/00X_description.sql` (using `ALTER TABLE ... ADD COLUMN ...` or `CREATE TABLE IF NOT EXISTS ...`) AND keep `backend/schema.sql` up to date for fresh installs.
2. Apply migration to remote D1:
   ```powershell
   npx --prefix backend wrangler d1 execute pikachu-tamagotchi-db --remote --yes --file=backend/migrations/00X_description.sql --config=backend/wrangler.toml
   ```
3. Update `backend/src/index.js` (`serializeRoomRow`, `handlePutRoom`, and new route handlers).
4. Update & run unit tests (must pass before deploying):
   ```powershell
   npm --prefix backend test
   ```
5. Deploy updated Worker (~3 seconds, zero downtime):
   ```powershell
   npm --prefix backend run deploy
   ```
6. Verify live: `GET https://pikachu-tamagotchi-api.liu8908167.workers.dev/api/health`.

### C. Hard Guardrails for All Agents
- **Security**: NEVER commit `backend/.dev.vars`, OAuth codes, or token values to Git or echo secrets into logs.
- **2.5D Room Integrity**: Do not shift `assets/room-empty.jpg` geometry or break `.bed-quilt-fg-occlusion` / `.table-fg-occlusion` z-index layering (`scene-base: 1`, `pikachu depth-back: 4`, `bed-quilt-fg-occlusion: 5`, `table-fg-occlusion: 6`, `pikachu depth-front: 7`).
- **Character Style**: Pikachu uses the cheeky/smug half-lidded plush Santa-hat style (`assets/pika-*.png`), and sleeps tucked under the bed quilt at `BED_TUCK (71.5%, 48.6%)` via `BED_ENTRY (61%, 58.5%)`.
