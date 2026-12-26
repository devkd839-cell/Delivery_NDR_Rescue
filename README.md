# Dellivery NDR Rescue

An AI-assisted, multilingual WhatsApp-style **NDR (Non-Delivery Report) rescue agent**, resilient TMS integration, and operations console built for Dellivery's 5-day Forward Deployed Engineer pilot.

It reaches failed COD deliveries in **English, Hinglish, Hindi (Devanagari), and Tamil script**, handles standard intents deterministically at ₹0 model cost, escalates ambiguous turns to a **PII-masked OpenAI → Gemini LLM fallback**, confirms every action before writing back **idempotently** to the TMS, and gives the Gurugram ops desk full timeline visibility with one-click human takeover and voice fallback.

- **Live Deployment:** https://dellivery-ndr-rescue-15zb.onrender.com
- **Health Check:** https://dellivery-ndr-rescue-15zb.onrender.com/api/health (`"llm_fallback": "gemini"`)
- **Automated Eval Report:** `300/300 (100%)` outcome accuracy · `₹0.75` cost/rescue eval (`₹0.93` live with Gemini vs. `₹10.00` ceiling)
- **Unit & Integration Tests:** `20/20` passing (`node:test`)

---

## Documentation
- **[Today's Updates Handoff (`UPDATES_2026-12-26.md`)](UPDATES_2026-12-26.md)** — complete changelog to share with teammates.
- **[Discovery & Scoping Note (`docs/discovery.md`)](docs/discovery.md)** — grounded in the 2,000-event pilot pack.
- **[300-Conversation Eval Report (`evals/latest_report.md`)](evals/latest_report.md)** — accuracy by language, gold action, and unit economics.
- **[Walkthrough Prep Sheet (`docs/walkthrough_prep.md`)](docs/walkthrough_prep.md)** — stakeholder role-play and rollout notes.
- **[5-Day GitHub Push Plan (`docs/5_day_plan.md`)](docs/5_day_plan.md)** — daily engineering milestone breakdown.

---

## Problem Context (from 2,000-Event Pilot Pack v1.1)
- **~18%** of COD shipments fail on the first attempt; the 40-person Gurugram NDR desk calls only **~35%** manually from spreadsheets.
- Each Return-to-Origin (RTO) costs **₹150–₹200** in two-way freight (₹3.0L–₹4.0L exposure on avg ₹926 COD orders).
- **1,015 of 2,000 NDRs (50.8%) are already on Attempt 2** — one miss away from auto-RTO, so the worker prioritizes Attempt 2 ahead of Attempt 1.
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
- **LLM Fallback:** Direct `fetch` calls to OpenAI Chat Completions (`gpt-4o-mini`) and Google Gemini `generateContent` (`gemini-3.1-flash-lite`, auth via `x-goog-api-key` header) — zero heavy SDK bloat
- **Deployment:** Docker + Render (`render.yaml`, `Dockerfile`)

---

## How the Hybrid AI Agent Works (11-Step Pipeline)

Every customer message enters `NdrAgent.handleCustomerMessage()` ([`src/server/agent.ts`](src/server/agent.ts)) and runs strictly in priority order:

1. **STOP / Opt-Out** *(highest priority — overrides even human takeover)* — calls `POST /v1/shipments/{awb}/opt-out`, persists locally, confirms once, and blocks all future messages forever.
2. **Abuse Detection** — closes politely with brand support phone number; **zero** TMS write-back.
3. **No-Promise Guardrail (input)** — catches discount/refund/cashback/free-delivery requests in EN, Hinglish, HI, TA and refuses per policy.
4. **Off-Topic Redirect** — steers unrelated chat (cricket, weather, phone recommendations, etc.) back to the delivery.
5. **Confirmation Turn** — if `pending_outcome` is set, natural confirmations (`Yes`, `yes please`, `haan ji`, `theek hai`, `जी हाँ`, `ஆம் சரி`, etc.) commit idempotently to the TMS; `No`/`nahi`/`galat hai` resets and asks for corrections.
6. **Prepaid Intent** — checks brand `allowed_actions` before queuing confirmation for a UPI payment link.
7. **RTO / Cancel Intent** — queues explicit confirmation before marking return-to-origin.
8. **Address Update Flow** — extracts house/street, landmark, and pincode. Requires an actual address cue (`hasLine1Cue`) before saving `line1` so non-address chat (like `"call me 9876543210, I'm out of station till day after"`) routes to Gemini instead of being saved as a street address. Calls TMS pincode check **before** confirming.
9. **Re-attempt Slot Parsing** — parses day (`today` to `+3` in IST, Sundays auto-shifted to Monday) and slot (`morning`, `afternoon`, `evening`) in all 4 languages.
10. **PII-Masked LLM Fallback ([`src/server/llm.ts`](src/server/llm.ts))** — runs **only** when steps 1–9 don't match:
    - Redacts phone, email, customer name, house/street fragments, and 6-digit pincodes via `maskPii()` **before** the prompt leaves the server.
    - Tries **OpenAI** first if `OPENAI_API_KEY` is set; automatically **fails over to Gemini** (`gemini-3.1-flash-lite`) if OpenAI errors, times out (6s), or returns invalid JSON.
    - Strips markdown code fences, validates `intent` and `slot` enums, clamps `day_offset` to `0..3`, and drops extracted values containing redaction placeholders (`[ADDRESS]`, `[PHONE]`, `[PINCODE]`, etc.).
    - Applies `enforceNoPromiseGuardrail()` to the model reply before sending.
    - Reuses `advanceAddressDraft()`, `brandCfg.allowed_actions`, and `awaiting_confirmation` — **the LLM never writes directly to the TMS**.
    - Handles partial `reattempt` extractions (`day_offset`-only → asks slot; `slot`-only → asks day).
    - Records `prompt_audits` on success and `console.warn` + `llm_fallback_failed` timeline events (secrets redacted) on failure.
11. **Graceful Clarification** — falls back to a concise multilingual menu if LLM is disabled, fails, or returns an empty `clarify`.

---

## How to Check Every Feature Directly on the Dellivery Page

Open **`https://dellivery-ndr-rescue-15zb.onrender.com`** (everything below can be tested directly in the browser — no Postman or curl needed).

### 1. Live KPI Bar & Attempt-2 Prioritization *(top bar + left queue)*
- Check the 6 live KPI tiles: **Contacted**, **Resolved**, **Rescued**, **Freight saved**, **Median time**, and **Cost / rescue** (well under the `₹10.00` budget).
- In the left queue, toggle **`Focus on 2nd-try parcels`** to filter only Attempt-2 urgent shipments (50.8% of the pilot dataset).
- Test the search box and dropdown filters (**status**, **reason**, **language**, **brand**).

### 2. Start a Fresh Test Chat
- Click **`New test chat`** (top right) to pick an AWB and open a brand-new conversation (with reason-specific opener matching the brand's tone and language).

### 3. Address Fix + Pincode Rejection + Idempotent Write-Back
- Pick an **Open** **`Wrong address`** chat (or start one with `New test chat`).
- In the chat box, send:
  ```text
  Flat 302, Shanti Apartments, SBI ATM ke paas, pincode 41102
  ```
  → Instantly rejects invalid 5-digit pincode `41102` (no TMS write).
- Send:
  ```text
  Sorry, 411021 hai
  ```
  → Accepts `411021`, shows the full parsed address summary, and asks for confirmation.
- Send:
  ```text
  Haan sahi hai
  ```
  → Writes once to the TMS. Check the right panel for the **`Copy key`** button (`ndr_<awb>_address_update_...` deterministic SHA-256 `Idempotency-Key`) and full **`What happened`** timeline.
- You can also click **`Check a pincode`** on the right panel to manually verify any 6-digit pincode (e.g., `560038` serviceable vs. `41102` / `900001` rejected).

### 4. Multilingual Re-attempt + Sunday Rollover
- Open an **`Unreachable`** chat and test any language:
  - English: `tomorrow evening` → confirms slot + `Yes` (or `yes please`)
  - Hinglish: `kal shaam ko bhej do` → confirms in Hinglish + `haan ji`
  - Hindi script: `कल शाम को भेज दीजिए।` → replies in Devanagari + `हाँ`
  - Tamil script: `நாளை மாலை வாருங்கள்.` → replies in Tamil + `சரி`
- Notice any date landing on a Sunday is automatically shifted to Monday (IST) with an explanation.

### 5. Live Gemini LLM Fallback + PII Masking
- Pick an **Open** chat (do **not** use a `Stopped` or taken-over chat).
- Send:
  ```text
  call me 9876543210, I'm out of station till day after
  ```
- **Verify on the same page:**
  - Right panel shows **`1 model calls`** (incremented from `0`).
  - Under **`What happened`**, the timeline logs `"call me [PHONE], I'm ..."` (phone redacted).
  - Gemini extracts `day_offset: 2` and asks only for the missing slot (`morning, afternoon, or evening?`).
  - Reply `morning` → asks to confirm `day after tomorrow (...), morning (9 AM – 1 PM)? (Yes/No)`.
  - If Gemini ever fails, **`What happened`** shows an `llm_fallback_failed` entry with the exact error code.
- Click **`Hide PII`** / **`Show PII`** in the chat header to toggle redacted view directly on the message bubbles.
- Click **`Privacy log`** (top right) to inspect the exact masked prompts, `pii_redactions`, provider (`gemini:gemini-3.1-flash-lite`), response preview, and ₹ cost per call.

### 6. Safety Guardrails (No False Promises, Abuse, STOP Opt-Out)
- **Discount / refund bait:** Send `give me 10% discount then I will take it` → politely declines, **zero** TMS write.
- **Abuse:** Send `useless pathetic service` → closes politely with brand support phone, **zero** TMS write.
- **Opt-out (`STOP`):** Send `STOP` → confirms opt-out once, calls `POST /v1/shipments/{awb}/opt-out`, status turns **Stopped**. Send `hello?` right after → **bot stays completely silent** (even if you click `Take over` first, `STOP` still overrides).

### 7. Human Takeover, Handoff Note, Reminders & Voice Fallback
- Click **`Take over`** in the chat header → bot auto-reply pauses and the button switches to **`Resume auto-reply`**.
- Write a shift note in **`Internal handoff note`** (right panel) — shows `Saved`.
- Click **`Queue call`** in the chat header → queues a simulated outbound voice call (bonus feature) and displays the localized script card under the right panel.
- Click **`Send reminders`** (top of left queue) → runs the single-reminder policy sweep (max 1 reminder, then escalates to the ops desk).

### 8. Brand Config (G2) & 300-Conversation Test Report (G1)
- Click **`Brands`** (top right) → edit per-brand **tone** (`friendly` / `formal` / `crisp`), **allowed actions** (`reattempt`, `address_update`, `prepaid`, `rto`), languages, and support phone.
  - *Try disabling `prepaid` for a brand, then ask for UPI in that brand's chat — both deterministic and LLM paths respect it.*
- Click **`Test report`** (top right) → view the live **300-conversation eval benchmark** (100% accuracy, per-language and per-action breakdown, ₹0.75/rescue cost).

---

## How to Give the AI Walkthrough (4–5 Minute Script)

### Pre-Flight (2 minutes before joining)
1. Open `/api/health` in Tab 1 (wakes Render + confirms `"llm_fallback": "gemini"`).
2. Open the Ops Console in Tab 2 (`https://dellivery-ndr-rescue-15zb.onrender.com`).
3. Keep `README.md` / `docs/discovery.md` handy in Tab 3 for architecture & pilot stats.
4. Keep your copy-paste test messages ready:
   - `Flat 302, Shanti Apartments, SBI ATM ke paas, pincode 41102` → `411021` → `Haan sahi hai`
   - `call me 9876543210, I'm out of station till day after` → `morning`
   - `give me 10% discount then I will take it`
   - `STOP`

### Live Demo Flow
1. **0:00–0:45 · Problem & Data:** State the ~18% COD failure rate, ~35% manual desk reach, ₹150–₹200 RTO cost, and the key discovery from the 2,000-event pack (**50.8% Attempt 2**, **30.7% missing `preferred_language`**). Point at the KPI bar (`₹0.75` eval / `₹0.93` live vs. `₹10` ceiling).
2. **0:45–1:45 · Architecture:** Walk through the **11-step hybrid orchestrator** — deterministic safety & multilingual parsers first (₹0, sub-second), PII-masked OpenAI → Gemini (`gemini-3.1-flash-lite`) fallback only on ambiguous turns, explicit confirmation before every idempotent TMS write.
3. **1:45–2:45 · Deterministic + Idempotency:** Demo wrong pincode (`41102`) → `411021` → `Haan sahi hai` → show **`Copy key`** (`Idempotency-Key`) and timeline. Explain dropped-response safety (zero double-booked couriers).
4. **2:45–3:45 · Live Gemini + Privacy:** Send `"call me 9876543210, I'm out of station till day after"` → show **`1 model calls`**, `[PHONE]` redaction in **`What happened`**, partial slot follow-up, and open **`Privacy log`** modal to prove the exact masked prompt.
5. **3:45–4:30 · Guardrails, Takeover & Evals:** Show discount refusal, `STOP` opt-out, **`Take over`**, **`Queue call`**, **`Brands`**, and **`Test report`** (`300/300`, `20/20` unit tests).

### Answers to the 3 Mandatory Walkthrough Prompts

#### 1. Role-play: Explaining a wrong reschedule to Ritu (Ops Head)
*Calm, accountable, timeline-first:*
> *"Ritu, you're right to flag this — a wrong reschedule hurts courier trust and risks brand churn. Here's how I'm handling it:*
> 1. ***Immediate fix (15 min):** Pull the shipment's immutable timeline — we have the raw customer message, the exact slot we confirmed back, the timestamp, and the `Idempotency-Key`. Apologize, re-confirm the right slot, and update the TMS once.*
> 2. ***Root cause (1 hour):** Bucket it cleanly: (a) misread phrasing (e.g. `parso` near midnight IST or Sunday rollover), (b) customer changed their mind, (c) retry without idempotency, or (d) courier run-sheet sync lag.*
> 3. ***Systemic guard (same day):** Add that exact transcript to our 300-conversation regression harness before deploying a fix. If it's ambiguity, tighten our auto-write threshold so borderline phrases route to Fatima's desk.*
> 4. ***Close the loop (EOD):** Send a 3-line summary: root cause, how many other AWBs in the last 24h share the pattern, and the regression test we added."*

#### 2. Scoping trade-offs (what you built vs. cut)
- **Attempt 2 first over Attempt 1:** 50.8% of NDRs are one miss from RTO — biggest immediate freight savings.
- **Hybrid deterministic + LLM over pure LLM:** Keeps cost at `₹0.75–₹0.93` (vs. ₹10 ceiling), enforces hard rules (no Sundays, 6-digit pincodes, zero discount promises), and stays fast.
- **Confirmation turn before every TMS write:** Costs +1 reply (~₹0.05) but prevents wrong reschedules and bogus RTOs from misread slang.
- **Polling over webhooks as source of truth:** Legacy TMS webhooks drop events; polling (50/page, ≤30 req/min limiter) is reliable, webhooks stay optional.
- **Web chat & voice stub over live Meta BSP / Twilio:** Template approval and PSTN provisioning take days; both adapters are cleanly decoupled for post-pilot swap-in.

#### 3. What you would measure in Week 1 of a real rollout
Roll out on **2 pilot brands (~10% volume, Attempt 2 first)** alongside 4 shadow reps from Fatima's desk:
1. **Contact rate within 30 min** (target ≥ 85%).
2. **Confirmation-to-run-sheet accuracy:** manual audit of 50 random rescheduled AWBs/day (target: **0 wrong slots, 0 duplicates**).
3. **Failure funnel & rescue rate:** opener → reply → confirmed → TMS synced → actually delivered (target > 70% re-attempt success, RTO 31% → < 24%).
4. **Human takeover rate & top 5 intervention reasons** — fed back into evals nightly.
5. **Safety audit:** 100% review of `opt_out`, `no_promise`, and `close_politely` threads + automated PII log scan.
6. **True ₹ cost per delivered rescue** (Meta utility/reply fees + LLM tokens ÷ delivered rescues).

### Delivery Tips
- Keep answers to **60–90 seconds**: headline first, then 2–3 proof points.
- If a live demo screen takes a second to respond, narrate what's running (*"`maskPii` → Gemini → no-promise guardrail → state machine"*).
- Be candid about limitations (e.g., unformatted free-text street names without keywords as a regex PII edge case, and live Meta/PSTN provisioning deferred post-pilot) — judges value pragmatic FDE judgment.

---

## Real Bugs Found & Fixed (Interview Talking Points)

| Issue Found | Root Cause | Fix Applied |
| --- | --- | --- |
| Gemini calls silently failing | Default model was `gemini-2.0-flash` (shut down June 1, 2026) and errors returned `null` silently | Upgraded to `gemini-3.1-flash-lite`, moved key to `x-goog-api-key` header, added `console.warn` + `llm_fallback_failed` timeline events |
| No OpenAI → Gemini failover | `if (hasOpenAi) ... else if (hasGemini)` stopped on OpenAI 429/timeout | Refactored into sequential provider failover |
| `address_update` via LLM lied | `llm.ts` dropped `line1`/`landmark`/`pincode`; `agent.ts` only sent text reply | Extracted shared `advanceAddressDraft()` for both deterministic & LLM paths |
| Invalid LLM `slot` printed `"undefined"` | Accepted any truthy `slot` string | Strict `morning \| afternoon \| evening` validation + partial `day_offset`/`slot` handling |
| Brand policy bypassed on LLM `prepaid` | LLM branch skipped `allowed_actions` check | Enforced `allowed_actions` for both `prepaid` and `address_update` |
| Non-address messages skipped Gemini | In `ADDRESS_ISSUE` threads, any text ≥ 6 chars became `line1` | Added `hasLine1Cue` check in `parseAddressDetails` + regression test |
| Live sandbox API mismatches | 4 paths/bodies differed from real sandbox docs | Aligned to `/v1/ndr`, `per_page`, `/payment-mode`, `/opt-out` + added contract test |
| Grader AWBs would 404 on mock Render | `USE_MOCK_TMS=true` only checked local mock | Added `EVAL_TMS_BASE_URL` routing + persistent `tms_base_url` in SQLite |

---

## Likely Interview Questions & Concise Answers

- **Why hybrid deterministic + LLM instead of pure LLM?** Cost (`₹0.75/rescue` vs. `₹10` ceiling), deterministic compliance (Sundays, pincodes, `STOP`, zero discounts), and sub-second latency on standard turns.
- **Can the LLM hallucinate a wrong reschedule or cancel an order?** No — it never writes directly to the TMS. Enums are validated, brand policies enforced, pincodes checked, Sundays rolled to Monday, and every write requires explicit customer `Yes` confirmation.
- **How is PII protected before external LLM calls?** `maskPii()` redacts phones, emails, customer name, house/street fragments, and 6-digit pincodes before prompt construction. Gemini keys go in the `x-goog-api-key` header, errors redact secrets, and **`Privacy log`** exposes every masked prompt.
- **How do you prevent duplicate reschedules when responses drop?** Deterministic SHA-256 `Idempotency-Key` (`awb|action|canonicalJson(payload)`). Retries resend the exact same key so the TMS deduplicates (proven by fault-injection test in [`tests/tmsClient.test.ts`](tests/tmsClient.test.ts)).
- **What happens if OpenAI or Gemini fails?** 6-second timeout per provider, automatic OpenAI → Gemini failover if both keys are set, visible `llm_fallback_failed` timeline logging, and graceful fallback to the multilingual clarification menu.
- **Why polling instead of webhooks?** Legacy TMS webhooks drop events; polling (50/page, Attempt-2 first, ≤30 req/min limiter) is the reliable source of truth.

---

## Quick Start & Commands

```bash
npm install
cp .env.example .env
# Optional: set OPENAI_API_KEY and/or GEMINI_API_KEY in .env
npm run build
npm run start
```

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
1. `POST /api/eval/conversations` with `{ "awb": "...", "tms_api_key": "..." }` → `{ "conversation_id": "...", "messages": [{ "text": "..." }] }`
2. `POST /api/eval/conversations/{id}/messages` with `{ "text": "..." }` → `{ "messages": [{ "text": "..." }] }`

### Key Ops Console & Audit Endpoints
- `GET /api/health` — service status, TMS mode, and active `llm_fallback` (`openai+gemini`, `openai`, `gemini`, or disabled)
- `GET /api/ops/metrics` — live KPIs (rescued %, freight saved, median resolve time, ₹ cost/rescue)
- `GET /api/ops/conversations` & `GET /api/ops/conversations/:id` — full thread, timeline, `voice_calls`, and `prompt_audits`
- `GET /api/ops/prompt-audits` — recent PII-masked LLM prompts and responses
- `GET /api/ops/eval-report` — latest 300-conversation benchmark JSON
- `POST /api/ops/conversations/:id/takeover` & `/ops-reply` — human desk takeover / release
- `POST /api/ops/conversations/:id/voice-call` — simulated outbound voice fallback
- `POST /api/ops/reminders/run` — single-reminder sweep
- `GET /api/brands` & `PUT /api/brands/:brand` — per-brand tone, languages, and allowed actions
- `GET /api/pincodes/:pincode` — pincode serviceability lookup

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
    mockTms.ts      # Fault-injecting TMS replica matching exact sandbox API contract
    worker.ts       # Attempt-2 prioritized poller + single-reminder sweep
    brands.ts       # Per-brand tone, allowed actions, languages, support phone
    store.ts        # node:sqlite persistence (conversations, timeline, audits, opt-outs)
    evalHooks.ts    # /api/eval/* automated grading hooks (with EVAL_TMS_BASE_URL routing)
    app.ts          # Express 5 API + health + static client serving
    config.ts       # Env loading and defaults
  client/           # React 19 + Vite Ops Console (queue, WhatsApp chat, timeline, modals)
tests/
  agent.test.ts     # Eval hooks, pincode rejection, STOP, landmark, EVAL_TMS_BASE_URL routing
  llm.test.ts       # No-key, OpenAI, Gemini header auth, failover, policy, ADDRESS_ISSUE routing
  safety.test.ts    # PII masking, guardrails, multilingual classifiers
  tmsClient.test.ts # Idempotency, dropped-write retry safety, pagination, sandbox contract
scripts/
  eval_harness.ts   # 300-conversation benchmark runner + INR cost model
```

---

## Deploy (Render / Docker)
Push to GitHub and connect to **Render** (uses `render.yaml` + `Dockerfile`). Ensure `ENABLE_EVAL_HOOKS=true` and `EVAL_TMS_BASE_URL=https://d2fx6o52qv8n2b.cloudfront.net` are set; add `GEMINI_API_KEY` and/or `OPENAI_API_KEY` to enable live LLM fallback. Leave `GEMINI_MODEL` unset (defaults to `gemini-3.1-flash-lite`).
