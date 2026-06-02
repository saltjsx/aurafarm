# Aurafarm

A Discord bot that silently scans every message and ranks your **aura**. Each message is
sent to an LLM (via [OpenRouter](https://openrouter.ai), default model
`moonshotai/kimi-k2.6:free`) which decides whether it raised or lowered the author's aura
and by how much. Scores live in a [Turso](https://turso.tech) (libSQL) database, and every
change is logged to a `#aura-logs` channel.

[![Deploy on Railway](https://railway.com/button.svg)](https://railway.com/new/template?template=https://github.com/saltjsx/aurafarm)

## Features

- **Passive scanning** — judges **every** non-bot message, using the last 10 messages as context. Every message affects aura (never 0).
- **AI scoring** — the model returns a nonzero integer delta (no cap, positive or negative) plus a reason.
- **Custom rules** — admins use `/addrule` to add scoring guidance that's fed to the AI.
- **`/aura [user]`** — check your aura or someone else's.
- **`/leaderboard`** — top 10 aura farmers in the server.
- **`#aura-logs`** — auto-created channel with two persistent messages:
  - a **paginated log** embed that updates live as changes land (First / Newer / Older / Oldest buttons); history is stored in the DB, so pagination survives restarts.
  - a **live status panel** showing whether the bot is idle/processing, which messages are currently being scanned, the per-server queue depth, and how many workers are busy.
- **Robust under load** — messages are processed through a bounded-concurrency queue that never drops anything; if the AI call fails it retries then applies a small fallback so the message is still ranked. Board edits are coalesced to avoid rate limits.
- Aura, rules, the leaderboard, and logs are all **per-server**.

## Setup

1. **Install deps**
   ```bash
   pnpm install
   ```

2. **Create a Discord application**
   - In the [Developer Portal](https://discord.com/developers/applications): create an app,
     add a bot, copy the **token** and **application (client) ID**.
   - Under the bot settings, **enable the "Message Content Intent"** (required).
   - Invite the bot with the `bot` + `applications.commands` scopes and the
     **Send Messages**, **Embed Links**, and **Manage Channels** permissions.

3. **Create a Turso database**
   ```bash
   turso db create aurafarm
   turso db show --url aurafarm        # -> TURSO_DATABASE_URL
   turso db tokens create aurafarm     # -> TURSO_AUTH_TOKEN
   ```

4. **Configure env** — copy `.env.example` to `.env` and fill in every value.
   `AURAFARM_ADMIN_IDS` is a comma-separated list of user IDs allowed to run `/addrule`.

5. **Register slash commands** (run once, and again whenever command definitions change)
   ```bash
   pnpm run deploy
   ```

6. **Run**
   ```bash
   pnpm start
   ```

## Deploying to Railway

This repo is Railway-ready: `railway.json` pins the build (Nixpacks → `pnpm start`),
`engines.node` selects a compatible Node, and Turso is the persistent store so Railway's
ephemeral disk is fine.

1. Click the **Deploy on Railway** button above (or in Railway: **New Project → Deploy from
   GitHub repo → `saltjsx/aurafarm`**).
2. Open the service's **Variables** tab → **RAW Editor** and paste the block below in one
   shot, then fill in the values (this is the whole env in a single paste — no field-by-field):

   ```env
   DISCORD_TOKEN=
   DISCORD_CLIENT_ID=
   DISCORD_GUILD_ID=
   AURAFARM_ADMIN_IDS=
   TURSO_DATABASE_URL=
   TURSO_AUTH_TOKEN=
   OPENROUTER_API_KEY=
   OPENROUTER_MODEL=moonshotai/kimi-k2.6:free
   ```

3. Deploy. Slash commands register **automatically** — `railway.json` sets
   `preDeployCommand: "pnpm run deploy"`, which runs once before each deployment goes live
   (with your env vars available). Then the worker stays online and starts scanning. No manual
   step needed.

> Want a true one-click button that pre-fills the variable form for others? In Railway, open
> the deployed project → **Settings → Generate Template from Project**, mark the variables as
> required, publish, and replace the button link above with your published template URL.

## Notes / tuning

- Scanning every message hits the free model's rate limits under heavy traffic. Messages queue
  (bounded concurrency, see `MAX_CONCURRENT` in `src/scanner.js`) and drain over time — nothing is
  dropped, it just lags. On AI failure the bot retries (`AI_RETRIES`) then applies `FALLBACK_DELTA`
  so the message is still ranked.
- Board edits are coalesced to one per `REFRESH_INTERVAL_MS` (`src/logBoard.js`) to stay within
  Discord's edit rate limits.
- Only empty and bot messages are skipped; there's no other cost throttling.
