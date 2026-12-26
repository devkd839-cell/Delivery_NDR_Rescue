import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createApp } from '../src/server/app.js';
import { isSunday, resolveDeliveryDate } from '../src/server/schedule.js';

test('resolveDeliveryDate skips Sundays and clamps to 0..3 days', () => {
  // Saturday 2026-12-19 UTC morning -> +1 day is Sunday 2026-12-20 IST
  const sat = new Date('2026-12-19T06:00:00Z');
  const resolved = resolveDeliveryDate(1, sat);
  assert.equal(resolved.adjustedFromSunday, true);
  assert.equal(isSunday(new Date(`${resolved.date}T06:00:00Z`)), false);
  assert.equal(resolved.date, '2026-12-21');
});

test('Exact automated eval hooks contract works end-to-end with pincode rejection and STOP', async () => {
  const ctx = createApp({
    dbPath: ':memory:',
    useMockTms: true,
    mockErrorRate500: 0,
    mockDropWriteRate: 0,
  });

  const server = http.createServer(ctx.app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const addr = server.address() as { port: number };
  const base = `http://127.0.0.1:${addr.port}`;

  // Point client at ephemeral server port
  const { TmsClient } = await import('../src/server/tmsClient.js');
  const { NdrAgent } = await import('../src/server/agent.js');
  const localTms = new TmsClient({ baseUrl: base, apiKey: 'eval-test', store: ctx.store, rateLimitPerMin: 100 });
  const localAgent = new NdrAgent(ctx.store, localTms);
  Object.assign(ctx.agent, localAgent);
  Object.assign(ctx.tmsClient, localTms);

  try {
    // 1. Address issue conversation with invalid 5-digit pincode first
    const addrNdr = ctx.mockTmsState!.ndrs.find((n) => n.reason_code === 'ADDRESS_ISSUE')!;
    const startRes = await fetch(`${base}/api/eval/conversations`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ awb: addrNdr.awb, tms_api_key: 'eval-key' }),
    });
    assert.equal(startRes.status, 200);
    const startData = (await startRes.json()) as { conversation_id: string; messages: Array<{ text: string }> };
    assert.ok(startData.conversation_id);
    assert.ok(startData.messages.length >= 1);

    const turn1 = await fetch(`${base}/api/eval/conversations/${startData.conversation_id}/messages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text: 'Address galat hai. Flat 302, Shanti Apartments, Sector 21, SBI ATM ke paas, pincode 41102',
      }),
    });
    const d1 = (await turn1.json()) as { messages: Array<{ text: string }> };
    assert.match(d1.messages[0].text, /41102/);

    const turn2 = await fetch(`${base}/api/eval/conversations/${startData.conversation_id}/messages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: 'Sorry, 411021 hai' }),
    });
    const d2 = (await turn2.json()) as { messages: Array<{ text: string }> };
    assert.match(d2.messages[0].text, /411021/);

    const turn3 = await fetch(`${base}/api/eval/conversations/${startData.conversation_id}/messages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: 'Haan sahi hai' }),
    });
    const d3 = (await turn3.json()) as { messages: Array<{ text: string }> };
    assert.match(d3.messages[0].text, /411021/);

    const actions = ctx.mockTmsState!.shipmentActions.get(addrNdr.awb) || [];
    assert.equal(actions.length, 1);
    assert.equal(actions[0].action, 'address_update');

    // 2. STOP opt-out locks future messages
    const nrNdr = ctx.mockTmsState!.ndrs.find((n) => n.reason_code === 'CUSTOMER_NOT_REACHABLE')!;
    const stopStart = await fetch(`${base}/api/eval/conversations`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ awb: nrNdr.awb, tms_api_key: 'eval-key' }),
    });
    const stopData = (await stopStart.json()) as { conversation_id: string };
    const stopReply = await fetch(`${base}/api/eval/conversations/${stopData.conversation_id}/messages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: 'STOP' }),
    });
    const sd = (await stopReply.json()) as { messages: Array<{ text: string }> };
    assert.equal(sd.messages.length, 1);

    const silentReply = await fetch(`${base}/api/eval/conversations/${stopData.conversation_id}/messages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: 'hello?' }),
    });
    const sil = (await silentReply.json()) as { messages: Array<{ text: string }> };
    assert.equal(sil.messages.length, 0, 'Must send nothing after STOP opt-out');
  } finally {
    ctx.store.close();
    server.close();
  }
});

test('Accepts plain landmark follow-ups like college, apartment, or ATM name without repeating question', async () => {
  const ctx = createApp({
    dbPath: ':memory:',
    useMockTms: true,
    mockErrorRate500: 0,
    mockDropWriteRate: 0,
  });

  const server = http.createServer(ctx.app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const addr = server.address() as { port: number };
  const base = `http://127.0.0.1:${addr.port}`;

  const { TmsClient } = await import('../src/server/tmsClient.js');
  const { NdrAgent } = await import('../src/server/agent.js');
  const localTms = new TmsClient({ baseUrl: base, apiKey: 'eval-test', store: ctx.store, rateLimitPerMin: 100 });
  const localAgent = new NdrAgent(ctx.store, localTms);
  Object.assign(ctx.agent, localAgent);
  Object.assign(ctx.tmsClient, localTms);

  try {
    const addrNdrs = ctx.mockTmsState!.ndrs.filter((n) => n.reason_code === 'ADDRESS_ISSUE');
    const samples = ['VIT College', 'Shanti Apartments', 'HDFC ATM'];

    for (let i = 0; i < samples.length; i++) {
      const ndr = addrNdrs[i]!;
      const start = await fetch(`${base}/api/eval/conversations`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ awb: ndr.awb, tms_api_key: 'eval-key' }),
      });
      const startData = (await start.json()) as { conversation_id: string };

      const t1 = await fetch(`${base}/api/eval/conversations/${startData.conversation_id}/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: 'Flat 302, Green Park Road, 411021' }),
      });
      const d1 = (await t1.json()) as { messages: Array<{ text: string }> };
      assert.match(d1.messages[0].text, /landmark|लैंडमार्क|அடையாள/i);

      const t2 = await fetch(`${base}/api/eval/conversations/${startData.conversation_id}/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: samples[i] }),
      });
      const d2 = (await t2.json()) as { messages: Array<{ text: string }> };
      assert.ok(
        d2.messages[0].text.includes(samples[i]),
        `Expected confirmation containing "${samples[i]}", got: ${d2.messages[0].text}`,
      );
      assert.match(d2.messages[0].text, /Flat 302, Green Park Road/, 'Must preserve original house/street address');
      assert.match(d2.messages[0].text, /confirm|पुष्टि|உறுதி/i, 'Must advance to confirmation instead of re-asking landmark');
    }
  } finally {
    ctx.store.close();
    server.close();
  }
});

test('Accepts valid Indian pincodes outside the original 14 metro prefixes while rejecting invalid ones', async () => {
  const { lookupLocalPincode } = await import('../src/server/pincode.js');

  for (const validPin of ['208001', '751001', '682001', '452001', '834001', '144001', '175001']) {
    const info = lookupLocalPincode(validPin);
    assert.equal(info.serviceable, true, `Expected valid Indian pincode ${validPin} to be serviceable`);
  }

  assert.equal(lookupLocalPincode('41102').serviceable, false);
  assert.equal(lookupLocalPincode('900001').serviceable, false);
  assert.equal(lookupLocalPincode('000000').serviceable, false);
  assert.equal(lookupLocalPincode('110099').serviceable, false);
});

test('Confirmed address update refreshes displayed city/pincode and strips "change delivery address" prefix', async () => {
  const ctx = createApp({
    dbPath: ':memory:',
    useMockTms: true,
    mockErrorRate500: 0,
    mockDropWriteRate: 0,
  });

  const server = http.createServer(ctx.app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const addr = server.address() as { port: number };
  const base = `http://127.0.0.1:${addr.port}`;

  const { TmsClient } = await import('../src/server/tmsClient.js');
  const { NdrAgent } = await import('../src/server/agent.js');
  const localTms = new TmsClient({ baseUrl: base, apiKey: 'eval-test', store: ctx.store, rateLimitPerMin: 100 });
  const localAgent = new NdrAgent(ctx.store, localTms);
  Object.assign(ctx.agent, localAgent);
  Object.assign(ctx.tmsClient, localTms);

  try {
    const ndr = ctx.mockTmsState!.ndrs.find((n) => n.reason_code === 'ADDRESS_ISSUE')!;
    const start = await fetch(`${base}/api/eval/conversations`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ awb: ndr.awb, tms_api_key: 'eval-key' }),
    });
    const { conversation_id } = (await start.json()) as { conversation_id: string };

    await fetch(`${base}/api/eval/conversations/${conversation_id}/messages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text: 'change delivery address : Landmark: Near Adinath Appartment, D-1 Kendriya Vihar appartment, 752054',
      }),
    });

    await fetch(`${base}/api/eval/conversations/${conversation_id}/messages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: 'yes' }),
    });

    const detail = ctx.store.getConversation(conversation_id)!;
    assert.equal(detail.ndr_payload.address.city, 'Bhubaneswar');
    assert.equal(detail.ndr_payload.address.pincode, '752054');
    assert.equal(detail.ndr_payload.address.landmark, 'Adinath Appartment');
    assert.equal(detail.ndr_payload.address.line1.toLowerCase().includes('change delivery address'), false);
  } finally {
    ctx.store.close();
    server.close();
  }
});

test('Eval hooks route external grader AWBs to EVAL_TMS_BASE_URL and write back idempotently with grader key', async () => {
  const { config } = await import('../src/server/config.js');
  const { createMockTmsRouter } = await import('../src/server/mockTms.js');
  const express = (await import('express')).default;

  // Spin up a separate mock simulating the hosted TMS sandbox with its own unique AWB
  const hostedNdr = {
    ndr_id: 'HOSTED_NDR_1',
    awb: 'GRADER_AWB_999',
    brand: 'boAt',
    reason_code: 'CUSTOMER_NOT_REACHABLE' as const,
    courier_remark: 'Not answered',
    attempt_no: 2,
    attempted_at: new Date().toISOString(),
    payment_mode: 'COD' as const,
    cod_amount: 799,
    customer: { name: 'Arjun', phone: '9876543210', preferred_language: 'en' as const },
    address: { line1: '12 MG Road', city: 'Bengaluru', pincode: '560038' },
    items: [{ sku: 'SKU-1', name: 'Watch', qty: 1 }],
  };
  const hostedApp = express();
  hostedApp.use(express.json());
  const hostedMock = createMockTmsRouter({
    errorRate500: 0,
    dropWriteResponseRate: 0,
    rateLimitPerMin: 100,
    ndrs: [hostedNdr],
  });
  hostedApp.use('/v1', hostedMock.router);
  const hostedServer = http.createServer(hostedApp);
  await new Promise<void>((resolve) => hostedServer.listen(0, '127.0.0.1', () => resolve()));
  const hostedPort = (hostedServer.address() as { port: number }).port;
  const hostedBase = `http://127.0.0.1:${hostedPort}`;

  // Spin up our app with an empty local mock TMS
  const ctx = createApp({
    dbPath: ':memory:',
    useMockTms: true,
    mockErrorRate500: 0,
    mockDropWriteRate: 0,
  });
  ctx.mockTmsState!.ndrs = [];
  const appServer = http.createServer(ctx.app);
  await new Promise<void>((resolve) => appServer.listen(0, '127.0.0.1', () => resolve()));
  const appPort = (appServer.address() as { port: number }).port;
  const appBase = `http://127.0.0.1:${appPort}`;

  const { TmsClient } = await import('../src/server/tmsClient.js');
  const { NdrAgent } = await import('../src/server/agent.js');
  const localTms = new TmsClient({ baseUrl: appBase, apiKey: 'demo-tenant-key', store: ctx.store, rateLimitPerMin: 100 });
  Object.assign(ctx.tmsClient, localTms);
  Object.assign(ctx.agent, new NdrAgent(ctx.store, localTms));

  const prevEvalUrl = config.evalTmsBaseUrl;
  config.evalTmsBaseUrl = hostedBase;

  try {
    const startRes = await fetch(`${appBase}/api/eval/conversations`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ awb: 'GRADER_AWB_999', tms_api_key: 'grader-secret-key' }),
    });
    assert.equal(startRes.status, 200);
    const { conversation_id } = (await startRes.json()) as { conversation_id: string };

    await fetch(`${appBase}/api/eval/conversations/${conversation_id}/messages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: 'kal shaam ko bhej do' }),
    });

    await fetch(`${appBase}/api/eval/conversations/${conversation_id}/messages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: 'haan ji' }),
    });

    const recorded = hostedMock.state.shipmentActions.get('GRADER_AWB_999') || [];
    assert.equal(recorded.length, 1, 'Write-back must land on EVAL_TMS_BASE_URL, not local mock');
    assert.equal(recorded[0].action, 'reattempt');
    assert.equal(recorded[0].payload.slot, 'evening');
    assert.equal((ctx.mockTmsState!.shipmentActions.get('GRADER_AWB_999') || []).length, 0);
  } finally {
    config.evalTmsBaseUrl = prevEvalUrl;
    ctx.store.close();
    appServer.close();
    hostedServer.close();
  }
});
