# BEAI™ Studio — frontend

The web app for creating AI agents and consented digital twins, producing presenter videos, and deploying live agents. **This repository is the frontend only.** AI, rendering, voice, retrieval and every backend API are owned by other teams. Until those services exist, the UI runs on typed mock adapters that behave like the real thing and are clearly labelled as demonstrations.

## Run it

```bash
npm install
npm run dev        # http://localhost:3000
npm run typecheck  # tsc --noEmit
npm run lint       # eslint (react-hooks v6 rules)
npm run build      # production build
npm run format     # prettier + tailwind class sorting
```

Sign in with any email and password. The demo user is _Alex Morgan_.

## What's in the app

| Area           | Route                                                                      | Notes                                                                                                                                                          |
| -------------- | -------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Landing        | `/`                                                                        | Marketing page: hero, how it works, capabilities, trust & consent, developers, FAQ                                                                             |
| Auth           | `/sign-in` `/sign-up` `/verify-email` `/forgot-password` `/reset-password` | RHF + zod validation, OTP input, password strength                                                                                                             |
| Dashboard      | `/dashboard`                                                               | Quick actions, usage stats, projects by status, activity, agents                                                                                               |
| Persona wizard | `/create?path=agent\|clone&step=…`                                         | Path → source/consent → voice → persona → knowledge (live only) → generate → review → publish. State persists across Back, the browser back button and reloads |
| Avatars        | `/avatars`                                                                 | Library with filters, uploads, twin consent records                                                                                                            |
| Agents         | `/agents`, `/agents/[id]?tab=…`                                            | List with live toggle; detail with personality, knowledge, advanced, deploy (widget preview + embed)                                                           |
| Video studio   | `/studio`, `/studio/[id]`                                                  | Templates, multi-scene editor (drag-reorder, overlays, backgrounds, undo/redo, autosave)                                                                       |
| Videos         | `/videos`, `/videos/[id]`                                                  | Gallery (grid/list, filters) and detail (player, transcript, publish, share)                                                                                   |
| Analytics      | `/analytics`                                                               | KPIs, renders by type, credits, conversations, languages, top agents; chart/table toggle; CSV export                                                           |
| Settings       | `/settings/{profile,security,notifications,billing,api,preferences}`       | Includes demo controls and "Reset demo data"                                                                                                                   |

## Architecture

```
src/
  app/            Next.js App Router. Route groups: (marketing) (auth) (app = sidebar shell) (focus = wizard)
  features/       One folder per product area — pages are thin, features hold the UI
  components/     Design system (ui/), layout shell, charts, media (portrait, waveform, sim player)
  services/       contracts.ts  ← the only API surface the UI uses
                  mock/         in-browser adapters (localStorage-backed demo data)
                  http/         thin fetch clients for the real gateway
  hooks/queries   TanStack Query hooks + query keys
  stores/         Zustand: session, wizard draft, UI, demo controls, preferences
  types/domain.ts Shared domain types (Project, Agent, Avatar, Voice, GenerationJob, …)
```

### Connecting the real backend

1. Copy `.env.example` to `.env.local`, set `NEXT_PUBLIC_API_MODE=http` and set `NEXT_PUBLIC_API_BASE_URL`.
2. Implement the endpoints listed in `src/services/http/index.ts` (`endpoints`) so they match `src/services/contracts.ts`.
3. Two contracts stream data. The HTTP adapter uses WebSockets on `NEXT_PUBLIC_REALTIME_URL` for both; confirm the message shapes with the backend team:
   - `GenerationService.subscribe / subscribeAll`: render progress
   - `KnowledgeService.watch`: indexing progress

Pages never import an adapter directly, so switching from mock to HTTP needs no UI changes.

## Honesty rules (do not remove)

Nothing in this build performs real AI work. Every simulated output says so:

- The "Demo mode" pill in the top bar and `SimulatedBadge` on agent playground replies
- `DEMO PREVIEW · NOT A RENDERED VIDEO` on the preview player. It animates a portrait over the script; no video exists
- "Sample data" on Analytics, "Sample devices" on Security, demo banners on Billing and API keys
- Downloading an MP4 or invoice shows a "Demo mode — no file exists" toast instead of a fake file
- Voice cloning, liveness checks and twin training are marked as placeholders or simulations

## Demo controls

**Settings → Preferences → Demo controls** (mock mode only):

- **Simulate failures**: sign-in, renders, uploads, billing and analytics requests fail, so you can show the recovery flows
- **Network speed**: fast / realistic / slow
- **Reset demo data**: restores the seeded workspace

## Known limitations

- Simulated renders run on in-page timers. A render in progress when the page reloads can be restarted from the video page
- Media you capture or upload stays in the browser as object URLs and is not kept after a reload. The wizard asks you to re-select it
- Notification and preference settings are stored only in this browser until a preferences API exists
- Portraits are generated illustrations, used as placeholders for real avatar media
