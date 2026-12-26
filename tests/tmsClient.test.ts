import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createMockTmsRouter } from '../src/server/mockTms.js';
import { AppStore } from '../src/server/store.js';
import { TmsClient, buildIdempotencyKey } from '../src/server/tmsClient.js';
import express from 'express';

test('buildIdempotencyKey is deterministic across key order', () => {
  const k1 = buildIdempotencyKey('DLV100', 'reattempt', { slot: 'evening', date: '2026-12-22' });
  const k2 = buildIdempotencyKey('DLV100', 'reattempt', { date: '2026-12-22', slot: 'evening' });
  assert.equal(k1, k2);
});

test('TmsClient retries 500s and NEVER double-books when write response is dropped', async () => {
  const app = express();
  app.use(express.json());
  const mock = createMockTmsRouter({
    errorRate500: 0,
    dropWriteResponseRate: 1.0, // Always drop the FIRST response AFTER succeeding!
    rateLimitPerMin: 100,
    ndrs: [],
  });
  app.use('/v1', mock.router);

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const addr = server.address() as { port: number };
  const store = new AppStore(':memory:');

  try {
    const client = new TmsClient({
      baseUrl: `http://127.0.0.1:${addr.port}`,
      apiKey: 'test-key',
      maxRetries: 3,
      baseDelayMs: 20,
      store,
    });

    const first = await client.scheduleReattempt('DLV999', { date: '2026-12-22', slot: 'evening' });
    assert.equal(first.ok, true);
    assert.equal(first.deduplicated, true, 'Retry after dropped response must hit TMS dedupe');

    const second = await client.scheduleReattempt('DLV999', { date: '2026-12-22', slot: 'evening' });
    assert.equal(second.ok, true);
    assert.equal(second.deduplicated, true, 'Local idempotency ledger must skip duplicate send');

    const recorded = mock.state.shipmentActions.get('DLV999') || [];
    assert.equal(recorded.length, 1, 'TMS must contain EXACTLY one re-attempt record');
  } finally {
    store.close();
    server.close();
  }
});

test('TmsClient paginates NDR feed across multiple pages', async () => {
  const app = express();
  app.use(express.json());
  const fakeNdrs = Array.from({ length: 120 }, (_, i) => ({
    ndr_id: `NDR${i}`,
    awb: `DLV${i}`,
    brand: 'boAt',
    reason_code: 'CUSTOMER_NOT_REACHABLE' as const,
    courier_remark: 'No answer',
    attempt_no: 1,
    attempted_at: new Date().toISOString(),
    payment_mode: 'COD' as const,
    cod_amount: 500,
    customer: { name: 'Test', phone: '9876543210', preferred_language: 'en' as const },
    address: { line1: '1 Main St', city: 'Pune', pincode: '411021' },
    items: [],
  }));
  const mock = createMockTmsRouter({
    errorRate500: 0,
    dropWriteResponseRate: 0,
    rateLimitPerMin: 100,
    ndrs: fakeNdrs,
  });
  app.use('/v1', mock.router);

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const addr = server.address() as { port: number };

  try {
    const client = new TmsClient({
      baseUrl: `http://127.0.0.1:${addr.port}`,
      apiKey: 'page-test',
      rateLimitPerMin: 100,
    });
    const all = await client.listAllNdrs({ pageSize: 50 });
    assert.equal(all.length, 120);
  } finally {
    server.close();
  }
});

test('TmsClient uses exact live sandbox endpoint paths, query params, and request bodies', async () => {
  const seen: Array<{ method: string; url: string; body: unknown; auth: string | null }> = [];
  const fetchImpl: typeof fetch = async (input, init) => {
    const url = String(input);
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    const headers = new Headers(init?.headers);
    seen.push({ method: init?.method || 'GET', url, body, auth: headers.get('authorization') });
    if (url.includes('/v1/ndr')) {
      return new Response(
        JSON.stringify({ items: [{ awb: 'DLV123', ndr_id: 'NDR123' }], page: 1, per_page: 50, next_page: null }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }
    return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  };

  const client = new TmsClient({
    baseUrl: 'http://sandbox.local',
    apiKey: 'sbx-key',
    rateLimitPerMin: 100,
    fetchImpl,
  });

  await client.listAllNdrs({ pageSize: 50 });
  await client.getNdrByAwb('DLV123');
  await client.scheduleReattempt('DLV123', { date: '2026-12-28', slot: 'morning', reason: 'Confirmed' });
  await client.updateAddress('DLV123', { line1: 'Flat 1', landmark: 'ATM', city: 'Pune', pincode: '411021' });
  await client.switchToPrepaid('DLV123', 499);
  await client.confirmRto('DLV123', 'Not needed');
  await client.recordOptOut('DLV123', 'ph_hash');

  assert.equal(seen[0].url, 'http://sandbox.local/v1/ndr?status=open&page=1&per_page=50');
  assert.equal(seen[0].auth, 'Bearer sbx-key');
  assert.equal(seen[1].url, 'http://sandbox.local/v1/ndr?awb=DLV123');
  assert.equal(seen[2].url, 'http://sandbox.local/v1/shipments/DLV123/reattempt');
  assert.deepEqual(seen[2].body, { date: '2026-12-28', slot: 'morning', note: 'Confirmed' });
  assert.equal(seen[3].url, 'http://sandbox.local/v1/shipments/DLV123/address');
  assert.deepEqual(seen[3].body, { line1: 'Flat 1', landmark: 'ATM', city: 'Pune', pincode: '411021' });
  assert.equal(seen[4].url, 'http://sandbox.local/v1/shipments/DLV123/payment-mode');
  assert.deepEqual(seen[4].body, { mode: 'prepaid' });
  assert.equal(seen[5].url, 'http://sandbox.local/v1/shipments/DLV123/rto');
  assert.deepEqual(seen[5].body, { reason: 'Not needed' });
  assert.equal(seen[6].url, 'http://sandbox.local/v1/shipments/DLV123/opt-out');
  assert.deepEqual(seen[6].body, {});
});
