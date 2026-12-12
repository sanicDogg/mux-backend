# mux-backend

> **Ultra-lightweight Hono API & telemetry hub for Mux Android.**

The server backbone of the Mux ecosystem — powering a self-hosted alternative to **KDE Connect** and **Link to Windows**. Designed to run cleanly on any VPS, home lab, or Raspberry Pi, handling real-time notification streaming, device telemetry, shared clipboard sync, and file transfers with minimal resource footprint.

## Features

* **Lightweight API & Live Stream:** Powered by Hono on Node.js 22+ with real-time delivery to the web dashboard.
* **Full Ecosystem Sync:** Stores and routes Android notifications, device state snapshots, two-way shared clipboard entries, and shared files.
* **Type-Safe Persistence:** Managed via Drizzle ORM with clean schema migrations.
* **Modern Tooling:** Built with native TypeScript 7 (`tsgo`) and bundled via `tsup`.
* **Self-Hosted First:** Zero third-party cloud dependencies; all device data stays on your own server.

## API Endpoints

The server runs on port `3000` by default and exposes the following route groups:

| Route Group | Purpose |
| :--- | :--- |
| `/api/pushes` | Receive incoming notification webhooks from Mux Android and query push history |
| `/api/device-state` | Receive and query device telemetry snapshots (battery, network, Bluetooth, volume, vpn and so on) |
| `/api/shared-text` | Two-way shared clipboard / text snippet sync between desktop and Android |
| `/api/files` | Upload, list, and download shared files |
| `/api/events` | Real-time SSE / event stream for `mux-frontend` |

> **Tip:** In the **[Mux](https://github.com)** Android app, open **Settings** and point your webhook endpoints to `http://<your-server>:3000/api/pushes` and `http://<your-server>:3000/api/device-state`.

## Tech Stack

Node.js 22+ · Hono (`@hono/node-server`) · Drizzle ORM · TypeScript 7.0 · `tsup`

## Quick Start

```bash
# Clone & install
git clone https://github.com/sanicDogg/mux-backend
cd mux-backend
npm install

# Configure environment variables (database, port, auth token)
cp .env.example .env

# Push database schema
npm run db:push

# Run in development mode
npm run dev
```

### Production Build

```bash
npm run build && npm start
```

## Ecosystem

* **[Mux](https://github.com/sanicDogg/Mux)** — Android client
* **[mux-backend](https://github.com/sanicDogg/mux-backend)** — Reference Hono API server
* **[mux-frontend](https://github.com/sanicDogg/mux-frontend)** — Svelte 5 web dashboard

## License

MIT
