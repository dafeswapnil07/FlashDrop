import assert from 'node:assert/strict';
import http from 'node:http';
import crypto from 'node:crypto';
import { createDatabase } from '../server/src/db/index.js';
import { createApp } from '../server/src/app.js';
import { createReservationWorker } from '../server/src/workers/reservationWorker.js';

const agent = new http.Agent({ keepAlive: true, maxSockets: 128 });

function api(baseUrl, path, options = {}) {
  return new Promise((resolve, reject) => {
    const url = new URL(`${baseUrl}${path}`);
    const req = http.request(
      {
        hostname: url.hostname,
        port: url.port,
        path: url.pathname + url.search,
        method: options.method || 'GET',
        agent,
        headers: {
          'Content-Type': 'application/json',
          ...(options.headers || {}),
        },
      },
      (res) => {
        let raw = '';
        res.on('data', (chunk) => {
          raw += chunk;
        });
        res.on('end', () => {
          resolve({ status: res.statusCode, body: raw ? JSON.parse(raw) : {} });
        });
      }
    );
    req.on('error', reject);
    if (options.body) req.write(options.body);
    req.end();
  });
}

async function runStressBenchmark() {
  const db = createDatabase({ databaseUrl: '', sqlitePath: ':memory:' });
  await db.init();
  const app = createApp(db, { clientDistPath: '__nonexistent__', enableRateLimit: false });
  const server = http.createServer(app);

  await new Promise((resolve) => server.listen(0, '127.0.0.1', 1024, resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  try {
    const adminLogin = await api(baseUrl, '/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: 'admin@flashdrop.io', password: 'FlashDrop@Admin2026' }),
    });
    const adminToken = adminLogin.body.token;

    const custLogin = await api(baseUrl, '/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: 'aarav@flashdrop.io', password: 'Customer@123' }),
    });
    const custToken = custLogin.body.token;

    // Benchmark 1: 500 simultaneous purchases for 100 units
    const p100 = await api(baseUrl, '/api/products', {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        name: 'Benchmark Phone 100',
        description: '500-concurrent stress test product',
        price: 39999,
        stock: 100,
        category: 'Smartphones',
      }),
    });
    const prodId = p100.body.product.id;

    const t0 = performance.now();
    const res500 = await Promise.all(
      Array.from({ length: 500 }, (_, i) =>
        api(baseUrl, '/api/orders', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${custToken}`,
            'Idempotency-Key': `bench-500-${i}-${crypto.randomUUID()}`,
          },
          body: JSON.stringify({
            items: [{ productId: prodId, quantity: 1 }],
            shippingAddress: 'Stress Test Address',
          }),
        })
      )
    );
    const ms500 = Math.round(performance.now() - t0);
    const wins500 = res500.filter((r) => r.status === 201).length;
    const conflicts500 = res500.filter((r) => r.status === 409).length;
    assert.equal(wins500, 100);
    assert.equal(conflicts500, 400);

    // Benchmark 2: 20 simultaneous idempotent retries
    const p20 = await api(baseUrl, '/api/products', {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        name: 'Idempotency Phone',
        description: '20-retry idempotency benchmark',
        price: 19999,
        stock: 10,
        category: 'Smartphones',
      }),
    });
    const sharedKey = `bench-idem-${crypto.randomUUID()}`;
    const t1 = performance.now();
    const resIdem = await Promise.all(
      Array.from({ length: 20 }, () =>
        api(baseUrl, '/api/orders', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${custToken}`,
            'Idempotency-Key': sharedKey,
          },
          body: JSON.stringify({
            items: [{ productId: p20.body.product.id, quantity: 1 }],
            shippingAddress: 'Idempotency Address',
          }),
        })
      )
    );
    const msIdem = Math.round(performance.now() - t1);
    const uniqueOrderIds = new Set(resIdem.map((r) => r.body.order.id));
    assert.equal(uniqueOrderIds.size, 1);

    // Benchmark 3: Dual worker expiry race
    const resExp = await api(baseUrl, '/api/reservations', {
      method: 'POST',
      headers: { Authorization: `Bearer ${custToken}` },
      body: JSON.stringify({ productId: p20.body.product.id, quantity: 2, ttlMs: -1000 }),
    });
    assert.equal(resExp.status, 201);
    const w1 = createReservationWorker(db);
    const w2 = createReservationWorker(db);
    const [w1Out, w2Out] = await Promise.all([w1.runOnce(), w2.runOnce()]);
    assert.equal(w1Out.released + w2Out.released, 1);

    console.log('=== FlashDrop Concurrency Stress Benchmark ===');
    console.log(`Engine: ${db.engine}`);
    console.log(`500 simultaneous purchases (100 stock): ${wins500} succeeded (201), ${conflicts500} rejected (409) in ${ms500} ms`);
    console.log(`20 simultaneous identical Idempotency-Key retries: ${uniqueOrderIds.size} order created in ${msIdem} ms`);
    console.log(`2 concurrent expiry workers on 1 expired reservation: ${w1Out.released + w2Out.released} release executed`);
  } finally {
    agent.destroy();
    await new Promise((resolve) => server.close(resolve));
    await db.close();
  }
}

runStressBenchmark();
