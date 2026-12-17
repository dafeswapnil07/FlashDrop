import crypto from 'node:crypto';
import pg from 'pg';
import { ApiError } from '../utils/errors.js';
import { buildSeedData } from './seed.js';

const { Pool } = pg;

export class PostgresAdapter {
  constructor(connectionString) {
    this.pool = new Pool({
      connectionString,
      ssl:
        connectionString.includes('localhost') || connectionString.includes('127.0.0.1')
          ? false
          : { rejectUnauthorized: false },
    });
    this.engine = 'postgresql';
  }

  async init() {
    await this.pool.query(`
      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        email TEXT NOT NULL,
        password_hash TEXT NOT NULL,
        role TEXT NOT NULL CHECK (role IN ('customer', 'admin')),
        created_at TEXT NOT NULL
      );

      CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email_lower
        ON users (lower(email));

      CREATE TABLE IF NOT EXISTS products (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        description TEXT NOT NULL,
        price INTEGER NOT NULL CHECK (price >= 0),
        image TEXT NOT NULL,
        stock INTEGER NOT NULL CHECK (stock >= 0),
        reserved_stock INTEGER NOT NULL DEFAULT 0 CHECK (reserved_stock >= 0),
        sold_stock INTEGER NOT NULL DEFAULT 0 CHECK (sold_stock >= 0),
        category TEXT NOT NULL,
        is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_products_category_active
        ON products (category, is_active);

      CREATE TABLE IF NOT EXISTS flash_sales (
        id TEXT PRIMARY KEY,
        product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
        sale_price INTEGER NOT NULL CHECK (sale_price >= 0),
        start_time TEXT NOT NULL,
        end_time TEXT NOT NULL,
        sale_stock INTEGER NOT NULL CHECK (sale_stock >= 0),
        sold_count INTEGER NOT NULL DEFAULT 0 CHECK (sold_count >= 0),
        status TEXT NOT NULL CHECK (status IN ('scheduled', 'active', 'ended'))
      );

      CREATE INDEX IF NOT EXISTS idx_flash_sales_status_time
        ON flash_sales (status, start_time, end_time);

      CREATE TABLE IF NOT EXISTS reservations (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
        quantity INTEGER NOT NULL CHECK (quantity > 0),
        unit_price INTEGER NOT NULL CHECK (unit_price >= 0),
        status TEXT NOT NULL CHECK (status IN ('pending', 'confirmed', 'cancelled', 'expired')),
        expires_at TEXT NOT NULL,
        order_id TEXT,
        created_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_reservations_expiry
        ON reservations (status, expires_at);

      CREATE TABLE IF NOT EXISTS orders (
        id TEXT PRIMARY KEY,
        order_code TEXT NOT NULL UNIQUE,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        items_json TEXT NOT NULL,
        total_amount INTEGER NOT NULL CHECK (total_amount >= 0),
        shipping_address TEXT NOT NULL,
        status TEXT NOT NULL CHECK (status IN ('confirmed', 'cancelled')),
        payment_status TEXT NOT NULL CHECK (payment_status IN ('paid', 'failed', 'pending')),
        idempotency_key TEXT NOT NULL,
        reservation_id TEXT,
        created_at TEXT NOT NULL,
        cancelled_at TEXT
      );

      CREATE UNIQUE INDEX IF NOT EXISTS idx_orders_user_idempotency
        ON orders (user_id, idempotency_key);

      CREATE INDEX IF NOT EXISTS idx_orders_user_created
        ON orders (user_id, created_at DESC);

      CREATE TABLE IF NOT EXISTS idempotency_records (
        user_id TEXT NOT NULL,
        idempotency_key TEXT NOT NULL,
        request_hash TEXT NOT NULL,
        status_code INTEGER NOT NULL,
        response_json TEXT NOT NULL,
        created_at TEXT NOT NULL,
        PRIMARY KEY (user_id, idempotency_key)
      );

      CREATE TABLE IF NOT EXISTS inventory_logs (
        id TEXT PRIMARY KEY,
        product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
        operation TEXT NOT NULL,
        quantity INTEGER NOT NULL,
        previous_stock INTEGER NOT NULL,
        new_stock INTEGER NOT NULL,
        reference_id TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_inventory_logs_product_created
        ON inventory_logs (product_id, created_at DESC);
    `);

    const { rows } = await this.pool.query('SELECT COUNT(*)::int AS count FROM users');
    if (rows[0].count === 0) {
      await this.resetSeedData();
    }
  }

  async resetSeedData() {
    const { users, products, flashSales, inventoryLogs } = buildSeedData();
    const client = await this.pool.connect();

    try {
      await client.query('BEGIN');
      await client.query('DELETE FROM inventory_logs');
      await client.query('DELETE FROM idempotency_records');
      await client.query('DELETE FROM orders');
      await client.query('DELETE FROM reservations');
      await client.query('DELETE FROM flash_sales');
      await client.query('DELETE FROM products');
      await client.query('DELETE FROM users');

      for (const u of users) {
        await client.query(
          `INSERT INTO users (id, name, email, password_hash, role, created_at)
           VALUES ($1, $2, $3, $4, $5, $6)`,
          [u.id, u.name, u.email, u.passwordHash, u.role, u.createdAt]
        );
      }

      for (const p of products) {
        await client.query(
          `INSERT INTO products (id, name, description, price, image, stock, reserved_stock, sold_stock, category, is_active, created_at, updated_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
          [
            p.id,
            p.name,
            p.description,
            p.price,
            p.image,
            p.stock,
            p.reservedStock,
            p.soldStock,
            p.category,
            p.isActive ? 1 : 0,
            p.createdAt,
            p.updatedAt,
          ]
        );
      }

      for (const s of flashSales) {
        await client.query(
          `INSERT INTO flash_sales (id, product_id, sale_price, start_time, end_time, sale_stock, sold_count, status)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
          [
            s.id,
            s.productId,
            s.salePrice,
            s.startTime,
            s.endTime,
            s.saleStock,
            s.soldCount,
            s.status,
          ]
        );
      }

      for (const l of inventoryLogs) {
        await client.query(
          `INSERT INTO inventory_logs (id, product_id, operation, quantity, previous_stock, new_stock, reference_id, created_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
          [
            l.id,
            l.productId,
            l.operation,
            l.quantity,
            l.previousStock,
            l.newStock,
            l.referenceId,
            l.createdAt,
          ]
        );
      }

      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  async _attachFlashSales(rows) {
    if (!rows.length) return [];
    const nowIso = new Date().toISOString();
    const { rows: sales } = await this.pool.query(
      `SELECT id, product_id AS "productId", sale_price AS "salePrice", start_time AS "startTime",
              end_time AS "endTime", sale_stock AS "saleStock", sold_count AS "soldCount", status
       FROM flash_sales
       WHERE status != 'ended' AND end_time > $1
       ORDER BY start_time ASC`,
      [nowIso]
    );

    const saleByProduct = new Map();
    for (const s of sales) {
      if (!saleByProduct.has(s.productId)) {
        const effectiveStatus =
          s.startTime <= nowIso && s.endTime > nowIso && s.soldCount < s.saleStock
            ? 'active'
            : s.startTime > nowIso
            ? 'scheduled'
            : 'ended';
        saleByProduct.set(s.productId, { ...s, status: effectiveStatus });
      }
    }

    return rows.map((row) => ({
      ...row,
      isActive: Boolean(row.isActive),
      flashSale: saleByProduct.get(row.id) || null,
    }));
  }

  async findUserByEmail(email) {
    const { rows } = await this.pool.query(
      `SELECT id, name, email, password_hash AS "passwordHash", role, created_at AS "createdAt"
       FROM users WHERE lower(email) = $1`,
      [email.trim().toLowerCase()]
    );
    return rows[0];
  }

  async getUserById(id) {
    const { rows } = await this.pool.query(
      `SELECT id, name, email, role, created_at AS "createdAt" FROM users WHERE id = $1`,
      [id]
    );
    return rows[0];
  }

  async createUser({ name, email, passwordHash, role = 'customer' }) {
    const id = crypto.randomUUID();
    const createdAt = new Date().toISOString();
    const normalizedEmail = email.trim().toLowerCase();

    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const existing = await client.query('SELECT id FROM users WHERE lower(email) = $1', [
        normalizedEmail,
      ]);
      if (existing.rows[0]) {
        throw new ApiError(409, 'EMAIL_EXISTS', `An account with ${normalizedEmail} already exists.`);
      }

      await client.query(
        `INSERT INTO users (id, name, email, password_hash, role, created_at)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [id, name.trim(), normalizedEmail, passwordHash, role, createdAt]
      );
      await client.query('COMMIT');
      return { id, name: name.trim(), email: normalizedEmail, role, createdAt };
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  async getProducts({ category, search, includeInactive = false } = {}) {
    const conditions = [];
    const params = [];

    if (!includeInactive) conditions.push('is_active = 1');
    if (category && category !== 'all') {
      params.push(category.trim().toLowerCase());
      conditions.push(`lower(category) = $${params.length}`);
    }
    if (search && search.trim()) {
      params.push(`%${search.trim().toLowerCase()}%`);
      const idx = params.length;
      conditions.push(
        `(lower(name) LIKE $${idx} OR lower(description) LIKE $${idx} OR lower(category) LIKE $${idx})`
      );
    }

    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const { rows } = await this.pool.query(
      `SELECT id, name, description, price, image, stock, reserved_stock AS "reservedStock",
              sold_stock AS "soldStock", category, is_active AS "isActive",
              created_at AS "createdAt", updated_at AS "updatedAt"
       FROM products ${where}
       ORDER BY created_at DESC`,
      params
    );
    return this._attachFlashSales(rows);
  }

  async getProductById(id) {
    const { rows } = await this.pool.query(
      `SELECT id, name, description, price, image, stock, reserved_stock AS "reservedStock",
              sold_stock AS "soldStock", category, is_active AS "isActive",
              created_at AS "createdAt", updated_at AS "updatedAt"
       FROM products WHERE id = $1`,
      [id]
    );
    const list = await this._attachFlashSales(rows);
    return list[0] || null;
  }

  async createProduct({ name, description, price, image, stock, category, isActive = true }) {
    const id = crypto.randomUUID();
    const nowIso = new Date().toISOString();
    const client = await this.pool.connect();

    try {
      await client.query('BEGIN');
      await client.query(
        `INSERT INTO products (id, name, description, price, image, stock, reserved_stock, sold_stock, category, is_active, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, 0, 0, $7, $8, $9, $10)`,
        [
          id,
          name.trim(),
          description.trim(),
          Number(price),
          image.trim(),
          Number(stock),
          category.trim(),
          isActive ? 1 : 0,
          nowIso,
          nowIso,
        ]
      );
      await client.query(
        `INSERT INTO inventory_logs (id, product_id, operation, quantity, previous_stock, new_stock, reference_id, created_at)
         VALUES ($1, $2, 'ADMIN_CREATE', $3, 0, $4, $5, $6)`,
        [crypto.randomUUID(), id, Number(stock), Number(stock), id, nowIso]
      );
      await client.query('COMMIT');
      return await this.getProductById(id);
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  async updateProduct(id, updates) {
    const nowIso = new Date().toISOString();
    const client = await this.pool.connect();

    try {
      await client.query('BEGIN');
      const existingRes = await client.query('SELECT id, stock FROM products WHERE id = $1 FOR UPDATE', [id]);
      const existing = existingRes.rows[0];
      if (!existing) {
        throw new ApiError(404, 'PRODUCT_NOT_FOUND', 'Product not found.');
      }

      const fields = [];
      const params = [];
      const pushField = (col, val) => {
        params.push(val);
        fields.push(`${col} = $${params.length}`);
      };

      if (updates.name !== undefined) pushField('name', updates.name.trim());
      if (updates.description !== undefined) pushField('description', updates.description.trim());
      if (updates.price !== undefined) pushField('price', Number(updates.price));
      if (updates.image !== undefined) pushField('image', updates.image.trim());
      if (updates.category !== undefined) pushField('category', updates.category.trim());
      if (updates.isActive !== undefined) pushField('is_active', updates.isActive ? 1 : 0);
      if (updates.stock !== undefined) pushField('stock', Number(updates.stock));
      pushField('updated_at', nowIso);

      params.push(id);
      await client.query(`UPDATE products SET ${fields.join(', ')} WHERE id = $${params.length}`, params);

      if (updates.stock !== undefined && Number(updates.stock) !== existing.stock) {
        const diff = Number(updates.stock) - existing.stock;
        await client.query(
          `INSERT INTO inventory_logs (id, product_id, operation, quantity, previous_stock, new_stock, reference_id, created_at)
           VALUES ($1, $2, 'ADMIN_STOCK_UPDATE', $3, $4, $5, $6, $7)`,
          [crypto.randomUUID(), id, diff, existing.stock, Number(updates.stock), id, nowIso]
        );
      }

      await client.query('COMMIT');
      return await this.getProductById(id);
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  async deleteProduct(id) {
    const res = await this.pool.query('DELETE FROM products WHERE id = $1', [id]);
    if (res.rowCount === 0) {
      throw new ApiError(404, 'PRODUCT_NOT_FOUND', 'Product not found.');
    }
    return { deleted: true, id };
  }

  async getFlashSales() {
    const nowIso = new Date().toISOString();
    const { rows } = await this.pool.query(
      `SELECT fs.id, fs.product_id AS "productId", fs.sale_price AS "salePrice",
              fs.start_time AS "startTime", fs.end_time AS "endTime",
              fs.sale_stock AS "saleStock", fs.sold_count AS "soldCount", fs.status,
              p.name AS "productName", p.price AS "originalPrice", p.stock AS "productStock",
              p.image AS "productImage", p.category
       FROM flash_sales fs
       JOIN products p ON p.id = fs.product_id
       ORDER BY fs.start_time DESC`
    );

    return rows.map((row) => {
      let computedStatus = row.status;
      if (row.status !== 'ended') {
        if (row.endTime <= nowIso || row.soldCount >= row.saleStock) {
          computedStatus = 'ended';
        } else if (row.startTime <= nowIso) {
          computedStatus = 'active';
        } else {
          computedStatus = 'scheduled';
        }
      }
      return { ...row, status: computedStatus };
    });
  }

  async createFlashSale({ productId, salePrice, startTime, endTime, saleStock }) {
    const id = crypto.randomUUID();
    const product = await this.getProductById(productId);
    if (!product) {
      throw new ApiError(404, 'PRODUCT_NOT_FOUND', 'Target product does not exist.');
    }

    const nowIso = new Date().toISOString();
    const status = startTime <= nowIso && endTime > nowIso ? 'active' : 'scheduled';

    await this.pool.query(
      `INSERT INTO flash_sales (id, product_id, sale_price, start_time, end_time, sale_stock, sold_count, status)
       VALUES ($1, $2, $3, $4, $5, $6, 0, $7)`,
      [id, productId, Number(salePrice), startTime, endTime, Number(saleStock), status]
    );

    const sales = await this.getFlashSales();
    return sales.find((s) => s.id === id);
  }

  async updateFlashSale(id, updates) {
    const existingRes = await this.pool.query('SELECT * FROM flash_sales WHERE id = $1', [id]);
    if (!existingRes.rows[0]) {
      throw new ApiError(404, 'FLASH_SALE_NOT_FOUND', 'Flash sale not found.');
    }

    const fields = [];
    const params = [];
    const pushField = (col, val) => {
      params.push(val);
      fields.push(`${col} = $${params.length}`);
    };

    if (updates.salePrice !== undefined) pushField('sale_price', Number(updates.salePrice));
    if (updates.startTime !== undefined) pushField('start_time', updates.startTime);
    if (updates.endTime !== undefined) pushField('end_time', updates.endTime);
    if (updates.saleStock !== undefined) pushField('sale_stock', Number(updates.saleStock));
    if (updates.status !== undefined) pushField('status', updates.status);

    if (fields.length > 0) {
      params.push(id);
      await this.pool.query(`UPDATE flash_sales SET ${fields.join(', ')} WHERE id = $${params.length}`, params);
    }

    const sales = await this.getFlashSales();
    return sales.find((s) => s.id === id);
  }

  async _getEffectiveUnitPrice(client, productId, nowIso) {
    const prodRes = await client.query('SELECT price FROM products WHERE id = $1', [productId]);
    if (!prodRes.rows[0]) return null;

    const saleRes = await client.query(
      `SELECT id, sale_price AS "salePrice", sale_stock AS "saleStock", sold_count AS "soldCount"
       FROM flash_sales
       WHERE product_id = $1 AND status != 'ended' AND start_time <= $2 AND end_time > $2
       ORDER BY start_time DESC LIMIT 1`,
      [productId, nowIso]
    );

    const sale = saleRes.rows[0];
    if (sale && sale.soldCount < sale.saleStock) {
      return { unitPrice: sale.salePrice, flashSaleId: sale.id };
    }
    return { unitPrice: prodRes.rows[0].price, flashSaleId: null };
  }

  async createReservation({ userId, productId, quantity, ttlMs }) {
    const id = crypto.randomUUID();
    const now = Date.now();
    const nowIso = new Date(now).toISOString();
    const expiresAt = new Date(now + ttlMs).toISOString();
    const client = await this.pool.connect();

    try {
      await client.query('BEGIN');
      const prodRes = await client.query(
        'SELECT id, name, price, stock, is_active AS "isActive" FROM products WHERE id = $1 FOR UPDATE',
        [productId]
      );
      const prod = prodRes.rows[0];
      if (!prod || !prod.isActive) {
        throw new ApiError(404, 'PRODUCT_NOT_FOUND', 'Product is unavailable or does not exist.');
      }

      const upd = await client.query(
        `UPDATE products
         SET stock = stock - $1, reserved_stock = reserved_stock + $1, updated_at = $2
         WHERE id = $3 AND is_active = 1 AND stock >= $1`,
        [quantity, nowIso, productId]
      );
      if (upd.rowCount === 0) {
        throw new ApiError(
          409,
          'INSUFFICIENT_STOCK',
          `Insufficient inventory for ${prod.name}. Only ${prod.stock} unit(s) available.`
        );
      }

      const pricing = await this._getEffectiveUnitPrice(client, productId, nowIso);

      await client.query(
        `INSERT INTO reservations (id, user_id, product_id, quantity, unit_price, status, expires_at, order_id, created_at)
         VALUES ($1, $2, $3, $4, $5, 'pending', $6, NULL, $7)`,
        [id, userId, productId, quantity, pricing.unitPrice, expiresAt, nowIso]
      );

      await client.query(
        `INSERT INTO inventory_logs (id, product_id, operation, quantity, previous_stock, new_stock, reference_id, created_at)
         VALUES ($1, $2, 'RESERVE', $3, $4, $5, $6, $7)`,
        [crypto.randomUUID(), productId, -quantity, prod.stock, prod.stock - quantity, id, nowIso]
      );

      await client.query('COMMIT');
      return await this.getReservationById(id);
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  async getReservationById(id) {
    const { rows } = await this.pool.query(
      `SELECT r.id, r.user_id AS "userId", r.product_id AS "productId", r.quantity,
              r.unit_price AS "unitPrice", r.status, r.expires_at AS "expiresAt",
              r.order_id AS "orderId", r.created_at AS "createdAt",
              p.name AS "productName", p.image AS "productImage"
       FROM reservations r
       JOIN products p ON p.id = r.product_id
       WHERE r.id = $1`,
      [id]
    );
    return rows[0] || null;
  }

  async cancelReservation(reservationId, { userId = null, isAdmin = false } = {}) {
    const nowIso = new Date().toISOString();
    const client = await this.pool.connect();

    try {
      await client.query('BEGIN');
      const resLookup = await client.query('SELECT * FROM reservations WHERE id = $1 FOR UPDATE', [
        reservationId,
      ]);
      const resRow = resLookup.rows[0];
      if (!resRow) {
        throw new ApiError(404, 'RESERVATION_NOT_FOUND', 'Reservation not found.');
      }
      if (!isAdmin && userId && resRow.user_id !== userId) {
        throw new ApiError(403, 'FORBIDDEN', 'You cannot cancel another user’s reservation.');
      }

      const updRes = await client.query(
        `UPDATE reservations SET status = 'cancelled' WHERE id = $1 AND status = 'pending'`,
        [reservationId]
      );
      if (updRes.rowCount === 0) {
        throw new ApiError(
          409,
          'RESERVATION_NOT_PENDING',
          `Reservation is already ${resRow.status} and cannot be released again.`
        );
      }

      const prodRes = await client.query('SELECT stock FROM products WHERE id = $1 FOR UPDATE', [
        resRow.product_id,
      ]);
      const prod = prodRes.rows[0];

      await client.query(
        `UPDATE products
         SET stock = stock + $1, reserved_stock = reserved_stock - $1, updated_at = $2
         WHERE id = $3 AND reserved_stock >= $1`,
        [resRow.quantity, nowIso, resRow.product_id]
      );

      await client.query(
        `INSERT INTO inventory_logs (id, product_id, operation, quantity, previous_stock, new_stock, reference_id, created_at)
         VALUES ($1, $2, 'CANCEL_RESERVATION', $3, $4, $5, $6, $7)`,
        [
          crypto.randomUUID(),
          resRow.product_id,
          resRow.quantity,
          prod.stock,
          prod.stock + resRow.quantity,
          reservationId,
          nowIso,
        ]
      );

      await client.query('COMMIT');
      return await this.getReservationById(reservationId);
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  async placeOrder({
    userId,
    idempotencyKey,
    requestHash,
    reservationId = null,
    items = [],
    shippingAddress,
    paymentOutcome = 'success',
  }) {
    const nowIso = new Date().toISOString();
    const client = await this.pool.connect();

    try {
      await client.query('BEGIN');

      // Serialize concurrent idempotent retries per user+key using an advisory transaction lock
      await client.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [`${userId}:${idempotencyKey}`]);

      const idemRes = await client.query(
        `SELECT request_hash AS "requestHash", status_code AS "statusCode", response_json AS "responseJson"
         FROM idempotency_records
         WHERE user_id = $1 AND idempotency_key = $2`,
        [userId, idempotencyKey]
      );

      const idem = idemRes.rows[0];
      if (idem) {
        if (idem.requestHash !== requestHash) {
          throw new ApiError(
            409,
            'IDEMPOTENCY_CONFLICT',
            'Idempotency-Key was already used with a different request payload.'
          );
        }
        await client.query('COMMIT');
        return {
          replayed: true,
          statusCode: idem.statusCode,
          body: JSON.parse(idem.responseJson),
        };
      }

      const orderId = crypto.randomUUID();
      const orderCode = `FD-${crypto.randomInt(10000, 99999)}-${orderId.slice(0, 4).toUpperCase()}`;
      let orderItems = [];
      let totalAmount = 0;

      if (reservationId) {
        const resLookup = await client.query('SELECT * FROM reservations WHERE id = $1 FOR UPDATE', [
          reservationId,
        ]);
        const resRow = resLookup.rows[0];
        if (!resRow) throw new ApiError(404, 'RESERVATION_NOT_FOUND', 'Reservation not found.');
        if (resRow.user_id !== userId) {
          throw new ApiError(403, 'FORBIDDEN', 'Reservation does not belong to your account.');
        }
        if (resRow.status !== 'pending') {
          throw new ApiError(
            409,
            'RESERVATION_NOT_ACTIVE',
            `Reservation is ${resRow.status} and cannot be checked out.`
          );
        }
        if (resRow.expires_at <= nowIso) {
          throw new ApiError(
            409,
            'RESERVATION_EXPIRED',
            'Reservation has expired. Please reserve available stock again.'
          );
        }

        const prodLookup = await client.query(
          'SELECT id, name, stock FROM products WHERE id = $1 FOR UPDATE',
          [resRow.product_id]
        );
        const prod = prodLookup.rows[0];

        if (paymentOutcome === 'failure') {
          await client.query(
            `UPDATE reservations SET status = 'cancelled' WHERE id = $1 AND status = 'pending'`,
            [reservationId]
          );
          await client.query(
            `UPDATE products
             SET stock = stock + $1, reserved_stock = reserved_stock - $1, updated_at = $2
             WHERE id = $3 AND reserved_stock >= $1`,
            [resRow.quantity, nowIso, resRow.product_id]
          );
          await client.query(
            `INSERT INTO inventory_logs (id, product_id, operation, quantity, previous_stock, new_stock, reference_id, created_at)
             VALUES ($1, $2, 'RELEASE_PAYMENT_FAIL', $3, $4, $5, $6, $7)`,
            [
              crypto.randomUUID(),
              resRow.product_id,
              resRow.quantity,
              prod.stock,
              prod.stock + resRow.quantity,
              reservationId,
              nowIso,
            ]
          );

          const failBody = {
            error: {
              code: 'PAYMENT_FAILED',
              message: 'Simulated payment failed. Reserved stock has been released.',
            },
          };
          await client.query(
            `INSERT INTO idempotency_records (user_id, idempotency_key, request_hash, status_code, response_json, created_at)
             VALUES ($1, $2, $3, 402, $4, $5)`,
            [userId, idempotencyKey, requestHash, JSON.stringify(failBody), nowIso]
          );
          await client.query('COMMIT');
          return { replayed: false, statusCode: 402, body: failBody };
        }

        if (paymentOutcome === 'pending') {
          await client.query('COMMIT');
          return {
            replayed: false,
            statusCode: 202,
            body: {
              paymentStatus: 'pending',
              message: 'Simulated payment is pending confirmation. Reservation remains held.',
              reservationId,
            },
          };
        }

        await client.query(
          `UPDATE reservations SET status = 'confirmed', order_id = $1 WHERE id = $2 AND status = 'pending'`,
          [orderId, reservationId]
        );
        await client.query(
          `UPDATE products
           SET reserved_stock = reserved_stock - $1, sold_stock = sold_stock + $1, updated_at = $2
           WHERE id = $3 AND reserved_stock >= $1`,
          [resRow.quantity, nowIso, resRow.product_id]
        );
        await client.query(
          `UPDATE flash_sales
           SET sold_count = sold_count + $1
           WHERE product_id = $2 AND status != 'ended' AND start_time <= $3 AND end_time > $3 AND sold_count + $1 <= sale_stock`,
          [resRow.quantity, resRow.product_id, nowIso]
        );
        await client.query(
          `INSERT INTO inventory_logs (id, product_id, operation, quantity, previous_stock, new_stock, reference_id, created_at)
           VALUES ($1, $2, 'CONFIRM_SALE', $3, $4, $5, $6, $7)`,
          [crypto.randomUUID(), resRow.product_id, -resRow.quantity, prod.stock, prod.stock, orderId, nowIso]
        );

        orderItems = [
          {
            productId: resRow.product_id,
            productName: prod.name,
            quantity: resRow.quantity,
            unitPrice: resRow.unit_price,
            subtotal: resRow.unit_price * resRow.quantity,
          },
        ];
        totalAmount = orderItems[0].subtotal;
      } else {
        if (!Array.isArray(items) || items.length === 0) {
          throw new ApiError(400, 'VALIDATION_ERROR', 'Order must contain at least one item.');
        }

        if (paymentOutcome === 'failure') {
          const failBody = {
            error: {
              code: 'PAYMENT_FAILED',
              message: 'Simulated payment failed. No inventory was deducted.',
            },
          };
          await client.query(
            `INSERT INTO idempotency_records (user_id, idempotency_key, request_hash, status_code, response_json, created_at)
             VALUES ($1, $2, $3, 402, $4, $5)`,
            [userId, idempotencyKey, requestHash, JSON.stringify(failBody), nowIso]
          );
          await client.query('COMMIT');
          return { replayed: false, statusCode: 402, body: failBody };
        }

        for (const item of items) {
          const qty = Number(item.quantity);
          if (!item.productId || !Number.isInteger(qty) || qty <= 0) {
            throw new ApiError(400, 'VALIDATION_ERROR', 'Each order item requires a valid quantity.');
          }

          const prodLookup = await client.query(
            'SELECT id, name, stock, is_active AS "isActive" FROM products WHERE id = $1 FOR UPDATE',
            [item.productId]
          );
          const prod = prodLookup.rows[0];
          if (!prod || !prod.isActive) {
            throw new ApiError(404, 'PRODUCT_NOT_FOUND', 'One or more products are unavailable.');
          }

          const upd = await client.query(
            `UPDATE products
             SET stock = stock - $1, sold_stock = sold_stock + $1, updated_at = $2
             WHERE id = $3 AND is_active = 1 AND stock >= $1`,
            [qty, nowIso, item.productId]
          );
          if (upd.rowCount === 0) {
            throw new ApiError(
              409,
              'INSUFFICIENT_STOCK',
              `Insufficient stock for ${prod.name}. Available: ${prod.stock}, requested: ${qty}.`
            );
          }

          const pricing = await this._getEffectiveUnitPrice(client, item.productId, nowIso);
          if (pricing.flashSaleId) {
            await client.query(
              `UPDATE flash_sales SET sold_count = sold_count + $1
               WHERE id = $2 AND sold_count + $1 <= sale_stock`,
              [qty, pricing.flashSaleId]
            );
          }

          await client.query(
            `INSERT INTO inventory_logs (id, product_id, operation, quantity, previous_stock, new_stock, reference_id, created_at)
             VALUES ($1, $2, 'DIRECT_PURCHASE', $3, $4, $5, $6, $7)`,
            [crypto.randomUUID(), item.productId, -qty, prod.stock, prod.stock - qty, orderId, nowIso]
          );

          const subtotal = pricing.unitPrice * qty;
          totalAmount += subtotal;
          orderItems.push({
            productId: item.productId,
            productName: prod.name,
            quantity: qty,
            unitPrice: pricing.unitPrice,
            subtotal,
          });
        }
      }

      const paymentStatus = paymentOutcome === 'pending' ? 'pending' : 'paid';
      await client.query(
        `INSERT INTO orders (id, order_code, user_id, items_json, total_amount, shipping_address, status, payment_status, idempotency_key, reservation_id, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, 'confirmed', $7, $8, $9, $10)`,
        [
          orderId,
          orderCode,
          userId,
          JSON.stringify(orderItems),
          totalAmount,
          shippingAddress.trim(),
          paymentStatus,
          idempotencyKey,
          reservationId,
          nowIso,
        ]
      );

      const order = {
        id: orderId,
        orderCode,
        userId,
        items: orderItems,
        totalAmount,
        shippingAddress: shippingAddress.trim(),
        status: 'confirmed',
        paymentStatus,
        idempotencyKey,
        reservationId,
        createdAt: nowIso,
        cancelledAt: null,
      };
      const successBody = { order };

      await client.query(
        `INSERT INTO idempotency_records (user_id, idempotency_key, request_hash, status_code, response_json, created_at)
         VALUES ($1, $2, $3, 201, $4, $5)`,
        [userId, idempotencyKey, requestHash, JSON.stringify(successBody), nowIso]
      );

      await client.query('COMMIT');
      return { replayed: false, statusCode: 201, body: successBody };
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  _mapOrder(row) {
    if (!row) return null;
    return {
      ...row,
      items: JSON.parse(row.itemsJson),
    };
  }

  async getOrdersByUser(userId) {
    const { rows } = await this.pool.query(
      `SELECT id, order_code AS "orderCode", user_id AS "userId", items_json AS "itemsJson",
              total_amount AS "totalAmount", shipping_address AS "shippingAddress",
              status, payment_status AS "paymentStatus", idempotency_key AS "idempotencyKey",
              reservation_id AS "reservationId", created_at AS "createdAt", cancelled_at AS "cancelledAt"
       FROM orders WHERE user_id = $1 ORDER BY created_at DESC`,
      [userId]
    );
    return rows.map((r) => this._mapOrder(r));
  }

  async getOrderById(orderId) {
    const { rows } = await this.pool.query(
      `SELECT o.id, o.order_code AS "orderCode", o.user_id AS "userId", o.items_json AS "itemsJson",
              o.total_amount AS "totalAmount", o.shipping_address AS "shippingAddress",
              o.status, o.payment_status AS "paymentStatus", o.idempotency_key AS "idempotencyKey",
              o.reservation_id AS "reservationId", o.created_at AS "createdAt", o.cancelled_at AS "cancelledAt",
              u.name AS "customerName", u.email AS "customerEmail"
       FROM orders o
       JOIN users u ON u.id = o.user_id
       WHERE o.id = $1`,
      [orderId]
    );
    return this._mapOrder(rows[0]);
  }

  async getAllOrders({ status } = {}) {
    const conditions = [];
    const params = [];
    if (status && status !== 'all') {
      params.push(status);
      conditions.push(`o.status = $${params.length}`);
    }
    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const { rows } = await this.pool.query(
      `SELECT o.id, o.order_code AS "orderCode", o.user_id AS "userId", o.items_json AS "itemsJson",
              o.total_amount AS "totalAmount", o.shipping_address AS "shippingAddress",
              o.status, o.payment_status AS "paymentStatus", o.idempotency_key AS "idempotencyKey",
              o.reservation_id AS "reservationId", o.created_at AS "createdAt", o.cancelled_at AS "cancelledAt",
              u.name AS "customerName", u.email AS "customerEmail"
       FROM orders o
       JOIN users u ON u.id = o.user_id
       ${where}
       ORDER BY o.created_at DESC`,
      params
    );
    return rows.map((r) => this._mapOrder(r));
  }

  async cancelOrder(orderId) {
    const nowIso = new Date().toISOString();
    const client = await this.pool.connect();

    try {
      await client.query('BEGIN');
      const lookup = await client.query('SELECT * FROM orders WHERE id = $1 FOR UPDATE', [orderId]);
      const orderRow = lookup.rows[0];
      if (!orderRow) throw new ApiError(404, 'ORDER_NOT_FOUND', 'Order not found.');

      const upd = await client.query(
        `UPDATE orders SET status = 'cancelled', cancelled_at = $1 WHERE id = $2 AND status = 'confirmed'`,
        [nowIso, orderId]
      );
      if (upd.rowCount === 0) {
        throw new ApiError(409, 'ALREADY_CANCELLED', `Order ${orderRow.order_code} is already cancelled.`);
      }

      const items = JSON.parse(orderRow.items_json);
      for (const item of items) {
        const prodRes = await client.query('SELECT stock FROM products WHERE id = $1 FOR UPDATE', [
          item.productId,
        ]);
        const prod = prodRes.rows[0];
        if (!prod) continue;
        await client.query(
          `UPDATE products
           SET stock = stock + $1, sold_stock = GREATEST(0, sold_stock - $1), updated_at = $2
           WHERE id = $3`,
          [item.quantity, nowIso, item.productId]
        );
        await client.query(
          `INSERT INTO inventory_logs (id, product_id, operation, quantity, previous_stock, new_stock, reference_id, created_at)
           VALUES ($1, $2, 'CANCEL_ORDER', $3, $4, $5, $6, $7)`,
          [crypto.randomUUID(), item.productId, item.quantity, prod.stock, prod.stock + item.quantity, orderId, nowIso]
        );
      }

      await client.query('COMMIT');
      return await this.getOrderById(orderId);
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  async processExpiredReservations() {
    const nowIso = new Date().toISOString();
    const { rows: expiredCandidates } = await this.pool.query(
      `SELECT id, product_id AS "productId", quantity
       FROM reservations
       WHERE status = 'pending' AND expires_at <= $1`,
      [nowIso]
    );

    let releasedCount = 0;
    for (const candidate of expiredCandidates) {
      const client = await this.pool.connect();
      try {
        await client.query('BEGIN');
        const updRes = await client.query(
          `UPDATE reservations SET status = 'expired'
           WHERE id = $1 AND status = 'pending' AND expires_at <= $2`,
          [candidate.id, nowIso]
        );
        if (updRes.rowCount === 1) {
          const prodRes = await client.query('SELECT stock FROM products WHERE id = $1 FOR UPDATE', [
            candidate.productId,
          ]);
          const prod = prodRes.rows[0];
          if (prod) {
            await client.query(
              `UPDATE products
               SET stock = stock + $1, reserved_stock = reserved_stock - $1, updated_at = $2
               WHERE id = $3 AND reserved_stock >= $1`,
              [candidate.quantity, nowIso, candidate.productId]
            );
            await client.query(
              `INSERT INTO inventory_logs (id, product_id, operation, quantity, previous_stock, new_stock, reference_id, created_at)
               VALUES ($1, $2, 'RELEASE_EXPIRED', $3, $4, $5, $6, $7)`,
              [
                crypto.randomUUID(),
                candidate.productId,
                candidate.quantity,
                prod.stock,
                prod.stock + candidate.quantity,
                candidate.id,
                nowIso,
              ]
            );
          }
          releasedCount += 1;
        }
        await client.query('COMMIT');
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      } finally {
        client.release();
      }
    }

    return { checked: expiredCandidates.length, released: releasedCount };
  }

  async getInventoryDetails(productId) {
    const product = await this.getProductById(productId);
    if (!product) throw new ApiError(404, 'PRODUCT_NOT_FOUND', 'Product not found.');
    const { rows: logs } = await this.pool.query(
      `SELECT id, product_id AS "productId", operation, quantity, previous_stock AS "previousStock",
              new_stock AS "newStock", reference_id AS "referenceId", created_at AS "createdAt"
       FROM inventory_logs WHERE product_id = $1 ORDER BY created_at DESC LIMIT 50`,
      [productId]
    );
    return { product, logs };
  }

  async getAllInventoryLogs(limit = 100) {
    const { rows } = await this.pool.query(
      `SELECT l.id, l.product_id AS "productId", p.name AS "productName", l.operation,
              l.quantity, l.previous_stock AS "previousStock", l.new_stock AS "newStock",
              l.reference_id AS "referenceId", l.created_at AS "createdAt"
       FROM inventory_logs l
       JOIN products p ON p.id = l.product_id
       ORDER BY l.created_at DESC LIMIT $1`,
      [limit]
    );
    return rows;
  }

  async getAdminDashboard() {
    const products = await this.getProducts({ includeInactive: true });
    const flashSales = await this.getFlashSales();
    const orders = await this.getAllOrders();

    const confirmedOrders = orders.filter((o) => o.status === 'confirmed');
    const totalRevenue = confirmedOrders.reduce((sum, o) => sum + o.totalAmount, 0);
    const activeFlashSales = flashSales.filter((f) => f.status === 'active').length;
    const lowStockProducts = products.filter((p) => p.stock <= 5);

    return {
      stats: {
        totalProducts: products.length,
        totalOrders: orders.length,
        confirmedOrders: confirmedOrders.length,
        totalRevenue,
        activeFlashSales,
        lowStockCount: lowStockProducts.length,
      },
      lowStockProducts,
    };
  }

  async close() {
    await this.pool.end();
  }
}
