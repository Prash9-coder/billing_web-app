# Kalyani Kirana & General Store — Billing POS & Scanner (Vite + React JSX + 2-Device Sync PWA)

Fast, rush-hour-ready billing website & installable web app (PWA — no Play Store required) built with **Vite + React (`.jsx`)** on the frontend and an optional lightweight **Node.js + Express + WebSocket + SQLite** sync backend for 2-device live counter syncing.

## Architecture Overview
- **Frontend (`src/**/*.jsx`, `src/**/*.js`) — Vite Engine**:
  - Built and served via **Vite** (`vite.config.js`) with `@vitejs/plugin-react`, Tailwind CSS, `vite-plugin-pwa`, and offline `IndexedDB` (`Dexie`).
- **Backend (`server/index.js`, `server/db.js`) — Optional 2-Device Live Sync**:
  - Lightweight Express + WebSocket (`ws`) + built-in `node:sqlite` server used so 2 devices sharing the same **Shop Code** sync stock, bills, pending UPI payments, and Khata live.
  - Or run Vite frontend standalone (`npm run dev:client` / Vercel) and connect **Supabase Cloud** (`supabase/schema.sql`) in Setup!

## Run Locally
```bash
npm install
npm run dev
```
- Vite Frontend: `http://localhost:5173`
- Sync Backend: `http://localhost:3001`

### Production Build & Start
```bash
npm run build
npm start
```
Then open `http://localhost:3001`.

## Verify
```bash
npm test
npm run build
```
