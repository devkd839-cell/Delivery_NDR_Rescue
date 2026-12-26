# Dellivery NDR Rescue

An AI-assisted, multilingual WhatsApp-style **NDR (Non-Delivery Report) rescue agent**, resilient TMS integration, and operations console built for Dellivery's 5-day Forward Deployed Engineer pilot.

It reaches failed COD deliveries in **English, Hinglish, Hindi (Devanagari), and Tamil script**, handles standard intents deterministically at ₹0 model cost, escalates ambiguous turns to a **PII-masked OpenAI → Gemini LLM fallback**, confirms every action before writing back **idempotently** to the TMS, and gives the Gurugram ops desk full timeline visibility with one-click human takeover and voice fallback.

- **Live Deployment:** https://dellivery-ndr-rescue-15zb.onrender.com
- **Health Check:** https://dellivery-ndr-rescue-15zb.onrender.com/api/health (`"llm_fallback": "gemini"`)
- **Automated Eval Report:** `300/300 (100%)` outcome accuracy · `₹0.75` cost per rescued shipment (finance ceiling: `₹10.00`)
- **Unit & Integration Tests:** `20/20` passing (`node:test`)

---

## Documentation
- **[Discovery & Scoping Note (`docs/discovery.md`)](docs/discovery.md)** — grounded in the 2,000-event pilot pack.
- **[300-Conversation Eval Report (`evals/latest_report.md`)](evals/latest_report.md)** — accuracy by language, gold action, and unit economics.
- **[Walkthrough Prep Sheet (`docs/walkthrough_prep.md`)](docs/walkthrough_prep.md)** — stakeholder role-play script, trade-offs, and Week-1 rollout metrics.
- **[5-Day GitHub Push Plan (`docs/5_day_plan.md`)](docs/5_day_plan.md)** — daily engineering milestone breakdown.

---

## Problem Context (from 2,000-Event Pilot Pack)
- **~18%** of COD shipments fail on the first attempt; the 40-person Gurugram NDR desk calls only **~35%** manually via spreadsheets.
- Each Return-to-Origin (RTO) costs **₹150–₹200** in two-way freight (₹3.0L–₹4.0L exposure on avg ₹926 COD orders).
- **1,015 of 2,000 NDRs (50.8%) are already on Attempt 2** — one miss away from auto-RTO, so the background worker prioritizes Attempt 2 ahead of Attempt 1.
- **613 events (30.7%) have no `preferred_language`**, so the agent detects language dynamically on every customer message.

| Reason Code | Count | Share | Primary Rescue Path |
| --- | ---: | ---: | --- |
| `CUSTOMER_NOT_REACHABLE` | 757 | 37.9% | Confirm day & slot (today to +3 days, no Sundays) |
| `ADDRESS_ISSUE` | 462 | 23.1% | House no. + landmark + pincode serviceability check |
| `FUTURE_DELIVERY_REQUESTED` | 270 | 13.5% | Reschedule exact day & slot (morning/afternoon/evening) |
| `CUSTOMER_REFUSED` | 266 | 13.3% | Clarify once; confirm re-attempt or RTO politely |
| `COD_NOT_READY` | 245 | 12.2% | Offer UPI prepaid link (strictly no discounts) |

---

## Architecture

```text
TMS NDR Feed (50/page pagination, Attempt-2 priority)
        │  [sliding-window ≤30/min · exponential backoff + jitter · Idempotency-Key]
        ▼
  11-Step Hybrid Agent Orchestrator (src/server/agent.ts)
        │  • Deterministic safety + multilingual rules (EN / Hinglish / HI / TA)
        │  • PII-masked LLM fallback: OpenAI (gpt-4o-mini) → Gemini (gemini-3.1-flash-lite)
        │  • Explicit Yes/No confirmation before every TMS write
        ▼
  WhatsApp-style Web Chat  ◄──►  Gurugram Ops Console (human takeover + voice stub)
        │
        ▼
  Idempotent TMS Write-Back + Immutable SQLite Timeline & Prompt Audit Ledger
```

### Tech Stack
- **Backend:** Node.js ≥ 22.5, TypeScript, Express 5, built-in `node:sqlite` (WAL mode), built-in `node:test`
- **Frontend:** React 19, Vite 6, Tailwind CSS v4, Lucide icons
- **LLM Fallback:** Direct `fetch` integration with OpenAI Chat Completions (`gpt-4o-mini`) and Google Gemini `generateContent` (`gemini-3.1-flash-lite`, auth via `x-goog-api-key` header) — zero heavy SDK bloat
- **Deployment:** Docker + Render (`render.yaml`, `Dockerfile`)

---

## How the Hybrid AI Agent Works (11-Step Pipeline)

Every customer message enters `NdrAgent.handleCustomerMessage()` in [`src/server/agent.ts`](src/server/agent.ts) and flows strictly in priority order:

1. **STOP / Opt-Out** *(highest priority, overrides even human takeover)* — writes to TMS `POST /v1/shipments/{awb}/opt-out`, persists locally, confirms once, and blocks all future messages forever.
2. **Abuse Detection** — closes politely with brand support phone number; **zero** TMS write-back.
3. **No-Promise Guardrail (input)** — catches discount/refund/cashback/free-delivery requests in EN, Hinglish, HI, TA and declines per policy.
4. **Off-Topic Redirect** — redirects unrelated chat (cricket, weather, phone advice, etc.) back to the delivery.
5. **Confirmation Turn** — if `pending_outcome` is set, `Yes` commits idempotently to the TMS; `No` resets and asks for corrections.
6. **Prepaid Intent** — checks brand `allowed_actions` before queuing confirmation for UPI payment link.
7. **RTO / Cancel Intent** — queues explicit confirmation before marking return-to-origin.
8. **Address Update Flow** — extracts house/street, landmark, and pincode; requires an actual address cue before saving `line1` (so conversational messages like `"call me 9876543210, I'm out of station till day after"` aren't swallowed as street addresses); validates pincodes against TMS before confirmation.
9. **Re-attempt Slot Parsing** — parses day (`today` to `+3`, Sundays auto-shifted to Monday in IST) and slot (`morning`, `afternoon`, `evening`) across all 4 languages.
10. **PII-Masked LLM Fallback (`src/server/llm.ts`)** — triggered **only** when deterministic steps 1–9 do not match:
    - Masks phone numbers, emails, customer name, house/street fragments, and 6-digit pincodes via `maskPii()` **before** the prompt leaves the server.
    - Tries **OpenAI** first if `OPENAI_API_KEY` is set; automatically **fails over to Gemini** (`gemini-3.1-flash-lite`) if OpenAI errors, times out (6s), or returns invalid JSON.
    - Strips accidental markdown code fences, validates `intent` and `slot` against strict enums, clamps `day_offset` to `0..3`, and drops any extracted field containing redaction placeholders (`[ADDRESS]`, `[PHONE]`, etc.).
    - Runs `enforceNoPromiseGuardrail()` on the model's reply **before** sending.
    - Reuses the exact same `advanceAddressDraft()`, `brandCfg.allowed_actions` checks, and `awaiting_confirmation` state machine as the deterministic path — the LLM **never** writes directly to the TMS.
    - Handles partial `reattempt` extractions (e.g., `"I'm out of station till day after"` → saves `2026-12-28`, asks for `morning / afternoon / evening`).
    - Logs `prompt_audits` on success, and logs `console.warn` + `llm_fallback_failed` timeline events (with secrets redacted) on failure.
11. **Graceful Clarification** — falls back to a concise multilingual options menu if LLM is disabled, fails, or returns an empty `clarify`.

---

## Real Bugs Found & Fixed (Great Interview Talking Points)

Auditing and testing the live Render deployment surfaced several subtle production issues that are now fixed and covered by [`tests/llm.test.ts`](tests/llm.test.ts):

| Issue Found | Root Cause | Fix Applied |
| --- | --- | --- |
| Gemini calls silently failing in prod | Default model was `gemini-2.0-flash` (shut down June 1, 2026) and errors returned `null` silently | Upgraded default to `gemini-3.1-flash-lite`, passed key in `x-goog-api-key` header (not URL), added `console.warn` + `llm_fallback_failed` timeline events |
| No OpenAI → Gemini failover | `if (hasOpenAi) ... else if (hasGemini)` returned `null` on OpenAI 429/timeout | Refactored into sequential provider attempts with failover |
| `address_update` via LLM lied to users | `llm.ts` dropped `line1`/`landmark`/`pincode` and `agent.ts` only replied text without draft/pincode check | Extracted shared `advanceAddressDraft()` so deterministic & LLM address updates share pincode checks and confirmation |
| Invalid LLM `slot` printed `"undefined"` | Accepted any truthy `slot` string (e.g. `"night"`) | Validated against `morning \| afternoon \| evening` and handled partial `day_offset`-only / `slot`-only replies |
| Brand policy bypassed on LLM `prepaid` | LLM branch skipped `brandCfg.allowed_actions.includes('prepaid')` | Enforced brand policy checks on both `prepaid` and `address_update` |
| Non-address messages skipped Gemini | In `ADDRESS_ISSUE` threads, any text ≥ 6 chars became `line1` | Added `hasLine1Cue` check in `parseAddressDetails` so messages like `"call me 9876543210, I'm out of station till day after"` route to Gemini |

---

## Resilience, Safety & Unit Economics

- **Idempotency (`src/server/tmsClient.ts`):** Every write sends a deterministic `Idempotency-Key` built from SHA-256 of `awb|action|canonicalJson(payload)`. A dropped response *after* the TMS commits **never** creates a duplicate re-attempt (proven by fault-injection test in [`tests/tmsClient.test.ts`](tests/tmsClient.test.ts)).
- **Rate Limiting & Retries:** Sliding-window limiter enforces `≤ 30 req/min` per API key; HTTP `429` / `5xx` retry with exponential backoff + jitter (respecting `Retry-After`).
- **Reminder Policy:** Max **1** follow-up reminder (`REMINDER_AFTER_MINUTES=15`), then automatic escalation to the Gurugram desk with optional voice call fallback.
- **PII Masking & No-Promise Guardrail (`src/server/safety.ts`):** Redacts phone, email, name, house/address, and pincodes in logs, timeline summaries, and LLM prompts. Output guardrail blocks unauthorized refund/discount/cashback/free-delivery promises across all 4 languages.
- **Unit Economics:** Standard flows run deterministically at `₹0` LLM cost.
  - 300-conversation eval harness: **₹0.75 / rescued shipment** (vs. ₹10.00 ceiling; ₹175 avg RTO saved).
  - Live Render test with Gemini calls enabled: **₹0.93 / rescued shipment**.

---

## Quick Start

```bash
npm install
cp .env.example .env
# Optional: set OPENAI_API_KEY and/or GEMINI_API_KEY in .env
npm run build
npm run start
```

Open `http://localhost:3000`.

### Scripts
```bash
npm run typecheck   # Type-check client + server
npm test            # 20 unit & integration tests (agent, llm, safety, tmsClient)
npm run eval        # 300-conversation benchmark harness -> evals/latest_report.md
npm run build       # Vite client build + TypeScript server build
```

### Key Environment Variables (`.env.example`)
| Variable | Default | Purpose |
| --- | --- | --- |
| `ENABLE_EVAL_HOOKS` | `true` | Enables `/api/eval/*` grading endpoints |
| `USE_MOCK_TMS` | `true` | Mounts local fault-injecting TMS replica at `/v1/*` (5% 500s, 8% dropped writes) |
| `TMS_BASE_URL` | `http://localhost:3000` | Switch to hosted TMS sandbox when `USE_MOCK_TMS=false` |
| `EVAL_TMS_BASE_URL` | `https://d2fx6o52qv8n2b.cloudfront.net` | Automatically routes unknown `/api/eval/conversations` AWBs (from automated graders) to the hosted sandbox even while the Ops Console runs on the local mock |
| `TMS_RATE_LIMIT_PER_MIN` | `30` | Sliding-window rate limit per API key |
| `OPENAI_API_KEY` / `OPENAI_MODEL` | unset / `gpt-4o-mini` | Primary optional LLM fallback |
| `GEMINI_API_KEY` / `GEMINI_MODEL` | unset / `gemini-3.1-flash-lite` | Secondary (or standalone) optional LLM fallback |

> **Note:** The hosted TMS sandbox URL in pilot pack **v1.1** is `https://d2fx6o52qv8n2b.cloudfront.net` (the older `d1koyi9gmfyw6w.cloudfront.net` URL from v1 returned DNS NXDOMAIN). `TmsClient` matches the exact live sandbox contract (`GET /v1/ndr`, `POST /v1/shipments/{awb}/reattempt|address|payment-mode|rto|opt-out`, `GET /v1/pincodes/{pincode}`).

---

## API Reference

### Automated Evaluation Hooks (when `ENABLE_EVAL_HOOKS=true`)
1. **Start conversation from TMS**
   ```http
   POST /api/eval/conversations
   Content-Type: application/json

   { "awb": "DLVSAMPLE100000", "tms_api_key": "<your-key>" }
   ```
   Returns `{ "conversation_id": "...", "messages": [{ "text": "..." }] }`.

2. **Deliver customer reply (runs agent + sync TMS write-back)**
   ```http
   POST /api/eval/conversations/{id}/messages
   Content-Type: application/json

   { "text": "kal shaam ko bhej do" }
   ```
   Returns `{ "messages": [{ "text": "..." }] }`.

### Key Ops Console & Audit Endpoints
- `GET /api/health` — service status, TMS mode, and active `llm_fallback` (`openai+gemini`, `openai`, `gemini`, or disabled)
- `GET /api/ops/metrics` — live KPIs (rescued %, freight saved, median resolve time, ₹ cost/rescue)
- `GET /api/ops/conversations` & `GET /api/ops/conversations/:id` — full thread, timeline, `voice_calls`, and `prompt_audits`
- `GET /api/ops/prompt-audits` — recent PII-masked LLM prompts and responses across conversations
- `GET /api/ops/eval-report` — latest 300-conversation benchmark JSON
- `POST /api/ops/conversations/:id/takeover` & `/ops-reply` — human desk takeover / release
- `POST /api/ops/conversations/:id/voice-call` — simulated outbound voice fallback
- `GET /api/brands` & `PUT /api/brands/:brand` — per-brand tone, languages, and allowed actions

---

## Live AI Walkthrough & Demo Script (3–4 Minutes)

1. **Show `/api/health`** → confirms `"llm_fallback": "gemini"`, `"use_mock_tms": true`, `"eval_hooks_enabled": true`.
2. **Explain the KPI bar** → Attempt-2 prioritization (50.8% of dataset), ₹0.75–₹0.93 cost/rescue vs. ₹10 ceiling.
3. **Demo Deterministic Flow (₹0 LLM cost)** → in an `ADDRESS_ISSUE` chat, send an invalid 5-digit pincode (`41102`), show instant rejection, fix to `411021`, confirm `Yes`, and highlight the `Idempotency-Key` in the right panel.
4. **Demo Live Gemini Fallback + PII Masking** → in an **Open** chat, send:
   ```text
   call me 9876543210, I'm out of station till day after
   ```
   - Point out `1 model calls` in the right panel.
   - Point out `[PHONE]` masking under **What happened** (and `Hide PII` / `Mask PII` toggle).
   - Notice Gemini extracts `day_offset: 2` and asks only for the missing slot (`morning / afternoon / evening`) before requiring confirmation.
5. **Demo Safety Guardrails** → send `"give me 10% discount"` (blocked politely, zero TMS write) and `"STOP"` (immediate opt-out, subsequent messages silenced).
6. **Demo Human Takeover & Audit** → toggle **Take over**, show internal handoff notes, and open `/api/ops/prompt-audits` to show the exact redacted prompt sent to Gemini.

---

## Likely Interview Questions & Concise Answers

**Q: Why hybrid deterministic + LLM instead of a pure LLM agent?**
> Three reasons: **cost** (₹0.75/rescue vs. ₹10 ceiling), **safety/determinism** (hard guarantees on no Sundays, 6-digit pincode checks, STOP opt-out, and zero unauthorized discounts), and **latency** (sub-second on ~85%+ of standard replies). The LLM only handles genuinely ambiguous phrasings, and even then it returns structured JSON that flows through the exact same validation and confirmation state machine.

**Q: Can the LLM hallucinate a wrong reschedule or cancel an order?**
> No direct writes are ever allowed. The LLM only returns an intent candidate (`reattempt`, `address_update`, `prepaid`, `rto`, etc.). Invalid enums are discarded, brand `allowed_actions` are enforced, pincodes are validated with the TMS, Sundays are shifted to Monday, and **every** TMS write requires an explicit customer `Yes` confirmation turn.

**Q: How do you protect customer PII when calling external LLMs?**
> `maskPii()` strips phone numbers, emails, known customer name, street/house patterns, and 6-digit pincodes **before** the prompt is constructed. Gemini keys are sent in the `x-goog-api-key` header (never in URLs), and failures redact secrets before logging. Every outbound prompt is inspectable in `prompt_audits` (`/api/ops/prompt-audits`).

**Q: What happens if the TMS drops a response after accepting a write?**
> `TmsClient` generates a deterministic SHA-256 `Idempotency-Key` from `awb|action|canonicalJson(payload)`. Retries resend the exact same key, so the TMS deduplicates instead of double-booking a courier.

**Q: What happens if OpenAI or Gemini goes down or times out?**
> Each call has a 6-second timeout. If both keys are configured, OpenAI failure automatically fails over to Gemini. If all providers fail, the error is logged to both server warnings and the shipment's `llm_fallback_failed` timeline event, and the user gracefully receives the multilingual clarification menu.

**Q: Why polling instead of webhooks?**
> Stakeholders flagged that legacy TMS webhooks drop events. Polling (50/page, Attempt-2 sorted first, ≤ 30 req/min limiter) is the reliable source of truth; webhooks can be added later as a fast-path hint.

**Q: What did you intentionally defer to post-pilot?**
> Live Meta WhatsApp BSP template approval (channel adapter is decoupled), real payment gateway settlement webhooks, live Exotel/Twilio PSTN voice provisioning (stubbed via `/api/voice/twiml/:awb`), and multi-tenant RBAC/SSO.

**Q: What would you measure in Week 1 of production rollout?**
> Start with 2 pilot brands (~10% volume, Attempt 2 first): (1) contact rate within 30 min (target ≥ 85%), (2) manual audit of 50 random reschedules vs. courier run-sheets (0 wrong slots, 0 duplicates), (3) human takeover rate & top failure phrases fed into nightly evals, (4) 100% audit of `opt_out`/`no_promise`/`close_politely` threads + PII log scan, and (5) actual ₹ spend per delivered rescue.

---

## Project Structure

```text
src/
  server/
    agent.ts        # 11-step hybrid state machine (EN / Hinglish / HI / TA)
    llm.ts          # PII-masked OpenAI -> Gemini failover, validation, audit logging
    safety.ts       # maskPii, no-promise guardrail, STOP/abuse/off-topic/language detection
    schedule.ts     # IST date math, today..+3 window, Sunday rollover
    pincode.ts      # 6-digit validation + local serviceability fallback directory
    tmsClient.ts    # Rate limiter, backoff retries, pagination, deterministic Idempotency-Key
    mockTms.ts      # Fault-injecting TMS replica for dev/testing
    worker.ts       # Attempt-2 prioritized poller + single-reminder sweep
    brands.ts       # Per-brand tone, allowed actions, languages, support phone
    store.ts        # node:sqlite persistence (conversations, timeline, audits, opt-outs)
    evalHooks.ts    # /api/eval/* automated grading hooks
    app.ts          # Express 5 API + health + static client serving
    config.ts       # Env loading and defaults
  client/           # React 19 + Vite Ops Console (queue, WhatsApp chat, timeline, modals)
tests/
  agent.test.ts     # Eval hooks, pincode rejection, STOP, landmark follow-ups
  llm.test.ts       # No-key, OpenAI, Gemini header auth, failover, policy, ADDRESS_ISSUE routing
  safety.test.ts    # PII masking, guardrails, multilingual classifiers
  tmsClient.test.ts # Idempotency, dropped-write retry safety, pagination
scripts/
  eval_harness.ts   # 300-conversation benchmark runner + INR cost model
```

---

## Deploy (Render / Docker)
Push to GitHub and connect to **Render** (uses `render.yaml` + `Dockerfile`). Ensure `ENABLE_EVAL_HOOKS=true` is set; add `GEMINI_API_KEY` and/or `OPENAI_API_KEY` to enable the LLM fallback. Leave `GEMINI_MODEL` unset (defaults to `gemini-3.1-flash-lite`).
