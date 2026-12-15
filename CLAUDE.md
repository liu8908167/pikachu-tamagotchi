# CLAUDE.md

Read and follow [AGENTS.md](./AGENTS.md) as the primary architecture, frontend↔backend field mapping, API contract, and safe modification/deployment guide for this repository.

Quick reminders:
- Frontend: Static GitHub Pages (`index.html`, `styles.css`, `app.js`, `assets/*`).
- Live Backend: Cloudflare Workers + D1 APAC (`https://pikachu-tamagotchi-api.liu8908167.workers.dev`, source in `backend/`).
- Run `npm --prefix backend test` before `npm --prefix backend run deploy`.
- Never commit `backend/.dev.vars` or any secret tokens.
