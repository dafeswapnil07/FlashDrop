import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import crypto from 'node:crypto';
import { createDatabase } from '../src/db/index.js';
import { createApp } from '../src/app.js';
import { createReservationWorker } from '../src/workers/reservationWorker.js';

let db;
let server;
let baseUrl;
let adminToken;
let customerTokens = [];

const agent = new http.Agent({ keepAlive: true, maxSockets: 128 });

function api(path, options = {}) {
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
          try {
            resolve({
              status: res.statusCode,
              headers: res.headers,
              body: raw ? JSON.parse(raw) : {},
            });
          } catch (err) {
            reject(err);
          }
        });
      }
    );
    req.on('error', reject);
    if (options.body) req.write(options.body);
    req.end();
  });
}

before(async () => {
  db = createDatabase({ databaseUrl: '', sqlitePath: ':memory:' });
  await db.init();
  const app = createApp(db, {
    clientDistPath: '__nonexistent__',
    enableRateLimit: false,
  });
  server = http.createServer(app);

  await new Promise((resolve) => {
    server.listen(0, '127.0.0.1', 1024, () => {
      baseUrl = `http://127.0.0.1:${server.address().port}`;
      resolve();
    });
  });
});

beforeEach(async () => {
  await db.resetSeedData();

  const adminLogin = await api('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({
      email: 'admin@flashdrop.io',
      password: 'FlashDrop@Admin2026',
    }),
  });
  assert.equal(adminLogin.status, 200);
  adminToken = adminLogin.body.token;

  const custLogin = await api('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({
      email: 'aarav@flashdrop.io',
      password: 'Customer@123',
    }),
  });
  assert.equal(custLogin.status, 200);
  customerTokens = [custLogin.body.token];
});

after(async () => {
  agent.destroy();
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
  if (db) {
    await db.close();
  }
});

describe('FlashDrop API, RBAC & Concurrency Stress Suite', () => {
  it('enforces RBAC on admin endpoints and validates health check', async () => {
    const health = await api('/api/health');
    assert.equal(health.status, 200);
    assert.equal(health.body.ok, true);

    const custAttempt = await api('/api/admin/dashboard', {
      headers: { Authorization: `Bearer ${customerTokens[0]}` },
    });
    assert.equal(custAttempt.status, 403);

    const unauthAttempt = await api('/api/products', {
      method: 'POST',
      body: JSON.stringify({ name: 'Unauthorized' }),
    });
    assert.equal(unauthAttempt.status, 401);
  });

  it('Scenario 1: handles 500 simultaneous purchase attempts for 100 units without overselling', async () => {
    const createProd = await api('/api/products', {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        name: 'StressTest Smartphone 100',
        description: '500 concurrent requests test unit',
        price: 29999,
        stock: 100,
        category: 'Smartphones',
      }),
    });
    assert.equal(createProd.status, 201);
    const productId = createProd.body.product.id;

    const attempts = Array.from({ length: 500 }, (_, i) =>
      api('/api/orders', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${customerTokens[0]}`,
          'Idempotency-Key': `stress-500-${i}-${crypto.randomUUID()}`,
        },
        body: JSON.stringify({
          items: [{ productId, quantity: 1 }],
          shippingAddress: 'Hostel 4, GCOEA Campus, Amravati',
          simulateOutcome: 'success',
        }),
      })
    );

    const results = await Promise.all(attempts);
    const succeeded = results.filter((r) => r.status === 201);
    const conflicts = results.filter((r) => r.status === 409);

    assert.equal(succeeded.length, 100, 'Exactly 100 orders must succeed');
    assert.equal(conflicts.length, 400, 'Remaining 400 requests must get 409 Conflict');

    const prodAfter = await api(`/api/products/${productId}`);
    assert.equal(prodAfter.body.product.stock, 0);
    assert.equal(prodAfter.body.product.soldStock, 100);
    assert.equal(prodAfter.body.product.reservedStock, 0);

    const uniqueKeys = new Set(succeeded.map((r) => r.body.order.idempotencyKey));
    assert.equal(uniqueKeys.size, 100);
  });

  it('Scenario 2: handles 100 simultaneous purchase attempts for 10 units', async () => {
    const createProd = await api('/api/products', {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        name: 'StressTest Earbuds 10',
        description: '100 concurrent requests test unit',
        price: 4999,
        stock: 10,
        category: 'Audio',
      }),
    });
    const productId = createProd.body.product.id;

    const results = await Promise.all(
      Array.from({ length: 100 }, (_, i) =>
        api('/api/orders', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${customerTokens[0]}`,
            'Idempotency-Key': `stress-100-${i}`,
          },
          body: JSON.stringify({
            items: [{ productId, quantity: 1 }],
            shippingAddress: 'Block C, Tech Park',
            simulateOutcome: 'success',
          }),
        })
      )
    );

    assert.equal(results.filter((r) => r.status === 201).length, 10);
    assert.equal(results.filter((r) => r.status === 409).length, 90);

    const prodAfter = await api(`/api/products/${productId}`);
    assert.equal(prodAfter.body.product.stock, 0);
    assert.equal(prodAfter.body.product.soldStock, 10);
  });

  it('Scenario 3: deduplicates 20 concurrent requests sharing the same Idempotency-Key and rejects payload mismatch', async () => {
    const productsRes = await api('/api/products');
    const targetProduct = productsRes.body.products[0];
    const initialStock = targetProduct.stock;
    const sharedKey = `idem-key-${crypto.randomUUID()}`;

    const results = await Promise.all(
      Array.from({ length: 20 }, () =>
        api('/api/orders', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${customerTokens[0]}`,
            'Idempotency-Key': sharedKey,
          },
          body: JSON.stringify({
            items: [{ productId: targetProduct.id, quantity: 2 }],
            shippingAddress: '221B Baker Street, Suite 4',
            simulateOutcome: 'success',
          }),
        })
      )
    );

    assert.ok(results.every((r) => r.status === 201));
    const orderIds = new Set(results.map((r) => r.body.order.id));
    assert.equal(orderIds.size, 1, 'All 20 retries must reference the exact same single order');

    const prodAfter = await api(`/api/products/${targetProduct.id}`);
    assert.equal(prodAfter.body.product.stock, initialStock - 2);

    // Same key with different payload must return 409 IDEMPOTENCY_CONFLICT
    const mismatch = await api('/api/orders', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${customerTokens[0]}`,
        'Idempotency-Key': sharedKey,
      },
      body: JSON.stringify({
        items: [{ productId: targetProduct.id, quantity: 5 }],
        shippingAddress: '221B Baker Street, Suite 4',
        simulateOutcome: 'success',
      }),
    });
    assert.equal(mismatch.status, 409);
    assert.equal(mismatch.body.error.code, 'IDEMPOTENCY_CONFLICT');
  });

  it('Scenario 4: simulated payment failure releases reserved inventory exactly once', async () => {
    const productsRes = await api('/api/products');
    const target = productsRes.body.products[0];
    const initialStock = target.stock;

    const reserveRes = await api('/api/reservations', {
      method: 'POST',
      headers: { Authorization: `Bearer ${customerTokens[0]}` },
      body: JSON.stringify({ productId: target.id, quantity: 3 }),
    });
    assert.equal(reserveRes.status, 201);
    const reservationId = reserveRes.body.reservation.id;

    const midProd = await api(`/api/products/${target.id}`);
    assert.equal(midProd.body.product.stock, initialStock - 3);
    assert.equal(midProd.body.product.reservedStock, 3);

    const failCheckout = await api('/api/orders', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${customerTokens[0]}`,
        'Idempotency-Key': `pay-fail-${crypto.randomUUID()}`,
      },
      body: JSON.stringify({
        reservationId,
        shippingAddress: 'Campus Gate 2, Amravati',
        simulateOutcome: 'failure',
      }),
    });
    assert.equal(failCheckout.status, 402);
    assert.equal(failCheckout.body.error.code, 'PAYMENT_FAILED');

    const finalProd = await api(`/api/products/${target.id}`);
    assert.equal(finalProd.body.product.stock, initialStock);
    assert.equal(finalProd.body.product.reservedStock, 0);
    assert.equal(finalProd.body.product.soldStock, 0);
  });

  it('Scenario 5: two concurrent expiry workers release an expired reservation only once', async () => {
    const productsRes = await api('/api/products');
    const target = productsRes.body.products[0];
    const initialStock = target.stock;

    // Create reservation that expires immediately (-5000ms)
    const reserveRes = await api('/api/reservations', {
      method: 'POST',
      headers: { Authorization: `Bearer ${customerTokens[0]}` },
      body: JSON.stringify({ productId: target.id, quantity: 4, ttlMs: -5000 }),
    });
    assert.equal(reserveRes.status, 201);

    const workerA = createReservationWorker(db);
    const workerB = createReservationWorker(db);

    const [resA, resB] = await Promise.all([workerA.runOnce(), workerB.runOnce()]);
    assert.equal(resA.released + resB.released, 1, 'Exactly one worker may release the reservation');

    const prodAfter = await api(`/api/products/${target.id}`);
    assert.equal(prodAfter.body.product.stock, initialStock);
    assert.equal(prodAfter.body.product.reservedStock, 0);
  });

  it('Scenario 6: rejects purchase exceeding available inventory with 409 Conflict', async () => {
    const productsRes = await api('/api/products');
    const target = productsRes.body.products[0];
    const initialStock = target.stock;

    const excessive = await api('/api/orders', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${customerTokens[0]}`,
        'Idempotency-Key': `excess-${crypto.randomUUID()}`,
      },
      body: JSON.stringify({
        items: [{ productId: target.id, quantity: initialStock + 10 }],
        shippingAddress: 'Main Road, Pune',
        simulateOutcome: 'success',
      }),
    });
    assert.equal(excessive.status, 409);
    assert.equal(excessive.body.error.code, 'INSUFFICIENT_STOCK');

    const prodAfter = await api(`/api/products/${target.id}`);
    assert.equal(prodAfter.body.product.stock, initialStock);
    assert.equal(prodAfter.body.product.soldStock, 0);
  });

  it('allows admin to cancel a confirmed order and restore inventory', async () => {
    const productsRes = await api('/api/products');
    const target = productsRes.body.products[0];
    const initialStock = target.stock;

    const orderRes = await api('/api/orders', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${customerTokens[0]}`,
        'Idempotency-Key': `cancel-check-${crypto.randomUUID()}`,
      },
      body: JSON.stringify({
        items: [{ productId: target.id, quantity: 2 }],
        shippingAddress: 'Engineering Hostels, Room 12',
        simulateOutcome: 'success',
      }),
    });
    assert.equal(orderRes.status, 201);
    const orderId = orderRes.body.order.id;

    const cancelRes = await api(`/api/orders/${orderId}/cancel`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(cancelRes.status, 200);
    assert.equal(cancelRes.body.order.status, 'cancelled');

    const prodAfter = await api(`/api/products/${target.id}`);
    assert.equal(prodAfter.body.product.stock, initialStock);
    assert.equal(prodAfter.body.product.soldStock, 0);
  });
});
