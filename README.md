# Reverse ICP Engine

Drop a URL, get a GTM run. Five agents take a company's website and produce
an inferred ICP, a list of matching LinkedIn prospects, scored fit rankings,
personalized outbound drafts, and a Meta retargeting campaign draft. Human
approval gate before any outbound delivers. Real emails ship via Resend.

## What it does

Five sequential agents, all driven by Claude Sonnet 4.6 routed through Kalibr
for retry and telemetry:

1. **Scout**: crawls the URL via Apify website-content-crawler and infers the
   ICP (industry, company size, pain points, buying triggers, 2 personas).
2. **Hunter**: searches LinkedIn via harvestapi for prospects matching the
   ICP personas. No LinkedIn cookie required.
3. **Qualifier**: scores each prospect 0-100 against ICP fit with a one
   sentence rationale.
4. **Cloner**: drafts personalized 2-3 sentence outbound per top-N prospect
   (N is user-selected, capped at 15). Pops a human-in-the-loop approval
   gate.
5. **Amplifier**: drafts three Meta retargeting ad variants (pain-first,
   peer-proof, ROI angles) tuned to the inferred ICP.

Drafts are editable inline before sending. Any held draft can be edited and
sent later. All deliveries are routed via Resend to the inbox configured in
`OUTBOUND_DELIVERY_EMAIL`.

## Stack

- Next.js 16 (App Router, Turbopack) on Node runtime
- Claude Sonnet 4.6 via `@anthropic-ai/sdk`, streaming
- Kalibr for model call routing, retry, and telemetry
- Apify for website scraping and LinkedIn prospect search
- Resend for transactional email
- SSE for live dashboard updates
- React 19 with Tailwind v4

## Running locally

```bash
npm install
npm run dev
```

Open http://localhost:3000.

If your shell already exports `ANTHROPIC_API_KEY` and it is stale, start the
dev server with it unset so `.env.local` wins:

```bash
env -u ANTHROPIC_API_KEY npm run dev
```

## Environment variables

Create `.env.local` (copy from `.env.local.example`):

```
ANTHROPIC_API_KEY=sk-ant-...
KALIBR_API_KEY=
APIFY_TOKEN=
MINDS_API_KEY=
RESEND_API_KEY=
OUTBOUND_DELIVERY_EMAIL=you@example.com
```

| Key | Required | Purpose |
| --- | --- | --- |
| `ANTHROPIC_API_KEY` | yes | Powers Scout, Qualifier, Cloner, Amplifier reasoning. |
| `KALIBR_API_KEY` | no | Enables real Kalibr telemetry reporting for Claude calls. |
| `APIFY_TOKEN` | no | Enables real site scraping and LinkedIn prospect search. Falls back to fixture data if missing. |
| `MINDS_API_KEY` | no | Reserved for voice clone integration. Not wired to a real endpoint; fixture only unless `MINDS_API_URL` is also set. |
| `RESEND_API_KEY` | no | Enables real email delivery on approval. Without it, drafts are generated and shown but no emails are sent. |
| `OUTBOUND_DELIVERY_EMAIL` | no | Inbox that receives all drafts on approval. Free tier Resend requires this to match your Resend account email. |

## Flow

1. User submits a URL on the landing page and picks how many emails to send
   (1, 3, 5, 10, or 15).
2. `POST /api/runs` creates a run and fires `orchestrateRun` asynchronously.
3. Client opens `GET /api/runs/:runId/stream` (SSE) and streams agent events
   into the dashboard.
4. Scout through Qualifier run sequentially, each emitting
   `agent_reasoning`, `sponsor_call`, and `claude_usage` events.
5. Cloner drafts, then emits `approval_required` and awaits the
   `POST /api/runs/:runId/approve` call.
6. On approval, Cloner sends one Resend email per prospect to
   `OUTBOUND_DELIVERY_EMAIL` and emits `email_delivered`. On hold, drafts
   become editable and sendable later via `POST /api/runs/:runId/send-held`.
7. Amplifier drafts three Meta ad variants and the run completes.

## Key files

| Path | What |
| --- | --- |
| `app/page.tsx` | Landing with URL input, outbound count, sponsor chips, pipeline schematic, dashboard preview. |
| `app/run/[runId]/RunDashboard.tsx` | Live dashboard. SSE reducer, stats panel, editable held drafts. |
| `app/api/runs/route.ts` | Create a run. |
| `app/api/runs/[runId]/stream/route.ts` | SSE stream of run events. |
| `app/api/runs/[runId]/approve/route.ts` | Approve or hold the outbound gate. |
| `app/api/runs/[runId]/send-held/route.ts` | Send previously held drafts after editing. |
| `lib/orchestrator.ts` | Sequential agent pipeline. |
| `lib/agents/*.ts` | Per agent logic (scout, hunter, qualifier, cloner, amplifier). |
| `lib/anthropic.ts` | Claude streaming wrapper with usage callback. |
| `lib/kalibr.ts` | Kalibr router (retry plus outcome reporting). |
| `lib/sponsors/apify.ts` | Apify actor calls for scraping and LinkedIn search. |
| `lib/outbound/resend.ts` | Resend email send and HTML builder. |
| `lib/store.ts` | In memory run store, listeners, approval promises. |

## Notes

- Runs persist to `.runs/<id>.json` on completion.
- The dashboard degrades gracefully if a sponsor key is missing. The UI shows
  a neutral chip instead of a green one, and the agent falls back to a
  reasonable default.
- All Claude calls are wrapped in `routeWithKalibr` so a single truncation or
  401 does not kill the run. Token budget scales with the size of the batch.
