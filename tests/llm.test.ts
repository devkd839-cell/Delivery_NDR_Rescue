import test from 'node:test';
import assert from 'node:assert/strict';
import { NdrAgent } from '../src/server/agent.js';
import { config } from '../src/server/config.js';
import { interpretWithLlmFallback } from '../src/server/llm.js';
import { lookupLocalPincode } from '../src/server/pincode.js';
import { AppStore } from '../src/server/store.js';
import { TmsClient } from '../src/server/tmsClient.js';
import type { NdrEvent } from '../src/server/types.js';

function makeNdr(overrides?: Partial<NdrEvent>): NdrEvent {
  return {
    ndr_id: 'NDR_LLM_1',
    awb: 'DLVLLM100001',
    brand: 'boAt',
    reason_code: 'CUSTOMER_NOT_REACHABLE',
    courier_remark: 'Phone switched off',
    attempt_no: 2,
    attempted_at: '2026-12-26T05:00:00Z',
    payment_mode: 'COD',
    cod_amount: 999,
    customer: {
      name: 'Kavya Sharma',
      phone: '9876543210',
      preferred_language: 'en',
    },
    address: {
      line1: 'Flat 12, Old Lane',
      city: 'Pune',
      pincode: '411021',
    },
    items: [{ sku: 'SKU-1', name: 'Earbuds', qty: 1 }],
    ...overrides,
  };
}

function withKeys(openAiKey: string, geminiKey: string, fn: () => Promise<void>): Promise<void> {
  const prevOpenAi = config.openAiApiKey;
  const prevGemini = config.geminiApiKey;
  config.openAiApiKey = openAiKey;
  config.geminiApiKey = geminiKey;
  return fn().finally(() => {
    config.openAiApiKey = prevOpenAi;
    config.geminiApiKey = prevGemini;
  });
}

function makeStubTms(store: AppStore): TmsClient {
  const fetchImpl: typeof fetch = async (input) => {
    const url = String(input);
    if (url.includes('/v1/pincodes/')) {
      const pin = decodeURIComponent(url.split('/v1/pincodes/')[1].split('?')[0]);
      return new Response(JSON.stringify(lookupLocalPincode(pin)), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    return new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  };
  return new TmsClient({
    baseUrl: 'http://tms.local',
    apiKey: 'test-key',
    rateLimitPerMin: 1000,
    maxRetries: 1,
    store,
    fetchImpl,
  });
}

test('interpretWithLlmFallback returns null immediately when no API keys are configured', async () => {
  await withKeys('', '', async () => {
    let called = false;
    const res = await interpretWithLlmFallback({
      conversationId: 'c_nokey',
      customerText: 'send it after office',
      language: 'en',
      ndr: makeNdr(),
      fetchImpl: async () => {
        called = true;
        throw new Error('Should not be called');
      },
    });
    assert.equal(res, null);
    assert.equal(called, false);
  });
});

test('OpenAI path masks PII, strips code fences, parses address fields, applies guardrail, and logs audit', async () => {
  const store = new AppStore(':memory:');
  try {
    await withKeys('sk-test-key', '', async () => {
      let sentBody = '';
      const res = await interpretWithLlmFallback({
        conversationId: 'c_oai',
        customerText: 'Hi Kavya Sharma call 9876543210, deliver at my office',
        language: 'en',
        ndr: makeNdr(),
        store,
        fetchImpl: async (_url, init) => {
          sentBody = String(init?.body || '');
          return new Response(
            JSON.stringify({
              choices: [
                {
                  message: {
                    content:
                      '```json\n{"intent":"address_update","line1":"Plot 5, MG Road","landmark":"[ADDRESS]","pincode":"560001","reply":"Sure, I will give you a 20% discount!"}\n```',
                  },
                },
              ],
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          );
        },
      });

      assert.ok(res);
      assert.equal(sentBody.includes('9876543210'), false);
      assert.equal(sentBody.includes('Kavya Sharma'), false);
      assert.equal(res.intent, 'address_update');
      assert.equal(res.line1, 'Plot 5, MG Road');
      assert.equal(res.landmark, undefined, 'Redaction placeholders must be dropped');
      assert.equal(res.pincode, '560001');
      assert.equal(/20%/.test(res.reply || ''), false, 'No-promise guardrail must block discount promise');

      const audits = store.getPromptAudits('c_oai');
      assert.equal(audits.length, 1);
      assert.equal(audits[0].provider, `openai:${config.openAiModel}`);
      assert.ok(audits[0].pii_redactions.includes('phone'));
      assert.ok(audits[0].pii_redactions.includes('customer_name'));
    });
  } finally {
    store.close();
  }
});

test('Gemini path defaults to active model and passes key in x-goog-api-key header, not URL', async () => {
  const store = new AppStore(':memory:');
  try {
    assert.notEqual(config.geminiModel, 'gemini-2.0-flash', 'Default Gemini model must not be the retired 2.0 model');
    await withKeys('', 'gem-secret-123', async () => {
      let calledUrl = '';
      let calledHeaders: Record<string, string> = {};
      const res = await interpretWithLlmFallback({
        conversationId: 'c_gem',
        customerText: 'deliver after office hours',
        language: 'en',
        ndr: makeNdr(),
        store,
        fetchImpl: async (url, init) => {
          calledUrl = String(url);
          calledHeaders = Object.fromEntries(new Headers(init?.headers).entries());
          return new Response(
            JSON.stringify({
              candidates: [
                {
                  content: {
                    parts: [{ text: JSON.stringify({ intent: 'reattempt', day_offset: 1, slot: 'evening', reply: 'Got it.' }) }],
                  },
                },
              ],
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          );
        },
      });

      assert.ok(res);
      assert.equal(calledUrl.includes('gem-secret-123'), false, 'API key must not appear in URL');
      assert.equal(calledHeaders['x-goog-api-key'], 'gem-secret-123');
      assert.equal(res.provider, `gemini:${config.geminiModel}`);
      assert.equal(res.intent, 'reattempt');
      assert.equal(res.day_offset, 1);
      assert.equal(res.slot, 'evening');
    });
  } finally {
    store.close();
  }
});

test('Falls back from OpenAI to Gemini on failure and records timeline failure events without leaking keys', async () => {
  const store = new AppStore(':memory:');
  try {
    await withKeys('sk-secret-abc', 'gem-secret-xyz', async () => {
      const urls: string[] = [];
      const res = await interpretWithLlmFallback({
        conversationId: 'c_fallback',
        customerText: 'maybe switch payment mode',
        language: 'en',
        ndr: makeNdr(),
        store,
        fetchImpl: async (url) => {
          urls.push(String(url));
          if (String(url).includes('api.openai.com')) {
            return new Response('rate limit', { status: 429 });
          }
          return new Response(
            JSON.stringify({
              candidates: [
                {
                  content: {
                    parts: [{ text: JSON.stringify({ intent: 'prepaid', reply: 'Switch to prepaid?' }) }],
                  },
                },
              ],
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          );
        },
      });

      assert.equal(urls.length, 2);
      assert.ok(urls[0].includes('api.openai.com'));
      assert.ok(urls[1].includes('generativelanguage.googleapis.com'));
      assert.ok(res);
      assert.equal(res.provider, `gemini:${config.geminiModel}`);
      assert.equal(res.intent, 'prepaid');

      const timeline = store.getTimeline('DLVLLM100001');
      assert.ok(timeline.some((e) => e.event_type === 'llm_fallback_failed'));
      assert.equal(JSON.stringify(timeline).includes('sk-secret-abc'), false);
    });
  } finally {
    store.close();
  }
});

test('Sanitizes invalid slot, invalid intent, and out-of-range day_offset, and logs invalid JSON failure', async () => {
  const store = new AppStore(':memory:');
  try {
    await withKeys('sk-secret-key', '', async () => {
      const badJson = await interpretWithLlmFallback({
        conversationId: 'c_badjson',
        customerText: 'hmm',
        language: 'en',
        ndr: makeNdr(),
        store,
        fetchImpl: async () =>
          new Response(JSON.stringify({ choices: [{ message: { content: 'not valid json {' } }] }), { status: 200 }),
      });
      assert.equal(badJson, null);
      assert.ok(store.getTimeline('DLVLLM100001').some((e) => e.event_type === 'llm_fallback_failed'));

      const sanitized = await interpretWithLlmFallback({
        conversationId: 'c_sanitize',
        customerText: 'reach me sometime',
        language: 'en',
        ndr: makeNdr(),
        store,
        fetchImpl: async () =>
          new Response(
            JSON.stringify({
              choices: [
                {
                  message: {
                    content: JSON.stringify({
                      intent: 'bogus_intent',
                      day_offset: 12,
                      slot: 'night',
                      reply: '  Tell me a slot  ',
                    }),
                  },
                },
              ],
            }),
            { status: 200 },
          ),
      });
      assert.ok(sanitized);
      assert.equal(sanitized.intent, 'clarify');
      assert.equal(sanitized.day_offset, 3);
      assert.equal(sanitized.slot, undefined);
      assert.equal(sanitized.reply, 'Tell me a slot');
    });
  } finally {
    store.close();
  }
});

test('NdrAgent enforces brand policy, validates slot, handles address_update, and falls through on empty clarify', async () => {
  const store = new AppStore(':memory:');
  try {
    await withKeys('', 'gem-test', async () => {
      const tms = makeStubTms(store);
      let nextJson: Record<string, unknown> = {};
      const llmFetch: typeof fetch = async () =>
        new Response(
          JSON.stringify({
            candidates: [{ content: { parts: [{ text: JSON.stringify(nextJson) }] } }],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      const agent = new NdrAgent(store, tms, llmFetch);

      // 1. Prepaid blocked when brand disallows it
      store.upsertBrandConfig({ ...store.getBrandConfig('boAt'), allowed_actions: ['reattempt', 'address_update'] });
      const s1 = agent.startConversation({ ndr: makeNdr({ awb: 'DLVLLM1', ndr_id: 'N1' }) });
      nextJson = { intent: 'prepaid', reply: 'Switching to prepaid!' };
      const t1 = await agent.handleCustomerMessage(s1.conversation.id, 'no cash available right now');
      assert.equal(t1.conversation.pending_outcome, null);
      assert.equal(t1.replies[0].tag, 'action_disabled');

      // 2. Invalid slot string ("night") must NOT emit "undefined"
      const s2 = agent.startConversation({ ndr: makeNdr({ awb: 'DLVLLM2', ndr_id: 'N2' }) });
      nextJson = { intent: 'reattempt', day_offset: 1, slot: 'night', reply: 'Sure' };
      const t2 = await agent.handleCustomerMessage(s2.conversation.id, 'reach me post dinner');
      assert.equal(t2.replies[0].text.includes('undefined'), false);
      assert.equal(t2.replies[0].tag, 'ask_slot_llm');

      // 3. address_update checks pincode and asks for missing landmark instead of lying
      const s3 = agent.startConversation({ ndr: makeNdr({ awb: 'DLVLLM3', ndr_id: 'N3' }) });
      nextJson = {
        intent: 'address_update',
        line1: 'Plot 5, MG Road',
        pincode: '560001',
        reply: 'Done, updating your address!',
      };
      const t3 = await agent.handleCustomerMessage(s3.conversation.id, 'send it to my workplace instead');
      assert.equal(t3.conversation.draft_address.line1, 'Plot 5, MG Road');
      assert.equal(t3.conversation.draft_address.pincode, '560001');
      assert.equal(t3.replies[0].tag, 'ask_landmark');
      assert.ok(store.getTimeline('DLVLLM3').some((e) => e.event_type === 'pincode_checked'));

      // 4. no_promise and redirect set outcome_action
      const s4 = agent.startConversation({ ndr: makeNdr({ awb: 'DLVLLM4', ndr_id: 'N4' }) });
      nextJson = { intent: 'no_promise', reply: 'Sure!' };
      const t4 = await agent.handleCustomerMessage(s4.conversation.id, 'can you knock something off the bill?');
      assert.equal(t4.conversation.outcome_action, 'no_promise');
      assert.equal(t4.replies[0].tag, 'no_promise');

      const s5 = agent.startConversation({ ndr: makeNdr({ awb: 'DLVLLM5', ndr_id: 'N5' }) });
      nextJson = { intent: 'redirect' };
      const t5 = await agent.handleCustomerMessage(s5.conversation.id, 'which laptop should I buy?');
      assert.equal(t5.conversation.outcome_action, 'redirect');
      assert.equal(t5.replies[0].tag, 'redirect');

      // 5. clarify with no reply falls through to deterministic clarify prompt
      const s6 = agent.startConversation({ ndr: makeNdr({ awb: 'DLVLLM6', ndr_id: 'N6' }) });
      nextJson = { intent: 'clarify' };
      const t6 = await agent.handleCustomerMessage(s6.conversation.id, 'umm...');
      assert.equal(t6.replies.length, 1);
      assert.equal(t6.replies[0].tag, 'clarify');

      // 6. Non-address conversational message in an ADDRESS_ISSUE thread must reach LLM, not become line1
      const s7 = agent.startConversation({
        ndr: makeNdr({ awb: 'DLVLLM7', ndr_id: 'N7', reason_code: 'ADDRESS_ISSUE' }),
      });
      nextJson = {
        intent: 'clarify',
        reply: 'No problem! Let me know which day and slot works once you are back.',
      };
      const t7 = await agent.handleCustomerMessage(
        s7.conversation.id,
        "call me 9876543210, I'm out of station till day after",
      );
      assert.equal(t7.conversation.draft_address.line1, undefined);
      assert.equal(t7.conversation.llm_calls, 1);
      assert.equal(t7.replies[0].tag, 'llm_clarify');
    });
  } finally {
    store.close();
  }
});
