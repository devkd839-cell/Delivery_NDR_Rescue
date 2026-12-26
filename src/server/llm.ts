import { config } from './config.js';
import { enforceNoPromiseGuardrail, maskPii } from './safety.js';
import type { AppStore } from './store.js';
import type { DeliverySlot, Language, NdrEvent } from './types.js';

export type LlmIntent =
  | 'reattempt'
  | 'address_update'
  | 'prepaid'
  | 'rto'
  | 'redirect'
  | 'no_promise'
  | 'clarify';

export interface LlmInterpretation {
  intent: LlmIntent;
  day_offset?: number;
  slot?: DeliverySlot;
  line1?: string;
  landmark?: string;
  pincode?: string;
  reply?: string;
  provider: string;
}

const VALID_INTENTS = new Set<LlmIntent>([
  'reattempt',
  'address_update',
  'prepaid',
  'rto',
  'redirect',
  'no_promise',
  'clarify',
]);

const VALID_SLOTS = new Set<DeliverySlot>(['morning', 'afternoon', 'evening']);
const REDACTION_PLACEHOLDER_RE = /\[(?:PHONE|EMAIL|ADDRESS|PINCODE|CUSTOMER)\]/i;

function normalizeStringField(val: unknown): string | undefined {
  if (typeof val !== 'string') return undefined;
  const trimmed = val.trim();
  if (!trimmed || REDACTION_PLACEHOLDER_RE.test(trimmed)) return undefined;
  return trimmed;
}

function stripJsonCodeFence(raw: string): string {
  const trimmed = raw.trim();
  const match = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return match ? match[1].trim() : trimmed;
}

function sanitizeErrorMessage(err: unknown, secrets: string[]): string {
  let msg = err instanceof Error ? err.message : String(err);
  for (const secret of secrets) {
    if (secret) msg = msg.split(secret).join('[REDACTED]');
  }
  return msg.slice(0, 200);
}

interface ProviderAttemptResult {
  provider: string;
  rawContent?: string;
  error?: string;
}

async function callOpenAi(params: {
  fetchFn: typeof fetch;
  systemPrompt: string;
  userPrompt: string;
  apiKey: string;
  model: string;
}): Promise<ProviderAttemptResult> {
  const provider = `openai:${params.model}`;
  try {
    const res = await params.fetchFn('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${params.apiKey}`,
      },
      body: JSON.stringify({
        model: params.model,
        temperature: 0.1,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: params.systemPrompt },
          { role: 'user', content: params.userPrompt },
        ],
      }),
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) {
      return { provider, error: `HTTP ${res.status}` };
    }
    const data = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
    const rawContent = data.choices?.[0]?.message?.content?.trim() || '';
    if (!rawContent) {
      return { provider, error: 'Empty response content' };
    }
    return { provider, rawContent };
  } catch (err) {
    return { provider, error: sanitizeErrorMessage(err, [params.apiKey]) };
  }
}

async function callGemini(params: {
  fetchFn: typeof fetch;
  systemPrompt: string;
  userPrompt: string;
  apiKey: string;
  model: string;
}): Promise<ProviderAttemptResult> {
  const provider = `gemini:${params.model}`;
  try {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(params.model)}:generateContent`;
    const res = await params.fetchFn(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': params.apiKey,
      },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: params.systemPrompt }] },
        contents: [{ role: 'user', parts: [{ text: params.userPrompt }] }],
        generationConfig: { responseMimeType: 'application/json', temperature: 0.1 },
      }),
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) {
      return { provider, error: `HTTP ${res.status}` };
    }
    const data = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const rawContent = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || '';
    if (!rawContent) {
      return { provider, error: 'Empty response content' };
    }
    return { provider, rawContent };
  } catch (err) {
    return { provider, error: sanitizeErrorMessage(err, [params.apiKey]) };
  }
}

/**
 * Optional LLM fallback strictly for ambiguous customer turns.
 * Every prompt passes through maskPii() BEFORE leaving the server, and every reply
 * passes through enforceNoPromiseGuardrail(). Audits and failures are recorded for ops review.
 */
export async function interpretWithLlmFallback(params: {
  conversationId: string;
  customerText: string;
  language: Language;
  ndr: NdrEvent;
  store?: AppStore;
  fetchImpl?: typeof fetch;
}): Promise<LlmInterpretation | null> {
  const hasOpenAi = Boolean(config.openAiApiKey);
  const hasGemini = Boolean(config.geminiApiKey);
  if (!hasOpenAi && !hasGemini) return null;

  const fetchFn = params.fetchImpl ?? globalThis.fetch;
  const { masked, redactions } = maskPii(params.customerText, {
    customerName: params.ndr.customer.name,
    phone: params.ndr.customer.phone,
    addressLine1: params.ndr.address.line1,
    pincode: params.ndr.address.pincode,
  });

  const systemPrompt = [
    'You are an NDR delivery rescue assistant for Dellivery in India.',
    'Classify the customer message into JSON with keys: intent (reattempt|address_update|prepaid|rto|redirect|no_promise|clarify), day_offset (integer 0-3 when mentioned), slot (morning|afternoon|evening when mentioned), line1 (optional updated street/house address), landmark (optional nearby landmark), pincode (optional 6-digit pincode), reply (short polite reply in the requested language).',
    'Hard rules: NEVER promise refunds, discounts, cashback, or free delivery. Never schedule Sundays. Keep replies concise (1-2 sentences). Never invent or echo redaction placeholders like [ADDRESS], [PHONE], or [PINCODE] inside extracted fields.',
  ].join(' ');

  const userPrompt = JSON.stringify({
    brand: params.ndr.brand,
    reason_code: params.ndr.reason_code,
    language: params.language,
    payment_mode: params.ndr.payment_mode,
    customer_message_masked: masked,
  });

  const attempts: Array<() => Promise<ProviderAttemptResult>> = [];
  if (hasOpenAi) {
    attempts.push(() =>
      callOpenAi({
        fetchFn,
        systemPrompt,
        userPrompt,
        apiKey: config.openAiApiKey,
        model: config.openAiModel,
      }),
    );
  }
  if (hasGemini) {
    attempts.push(() =>
      callGemini({
        fetchFn,
        systemPrompt,
        userPrompt,
        apiKey: config.geminiApiKey,
        model: config.geminiModel,
      }),
    );
  }

  for (const runAttempt of attempts) {
    const result = await runAttempt();
    if (!result.rawContent) {
      const errorMsg = result.error || 'Unknown error';
      console.warn(`[llm] ${result.provider} failed for ${params.conversationId}: ${errorMsg}`);
      params.store?.addTimelineEvent({
        awb: params.ndr.awb,
        conversation_id: params.conversationId,
        event_type: 'llm_fallback_failed',
        actor: 'system',
        summary: `LLM fallback provider ${result.provider} failed (${errorMsg}).`,
        metadata: { provider: result.provider, error: errorMsg },
      });
      continue;
    }

    let parsed: Record<string, unknown>;
    try {
      const jsonText = stripJsonCodeFence(result.rawContent);
      const rawParsed = JSON.parse(jsonText);
      if (!rawParsed || typeof rawParsed !== 'object' || Array.isArray(rawParsed)) {
        throw new Error('Response JSON is not an object');
      }
      parsed = rawParsed as Record<string, unknown>;
    } catch (err) {
      const errorMsg = sanitizeErrorMessage(err, [config.openAiApiKey, config.geminiApiKey]);
      console.warn(`[llm] ${result.provider} returned invalid JSON for ${params.conversationId}: ${errorMsg}`);
      params.store?.addTimelineEvent({
        awb: params.ndr.awb,
        conversation_id: params.conversationId,
        event_type: 'llm_fallback_failed',
        actor: 'system',
        summary: `LLM fallback provider ${result.provider} returned invalid JSON (${errorMsg}).`,
        metadata: { provider: result.provider, error: errorMsg },
      });
      continue;
    }

    const intent: LlmIntent =
      typeof parsed.intent === 'string' && VALID_INTENTS.has(parsed.intent as LlmIntent)
        ? (parsed.intent as LlmIntent)
        : 'clarify';
    const dayOffset =
      typeof parsed.day_offset === 'number' && Number.isFinite(parsed.day_offset)
        ? Math.max(0, Math.min(3, Math.round(parsed.day_offset)))
        : undefined;
    const rawSlot = typeof parsed.slot === 'string' ? parsed.slot.trim().toLowerCase() : undefined;
    const slot: DeliverySlot | undefined =
      rawSlot && VALID_SLOTS.has(rawSlot as DeliverySlot) ? (rawSlot as DeliverySlot) : undefined;
    const line1 = normalizeStringField(parsed.line1);
    const landmark = normalizeStringField(parsed.landmark);
    const pincode = normalizeStringField(parsed.pincode);
    const rawReply = typeof parsed.reply === 'string' && parsed.reply.trim() ? parsed.reply.trim() : undefined;
    const safeReply = rawReply ? enforceNoPromiseGuardrail(rawReply, params.language).text : undefined;

    params.store?.addPromptAudit({
      conversation_id: params.conversationId,
      provider: result.provider,
      masked_prompt: userPrompt,
      pii_redactions: redactions,
      response_preview: (safeReply || JSON.stringify(parsed)).slice(0, 240),
      cost_inr: config.llmEstCallCostInr,
    });

    return {
      intent,
      day_offset: dayOffset,
      slot,
      line1,
      landmark,
      pincode,
      reply: safeReply,
      provider: result.provider,
    };
  }

  return null;
}
