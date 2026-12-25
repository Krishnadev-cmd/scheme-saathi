<div align="center">

<img src="src/app/icon.svg" alt="" width="72" height="72">

# Scheme Saathi

**Find the government schemes your family can claim, in a two-minute chat.**

A Telegram and WhatsApp bot that asks a few simple questions, matches people in India<br>
to schemes they may be eligible for, and alerts them before applications close.

**English · हिन्दी · മലയാളം**

![Next.js 16](https://img.shields.io/badge/Next.js-16-000000?logo=nextdotjs&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white)
![Supabase](https://img.shields.io/badge/Supabase-Postgres-3FCF8E?logo=supabase&logoColor=white)
![Node.js](https://img.shields.io/badge/Node.js-22.13+-5FA04E?logo=nodedotjs&logoColor=white)

[Features](#features) · [Quick start](#quick-start) · [Deployment](#deployment) · [Channels](#connect-the-channels) · [Documentation](#documentation)

<img src="docs/images/home.png" alt="Scheme Saathi homepage with a sample chat" width="860">

</div>

## Features

- **Simple matching.** Up to 11 questions, answered by button, number or plain text. Results are ranked, with benefits, documents and the official link.
- **Three languages.** The whole conversation works in English, Hindi and Malayalam, including Hindi and Malayalam digits.
- **Timely alerts.** Users hear when applications open, and again three days before they close.
- **Private by design.** Asks for consent first, refuses Aadhaar, PAN, card and passport numbers, and erases everything on `/delete`.
- **Human-reviewed updates.** A daily pipeline reads official portals, but nothing it finds reaches users until an admin approves it.
- **Admin dashboard.** Review queue, scheme editor, broadcasts, drop-off insights and CSV exports.
- **AI is optional.** Groq adds free-text understanding, Q&A and extraction. Without it, the bot runs on rules.

| English | हिन्दी | മലയാളം |
| :---: | :---: | :---: |
| <img src="docs/images/chat-en.png" alt="Chat in English" width="270"> | <img src="docs/images/chat-hi.png" alt="Chat in Hindi" width="270"> | <img src="docs/images/chat-ml.png" alt="Chat in Malayalam" width="270"> |

## How it works

```mermaid
flowchart LR
  TG[Telegram] --> Agent
  WA[WhatsApp] --> Agent
  Web[Web demo] --> Agent
  Agent[Conversation agent] --> Match[Eligibility engine]
  Match --> DB[(Postgres or SQLite)]
  Agent -. optional .-> Groq[Groq AI]

  Cron[Daily cron] --> Pipe[Discovery pipeline]
  Portals[Official portals] --> Pipe
  Pipe --> Review{Admin review}
  Review -- approved --> DB
  Review -- approved --> Alerts[Alerts to eligible users]
```

**Stack:** Next.js 16 (App Router), React 19, TypeScript, Supabase Postgres or built-in SQLite, Groq and Sentry.

## Quick start

You need [Node.js](https://nodejs.org) 22.13 or newer. No database, bot token or API key is required.

```bash
git clone https://github.com/Krishnadev-cmd/scheme-saathi.git
cd scheme-saathi
npm install
cp .env.development.example .env
npm run dev
```

Open <http://localhost:3000/try> to chat with the bot, or <http://localhost:3000/admin> for the dashboard.

### Commands

| Command | What it does |
| --- | --- |
| `npm run dev` | Start the development server |
| `npm run build` / `npm start` | Build and run for production |
| `npm test` | Run every test on SQLite, then on Postgres (in-process, no setup) |
| `npm run typecheck` | Check types |
| `npm run check:env` | Validate `.env` without starting the server |
| `npm run db:migrate` | Create or update the Postgres tables and load the schemes |
| `npm run seed` | Reload the built-in schemes (admin edits are kept) |
| `npm run pipeline` | Run discovery and alerts once (`-- --force` re-reads unchanged pages, `-- --no-notify` skips alerts) |
| `npm run telegram:set-webhook` | Register the Telegram webhook |

> [!WARNING]
> These commands use whatever `.env` points to. With production values, they act on your live database and bot.

## Configuration

`APP_ENV` selects how strict the app is. It follows `NODE_ENV` when unset.

| | `development` | `production` |
| --- | --- | --- |
| Missing settings | Warnings | Refuses to start and lists them (on Vercel, the deployment stops) |
| Admin and pipeline | Open if no secret is set | Always need a secret |
| Webhooks | Unsigned requests allowed if no secret is set | Always verified |

**Required in production**

| Variable | Purpose |
| --- | --- |
| `APP_BASE_URL` | Public `https` address (on Vercel, defaults to your Vercel domain) |
| `ADMIN_TOKEN`, `CRON_SECRET` | Protect `/admin` and the pipeline; at least 16 characters each |
| `DATABASE_URL` | Supabase connection string; required on Vercel, otherwise SQLite is used |
| Telegram or WhatsApp settings | At least one [channel](#connect-the-channels) with its secrets |

Every option is explained in [`.env.production.example`](.env.production.example).

## Deployment

### Vercel and Supabase (recommended)

Follow the [step-by-step guide](docs/DEPLOY-VERCEL.md). Each deployment checks the configuration, migrates the database and loads the schemes. The daily pipeline is already scheduled in [`vercel.json`](vercel.json).

<details>
<summary><b>Docker</b></summary>

<br>

```bash
cp .env.production.example .env   # fill in every REQUIRED value

docker build -t scheme-saathi \
  --build-arg NEXT_PUBLIC_TELEGRAM_BOT=YourBotName \
  --build-arg NEXT_PUBLIC_WHATSAPP_NUMBER=919876543210 .

docker run -d --name saathi --restart unless-stopped \
  --env-file .env -p 3000:3000 -v saathi-data:/app/data scheme-saathi
```

Put it behind an HTTPS reverse proxy that sets `X-Forwarded-For` itself, because rate limits rely on it. Then schedule the pipeline, here daily at 09:00 IST on a server using UTC:

```bash
30 3 * * * curl -fsS -H "Authorization: Bearer <CRON_SECRET>" http://127.0.0.1:3000/api/pipeline/run
```

</details>

<details>
<summary><b>Node.js server</b></summary>

<br>

Run `npm ci && npm run build && npm start` on a server with a persistent disk. Keep it running with systemd or pm2, and schedule the pipeline as shown for Docker.

</details>

`GET /api/health` reports the app's status for uptime monitors.

## Connect the channels

<details>
<summary><b>Telegram</b></summary>

<br>

1. Create a bot with [@BotFather](https://t.me/BotFather) and set `TELEGRAM_BOT_TOKEN`.
2. Set `TELEGRAM_WEBHOOK_SECRET` to a random string of at least 16 characters.
3. Set `APP_BASE_URL` to your public HTTPS address (use a tunnel such as ngrok locally).
4. Run `npm run telegram:set-webhook`.

</details>

<details>
<summary><b>WhatsApp (Meta Cloud API)</b></summary>

<br>

1. Create an app at [developers.facebook.com](https://developers.facebook.com) and add WhatsApp.
2. Set `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_APP_SECRET` and a `WHATSAPP_VERIFY_TOKEN` of your choice.
3. Point the webhook to `https://<your-domain>/api/whatsapp/webhook` and subscribe to `messages`.
4. For alerts more than 24 hours after a user's last message, get a utility template approved in all three languages, with two body variables (scheme name and details). Set its name in `WHATSAPP_NOTIFY_TEMPLATE`. Without it, those alerts are skipped and retried on the next run.

</details>

<details>
<summary><b>Groq, error tracking and admin alerts (optional)</b></summary>

<br>

| Variable | Adds |
| --- | --- |
| `GROQ_API_KEY` | Free-text answers, Q&A and AI extraction in the pipeline |
| `SENTRY_DSN` | Server error reports to Sentry or a compatible service |
| `ADMIN_TELEGRAM_CHAT_ID` | Telegram messages about errors, failed sources and items to review |

Browser error tracking is configured in [`src/instrumentation-client.ts`](src/instrumentation-client.ts). If you fork this project, replace the Sentry address there with your own.

</details>

## Project structure

```text
src/
├── app/            Website, admin dashboard and API routes
├── components/     Interface components, including the chat demo
└── lib/
    ├── agent.ts        Conversation flow
    ├── eligibility.ts  Matching rules and application windows
    ├── channels/       Telegram and WhatsApp
    ├── pipeline/       Discovery, review proposals and alerts
    └── schemes/        Built-in scheme catalogue
supabase/migrations/    Postgres schema
tests/                  Automated tests
docs/                   Guides and design notes
```

## Documentation

| Guide | Covers |
| --- | --- |
| [Codebase](docs/CODEBASE.md) | Features, modules, and how to add schemes, questions or languages |
| [Flows](docs/FLOW.md) | How messages, alerts and the pipeline move through the app |
| [Decisions](docs/DECISIONS.md) | Why it is built this way |
| [Deploying](docs/DEPLOY-VERCEL.md) | Vercel and Supabase setup |
| [Content review](docs/REVIEW.md) | Checking translations and scheme facts |

## Known limitations

- The catalogue starts with 25 central and Kerala schemes. Other states currently see central schemes only.
- Some portals block automated readers or load their content in the browser, so the pipeline finds little there.
- Public scheme pages show the built-in catalogue. Edits made in the dashboard change the bot, not those pages.

## Contributing

Issues and pull requests are welcome. Please run `npm run typecheck` and `npm test` before opening one. Corrections to translations and scheme details are especially useful.

## Disclaimer

Scheme Saathi is an independent project, not a government service. Results are indicative, and scheme rules change. Always confirm eligibility and apply on the official portal.
