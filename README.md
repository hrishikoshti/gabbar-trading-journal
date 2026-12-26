# SEPA Quest — Local Edition

A fully self-hosted version of your trading journal. No Claude, no cloud
account, no browser dependency — just Node.js and a SQLite file sitting on
your own machine. Stop the server and nothing is running or reachable
anywhere.

## What's inside

```
sepa-quest-journal/
├── package.json      the project's dependency list
├── server.js          the "backend" — a small Express server + SQLite
├── public/
│   └── index.html      the "frontend" — the whole app UI, unchanged
├── data/               created automatically on first run
│   └── journal.db       your real database — back this file up
└── README.md           this file
```

Two files, exactly as you asked for: **server.js** is the backend,
**public/index.html** is the frontend. The frontend never touches the
database directly — it talks to the backend over `http://localhost:3000`,
and the backend is the only thing that reads/writes `data/journal.db`.

## Step 1 — Install Node.js (one-time)

1. Go to **https://nodejs.org** and download the **LTS** version (currently
   Node 22.x). Run the installer, accept the defaults.
2. Confirm it worked — open a terminal (or VS Code's terminal, see Step 2)
   and run:
   ```
   node -v
   npm -v
   ```
   You should see version numbers, not "command not found."

## Step 2 — Open the project in VS Code

1. Unzip the project folder you received wherever you want it to live
   permanently (e.g. `Documents/sepa-quest-journal`).
2. In VS Code: **File → Open Folder…** and select that folder.
3. Open the integrated terminal: **Terminal → New Terminal**
   (or `` Ctrl+` ``).

## Step 3 — Install dependencies (one-time per machine)

In the VS Code terminal, inside the project folder:

```bash
npm install
```

This downloads Express, better-sqlite3, and Chart.js into a `node_modules`
folder (not tracked by git, not something you edit). Takes under a minute.

## Step 4 — Run it

```bash
npm start
```

You'll see:

```
SEPA QUEST — local journal server running
----------------------------------------------
Open:     http://localhost:3000
Database: .../data/journal.db
Press Ctrl+C to stop.
```

Open **http://localhost:3000** in any browser on this machine. That's it —
the whole app, working exactly as before, now backed by a real database
file instead of that browser's storage.

To stop it: go back to the terminal and press `Ctrl+C`. To use it again
later, just run `npm start` again from the project folder.

*(Optional, for convenience while you're actively tweaking things: `npm run dev`
auto-restarts the server whenever you save a file — not needed for daily use.)*

## Bringing in your old data (from the Claude-hosted version)

Your old data lives in that browser's `localStorage` and doesn't transfer
automatically. To move it over, **before you stop using the old page**:

1. Open the old page, open DevTools (`F12` or right-click → Inspect),
   go to the **Console** tab.
2. Run this and press Enter:
   ```js
   copy(localStorage.getItem('mario_trading_journal_state_v1'))
   ```
   This copies your entire save file to your clipboard.
3. Paste it into a plain text file and save it as `my-old-save.json`.
4. In the new local app, click **📥 IMPORT SAVE**, choose that file, and
   confirm. Your Discipline Score, Coin Vault, Active Worlds, and full
   History carry over exactly as they were.

## Backups

Two independent ways to protect your data — use both:

- **The database file itself** (`data/journal.db`) — copy this file
  anywhere (another drive, cloud storage, etc.) whenever you like. It's
  the literal source of truth.
- **💾 EXPORT BACKUP** button in the app — downloads a portable `.json`
  snapshot you can keep separately and re-load with **📥 IMPORT SAVE** on
  any future copy of this app, on any machine.

## Using it on another device

This server only listens on your own machine by default. To use it from
your phone or another computer on the same Wi-Fi, you'd need to either:
- run the server on a machine that's always on and open it up on your
  local network, or
- eventually deploy it to a small always-on host of your choosing.

You said availability-everywhere isn't a priority right now, so this is
left as-is — ask any time if you want to explore that later.

## If something changes down the line

Adding fields, new tabs, new metrics — all still safe the same way it
always was: `server.js` and the database schema are additive by design
(`normalizeState()` fills in sensible defaults for anything missing), so
future updates won't require wiping `data/journal.db`.
