import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { ApiError } from '../utils/errors.js';
import { buildSeedData } from './seed.js';

export class SqliteAdapter {
  constructor(dbPath) {
    if (dbPath !== ':memory:') {
      fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    }
    this.db = new DatabaseSync(dbPath);
    this.engine = 'sqlite';
  }

  async init() {
    this.db.exec(`
      PRAGMA foreign_keys = ON;
      PRAGMA journal_mode = WAL;
      PRAGMA busy_timeout = 10000;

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

    const countRow = this.db.prepare('SELECT COUNT(*) AS count FROM users').get();
    if (countRow.count === 0) {
      await this.resetSeedData();
    }
  }

  async resetSeedData() {
    const { users, products, flashSales, inventoryLogs } = buildSeedData();

    this.db.exec('BEGIN IMMEDIATE');
    try {
      this.db.exec(`
        DELETE FROM inventory_logs;
        DELETE FROM idempotency_records;
        DELETE FROM orders;
        DELETE FROM reservations;
        DELETE FROM flash_sales;
        DELETE FROM products;
        DELETE FROM users;
      `);

      const insUser = this.db.prepare(
        `INSERT INTO users (id, name, email, password_hash, role, created_at) VALUES (?, ?, ?, ?, ?, ?)`
      );
      for (const u of users) {
        insUser.run(u.id, u.name, u.email, u.passwordHash, u.role, u.createdAt);
      }

      const insProd = this.db.prepare(
        `INSERT INTO products (id, name, description, price, image, stock, reserved_stock, sold_stock, category, is_active, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );
      for (const p of products) {
        insProd.run(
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
          p.updatedAt
        );
      }

      const insSale = this.db.prepare(
        `INSERT INTO flash_sales (id, product_id, sale_price, start_time, end_time, sale_stock, sold_count, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      );
      for (const s of flashSales) {
        insSale.run(
          s.id,
          s.productId,
          s.salePrice,
          s.startTime,
          s.endTime,
          s.saleStock,
          s.soldCount,
          s.status
        );
      }

      const insLog = this.db.prepare(
        `INSERT INTO inventory_logs (id, product_id, operation, quantity, previous_stock, new_stock, reference_id, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      );
      for (const l of inventoryLogs) {
        insLog.run(
          l.id,
          l.productId,
          l.operation,
          l.quantity,
          l.previousStock,
          l.newStock,
          l.referenceId,
          l.createdAt
        );
      }

      this.db.exec('COMMIT');
    } catch (err) {
      try {
        this.db.exec('ROLLBACK');
      } catch {
        // Ignore rollback failure
      }
      throw err;
    }
  }

  _mapProduct(row) {
    if (!row) return null;
    const nowIso = new Date().toISOString();
    const sale = this.db
      .prepare(
        `SELECT id, product_id AS productId, sale_price AS salePrice, start_time AS startTime,
                end_time AS endTime, sale_stock AS saleStock, sold_count AS soldCount, status
         FROM flash_sales
         WHERE product_id = ? AND status != 'ended' AND end_time > ?
         ORDER BY start_time ASC
         LIMIT 1`
      )
      .get(row.id, nowIso);

    let flashSale = null;
    if (sale) {
      const effectiveStatus =
        sale.startTime <= nowIso && sale.endTime > nowIso && sale.soldCount < sale.saleStock
          ? 'active'
          : sale.startTime > nowIso
          ? 'scheduled'
          : 'ended';
      flashSale = { ...sale, status: effectiveStatus };
    }

    return {
      id: row.id,
      name: row.name,
      description: row.description,
      price: row.price,
      image: row.image,
      stock: row.stock,
      reservedStock: row.reservedStock,
      soldStock: row.soldStock,
      category: row.category,
      isActive: Boolean(row.isActive),
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      flashSale,
    };
  }

  async findUserByEmail(email) {
    return this.db
      .prepare(
        `SELECT id, name, email, password_hash AS passwordHash, role, created_at AS createdAt
         FROM users WHERE lower(email) = ?`
      )
      .get(email.trim().toLowerCase());
  }

  async getUserById(id) {
    return this.db
      .prepare(`SELECT id, name, email, role, created_at AS createdAt FROM users WHERE id = ?`)
      .get(id);
  }

  async createUser({ name, email, passwordHash, role = 'customer' }) {
    const id = crypto.randomUUID();
    const createdAt = new Date().toISOString();
    const normalizedEmail = email.trim().toLowerCase();

    this.db.exec('BEGIN IMMEDIATE');
    try {
      const existing = this.db
        .prepare('SELECT id FROM users WHERE lower(email) = ?')
        .get(normalizedEmail);
      if (existing) {
        throw new ApiError(409, 'EMAIL_EXISTS', `An account with ${normalizedEmail} already exists.`);
      }

      this.db
        .prepare(
          `INSERT INTO users (id, name, email, password_hash, role, created_at)
           VALUES (?, ?, ?, ?, ?, ?)`
        )
        .run(id, name.trim(), normalizedEmail, passwordHash, role, createdAt);

      this.db.exec('COMMIT');
      return { id, name: name.trim(), email: normalizedEmail, role, createdAt };
    } catch (err) {
      try {
        this.db.exec('ROLLBACK');
      } catch {
        // Ignore
      }
      throw err;
    }
  }

  async getProducts({ category, search, includeInactive = false } = {}) {
    const conditions = [];
    const params = [];

    if (!includeInactive) {
      conditions.push('is_active = 1');
    }
    if (category && category !== 'all') {
      conditions.push('lower(category) = ?');
      params.push(category.trim().toLowerCase());
    }
    if (search && search.trim()) {
      conditions.push('(lower(name) LIKE ? OR lower(description) LIKE ? OR lower(category) LIKE ?)');
      const term = `%${search.trim().toLowerCase()}%`;
      params.push(term, term, term);
    }

    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const rows = this.db
      .prepare(
        `SELECT id, name, description, price, image, stock, reserved_stock AS reservedStock,
                sold_stock AS soldStock, category, is_active AS isActive,
                created_at AS createdAt, updated_at AS updatedAt
         FROM products ${where}
         ORDER BY created_at DESC`
      )
      .all(...params);

    return rows.map((r) => this._mapProduct(r));
  }

  async getProductById(id) {
    const row = this.db
      .prepare(
        `SELECT id, name, description, price, image, stock, reserved_stock AS reservedStock,
                sold_stock AS soldStock, category, is_active AS isActive,
                created_at AS createdAt, updated_at AS updatedAt
         FROM products WHERE id = ?`
      )
      .get(id);
    return this._mapProduct(row);
  }

  async createProduct({ name, description, price, image, stock, category, isActive = true }) {
    const id = crypto.randomUUID();
    const nowIso = new Date().toISOString();

    this.db.exec('BEGIN IMMEDIATE');
    try {
      this.db
        .prepare(
          `INSERT INTO products (id, name, description, price, image, stock, reserved_stock, sold_stock, category, is_active, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, 0, 0, ?, ?, ?, ?)`
        )
        .run(
          id,
          name.trim(),
          description.trim(),
          Number(price),
          image.trim(),
          Number(stock),
          category.trim(),
          isActive ? 1 : 0,
          nowIso,
          nowIso
        );

      this.db
        .prepare(
          `INSERT INTO inventory_logs (id, product_id, operation, quantity, previous_stock, new_stock, reference_id, created_at)
           VALUES (?, ?, 'ADMIN_CREATE', ?, 0, ?, ?, ?)`
        )
        .run(crypto.randomUUID(), id, Number(stock), Number(stock), id, nowIso);

      this.db.exec('COMMIT');
      return await this.getProductById(id);
    } catch (err) {
      try {
        this.db.exec('ROLLBACK');
      } catch {
        // Ignore
      }
      throw err;
    }
  }

  async updateProduct(id, updates) {
    const nowIso = new Date().toISOString();
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const existing = this.db
        .prepare('SELECT id, stock FROM products WHERE id = ?')
        .get(id);
      if (!existing) {
        throw new ApiError(404, 'PRODUCT_NOT_FOUND', 'Product not found.');
      }

      const fields = [];
      const params = [];

      if (updates.name !== undefined) {
        fields.push('name = ?');
        params.push(updates.name.trim());
      }
      if (updates.description !== undefined) {
        fields.push('description = ?');
        params.push(updates.description.trim());
      }
      if (updates.price !== undefined) {
        fields.push('price = ?');
        params.push(Number(updates.price));
      }
      if (updates.image !== undefined) {
        fields.push('image = ?');
        params.push(updates.image.trim());
      }
      if (updates.category !== undefined) {
        fields.push('category = ?');
        params.push(updates.category.trim());
      }
      if (updates.isActive !== undefined) {
        fields.push('is_active = ?');
        params.push(updates.isActive ? 1 : 0);
      }
      if (updates.stock !== undefined) {
        fields.push('stock = ?');
        params.push(Number(updates.stock));
      }
      fields.push('updated_at = ?');
      params.push(nowIso, id);

      this.db.prepare(`UPDATE products SET ${fields.join(', ')} WHERE id = ?`).run(...params);

      if (updates.stock !== undefined && Number(updates.stock) !== existing.stock) {
        const diff = Number(updates.stock) - existing.stock;
        this.db
          .prepare(
            `INSERT INTO inventory_logs (id, product_id, operation, quantity, previous_stock, new_stock, reference_id, created_at)
             VALUES (?, ?, 'ADMIN_STOCK_UPDATE', ?, ?, ?, ?, ?)`
          )
          .run(
            crypto.randomUUID(),
            id,
            diff,
            existing.stock,
            Number(updates.stock),
            id,
            nowIso
          );
      }

      this.db.exec('COMMIT');
      return await this.getProductById(id);
    } catch (err) {
      try {
        this.db.exec('ROLLBACK');
      } catch {
        // Ignore
      }
      throw err;
    }
  }

  async deleteProduct(id) {
    const res = this.db.prepare('DELETE FROM products WHERE id = ?').run(id);
    if (res.changes === 0) {
      throw new ApiError(404, 'PRODUCT_NOT_FOUND', 'Product not found.');
    }
    return { deleted: true, id };
  }

  async getFlashSales() {
    const nowIso = new Date().toISOString();
    const rows = this.db
      .prepare(
        `SELECT fs.id, fs.product_id AS productId, fs.sale_price AS salePrice,
                fs.start_time AS startTime, fs.end_time AS endTime,
                fs.sale_stock AS saleStock, fs.sold_count AS soldCount, fs.status,
                p.name AS productName, p.price AS originalPrice, p.stock AS productStock,
                p.image AS productImage, p.category
         FROM flash_sales fs
         JOIN products p ON p.id = fs.product_id
         ORDER BY fs.start_time DESC`
      )
      .all();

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

    this.db
      .prepare(
        `INSERT INTO flash_sales (id, product_id, sale_price, start_time, end_time, sale_stock, sold_count, status)
         VALUES (?, ?, ?, ?, ?, ?, 0, ?)`
      )
      .run(id, productId, Number(salePrice), startTime, endTime, Number(saleStock), status);

    const sales = await this.getFlashSales();
    return sales.find((s) => s.id === id);
  }

  async updateFlashSale(id, updates) {
    const existing = this.db.prepare('SELECT * FROM flash_sales WHERE id = ?').get(id);
    if (!existing) {
      throw new ApiError(404, 'FLASH_SALE_NOT_FOUND', 'Flash sale not found.');
    }

    const fields = [];
    const params = [];
    if (updates.salePrice !== undefined) {
      fields.push('sale_price = ?');
      params.push(Number(updates.salePrice));
    }
    if (updates.startTime !== undefined) {
      fields.push('start_time = ?');
      params.push(updates.startTime);
    }
    if (updates.endTime !== undefined) {
      fields.push('end_time = ?');
      params.push(updates.endTime);
    }
    if (updates.saleStock !== undefined) {
      fields.push('sale_stock = ?');
      params.push(Number(updates.saleStock));
    }
    if (updates.status !== undefined) {
      fields.push('status = ?');
      params.push(updates.status);
    }

    if (fields.length > 0) {
      params.push(id);
      this.db.prepare(`UPDATE flash_sales SET ${fields.join(', ')} WHERE id = ?`).run(...params);
    }

    const sales = await this.getFlashSales();
    return sales.find((s) => s.id === id);
  }

  _getEffectiveUnitPrice(productId, nowIso) {
    const prod = this.db
      .prepare('SELECT price FROM products WHERE id = ?')
      .get(productId);
    if (!prod) return null;

    const sale = this.db
      .prepare(
        `SELECT id, sale_price AS salePrice, sale_stock AS saleStock, sold_count AS soldCount
         FROM flash_sales
         WHERE product_id = ? AND status != 'ended' AND start_time <= ? AND end_time > ?
         ORDER BY start_time DESC LIMIT 1`
      )
      .get(productId, nowIso, nowIso);

    if (sale && sale.soldCount < sale.saleStock) {
      return { unitPrice: sale.salePrice, flashSaleId: sale.id };
    }
    return { unitPrice: prod.price, flashSaleId: null };
  }

  async createReservation({ userId, productId, quantity, ttlMs }) {
    const id = crypto.randomUUID();
    const now = Date.now();
    const nowIso = new Date(now).toISOString();
    const expiresAt = new Date(now + ttlMs).toISOString();

    this.db.exec('BEGIN IMMEDIATE');
    try {
      const prod = this.db
        .prepare('SELECT id, name, price, stock, is_active AS isActive FROM products WHERE id = ?')
        .get(productId);

      if (!prod || !prod.isActive) {
        throw new ApiError(404, 'PRODUCT_NOT_FOUND', 'Product is unavailable or does not exist.');
      }

      // Conditional atomic deduction from available stock into reserved_stock
      const upd = this.db
        .prepare(
          `UPDATE products
           SET stock = stock - ?, reserved_stock = reserved_stock + ?, updated_at = ?
           WHERE id = ? AND is_active = 1 AND stock >= ?`
        )
        .run(quantity, quantity, nowIso, productId, quantity);

      if (upd.changes === 0) {
        throw new ApiError(
          409,
          'INSUFFICIENT_STOCK',
          `Insufficient inventory for ${prod.name}. Only ${prod.stock} unit(s) available.`
        );
      }

      const pricing = this._getEffectiveUnitPrice(productId, nowIso);

      this.db
        .prepare(
          `INSERT INTO reservations (id, user_id, product_id, quantity, unit_price, status, expires_at, order_id, created_at)
           VALUES (?, ?, ?, ?, ?, 'pending', ?, NULL, ?)`
        )
        .run(id, userId, productId, quantity, pricing.unitPrice, expiresAt, nowIso);

      this.db
        .prepare(
          `INSERT INTO inventory_logs (id, product_id, operation, quantity, previous_stock, new_stock, reference_id, created_at)
           VALUES (?, ?, 'RESERVE', ?, ?, ?, ?, ?)`
        )
        .run(
          crypto.randomUUID(),
          productId,
          -quantity,
          prod.stock,
          prod.stock - quantity,
          id,
          nowIso
        );

      this.db.exec('COMMIT');

      return this.getReservationById(id);
    } catch (err) {
      try {
        this.db.exec('ROLLBACK');
      } catch {
        // Ignore
      }
      throw err;
    }
  }

  async getReservationById(id) {
    return this.db
      .prepare(
        `SELECT r.id, r.user_id AS userId, r.product_id AS productId, r.quantity,
                r.unit_price AS unitPrice, r.status, r.expires_at AS expiresAt,
                r.order_id AS orderId, r.created_at AS createdAt,
                p.name AS productName, p.image AS productImage
         FROM reservations r
         JOIN products p ON p.id = r.product_id
         WHERE r.id = ?`
      )
      .get(id);
  }

  async cancelReservation(reservationId, { userId = null, isAdmin = false, reason = 'CANCEL_RESERVATION' } = {}) {
    const nowIso = new Date().toISOString();
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const resRow = this.db
        .prepare('SELECT * FROM reservations WHERE id = ?')
        .get(reservationId);
      if (!resRow) {
        throw new ApiError(404, 'RESERVATION_NOT_FOUND', 'Reservation not found.');
      }
      if (!isAdmin && userId && resRow.user_id !== userId) {
        throw new ApiError(403, 'FORBIDDEN', 'You cannot cancel another user’s reservation.');
      }

      const updRes = this.db
        .prepare(
          `UPDATE reservations SET status = 'cancelled'
           WHERE id = ? AND status = 'pending'`
        )
        .run(reservationId);

      if (updRes.changes === 0) {
        throw new ApiError(
          409,
          'RESERVATION_NOT_PENDING',
          `Reservation is already ${resRow.status} and cannot be released again.`
        );
      }

      const prod = this.db
        .prepare('SELECT stock FROM products WHERE id = ?')
        .get(resRow.product_id);

      const restoreUpd = this.db
        .prepare(
          `UPDATE products
           SET stock = stock + ?, reserved_stock = reserved_stock - ?, updated_at = ?
           WHERE id = ? AND reserved_stock >= ?`
        )
        .run(resRow.quantity, resRow.quantity, nowIso, resRow.product_id, resRow.quantity);

      if (restoreUpd.changes === 0) {
        throw new ApiError(500, 'INVENTORY_INVARIANT_ERROR', 'Failed to release reserved inventory.');
      }

      this.db
        .prepare(
          `INSERT INTO inventory_logs (id, product_id, operation, quantity, previous_stock, new_stock, reference_id, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          crypto.randomUUID(),
          resRow.product_id,
          resRow.quantity,
          prod.stock,
          prod.stock + resRow.quantity,
          reservationId,
          nowIso
        );

      this.db.exec('COMMIT');
      return await this.getReservationById(reservationId);
    } catch (err) {
      try {
        this.db.exec('ROLLBACK');
      } catch {
        // Ignore
      }
      throw err;
    }
  }

  /**
   * Idempotent concurrency-safe order processor.
   * Supports confirming a pending reservation OR atomic direct cart purchase.
   */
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

    this.db.exec('BEGIN IMMEDIATE');
    try {
      // 1. Database-level idempotency check inside the transaction
      const idem = this.db
        .prepare(
          `SELECT request_hash AS requestHash, status_code AS statusCode, response_json AS responseJson
           FROM idempotency_records
           WHERE user_id = ? AND idempotency_key = ?`
        )
        .get(userId, idempotencyKey);

      if (idem) {
        if (idem.requestHash !== requestHash) {
          throw new ApiError(
            409,
            'IDEMPOTENCY_CONFLICT',
            'Idempotency-Key was already used with a different request payload.'
          );
        }
        this.db.exec('COMMIT');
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

      // Branch A: Confirming an existing reservation
      if (reservationId) {
        const resRow = this.db
          .prepare('SELECT * FROM reservations WHERE id = ?')
          .get(reservationId);

        if (!resRow) {
          throw new ApiError(404, 'RESERVATION_NOT_FOUND', 'Reservation not found.');
        }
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

        const prod = this.db
          .prepare('SELECT id, name, stock, reserved_stock AS reservedStock FROM products WHERE id = ?')
          .get(resRow.product_id);

        // Simulated payment failure: atomically release reserved inventory back to available stock
        if (paymentOutcome === 'failure') {
          const markCancelled = this.db
            .prepare(`UPDATE reservations SET status = 'cancelled' WHERE id = ? AND status = 'pending'`)
            .run(reservationId);
          if (markCancelled.changes === 0) {
            throw new ApiError(409, 'RESERVATION_NOT_ACTIVE', 'Reservation already processed.');
          }

          this.db
            .prepare(
              `UPDATE products
               SET stock = stock + ?, reserved_stock = reserved_stock - ?, updated_at = ?
               WHERE id = ? AND reserved_stock >= ?`
            )
            .run(resRow.quantity, resRow.quantity, nowIso, resRow.product_id, resRow.quantity);

          this.db
            .prepare(
              `INSERT INTO inventory_logs (id, product_id, operation, quantity, previous_stock, new_stock, reference_id, created_at)
               VALUES (?, ?, 'RELEASE_PAYMENT_FAIL', ?, ?, ?, ?, ?)`
            )
            .run(
              crypto.randomUUID(),
              resRow.product_id,
              resRow.quantity,
              prod.stock,
              prod.stock + resRow.quantity,
              reservationId,
              nowIso
            );

          const failBody = {
            error: {
              code: 'PAYMENT_FAILED',
              message: 'Simulated payment failed. Reserved stock has been released.',
            },
          };

          this.db
            .prepare(
              `INSERT INTO idempotency_records (user_id, idempotency_key, request_hash, status_code, response_json, created_at)
               VALUES (?, ?, ?, 402, ?, ?)`
            )
            .run(userId, idempotencyKey, requestHash, JSON.stringify(failBody), nowIso);

          this.db.exec('COMMIT');
          return { replayed: false, statusCode: 402, body: failBody };
        }

        // Payment success (or pending -> convert reservation only on paid/success)
        if (paymentOutcome === 'pending') {
          const pendingBody = {
            paymentStatus: 'pending',
            message: 'Simulated payment is pending confirmation. Reservation remains held.',
            reservationId,
          };
          this.db.exec('COMMIT');
          return { replayed: false, statusCode: 202, body: pendingBody };
        }

        const confirmRes = this.db
          .prepare(
            `UPDATE reservations SET status = 'confirmed', order_id = ?
             WHERE id = ? AND status = 'pending'`
          )
          .run(orderId, reservationId);
        if (confirmRes.changes === 0) {
          throw new ApiError(409, 'RESERVATION_NOT_ACTIVE', 'Reservation was already processed.');
        }

        const prodUpd = this.db
          .prepare(
            `UPDATE products
             SET reserved_stock = reserved_stock - ?, sold_stock = sold_stock + ?, updated_at = ?
             WHERE id = ? AND reserved_stock >= ?`
          )
          .run(resRow.quantity, resRow.quantity, nowIso, resRow.product_id, resRow.quantity);
        if (prodUpd.changes === 0) {
          throw new ApiError(409, 'INSUFFICIENT_RESERVED_STOCK', 'Reserved stock mismatch.');
        }

        this.db
          .prepare(
            `UPDATE flash_sales
             SET sold_count = sold_count + ?
             WHERE product_id = ? AND status != 'ended' AND start_time <= ? AND end_time > ? AND sold_count + ? <= sale_stock`
          )
          .run(resRow.quantity, resRow.product_id, nowIso, nowIso, resRow.quantity);

        this.db
          .prepare(
            `INSERT INTO inventory_logs (id, product_id, operation, quantity, previous_stock, new_stock, reference_id, created_at)
             VALUES (?, ?, 'CONFIRM_SALE', ?, ?, ?, ?, ?)`
          )
          .run(crypto.randomUUID(), resRow.product_id, -resRow.quantity, prod.stock, prod.stock, orderId, nowIso);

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
        // Branch B: Direct atomic multi-item or single-item purchase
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
          this.db
            .prepare(
              `INSERT INTO idempotency_records (user_id, idempotency_key, request_hash, status_code, response_json, created_at)
               VALUES (?, ?, ?, 402, ?, ?)`
            )
            .run(userId, idempotencyKey, requestHash, JSON.stringify(failBody), nowIso);
          this.db.exec('COMMIT');
          return { replayed: false, statusCode: 402, body: failBody };
        }

        for (const item of items) {
          const qty = Number(item.quantity);
          if (!item.productId || !Number.isInteger(qty) || qty <= 0) {
            throw new ApiError(400, 'VALIDATION_ERROR', 'Each order item requires a valid quantity.');
          }

          const prod = this.db
            .prepare('SELECT id, name, stock, is_active AS isActive FROM products WHERE id = ?')
            .get(item.productId);
          if (!prod || !prod.isActive) {
            throw new ApiError(404, 'PRODUCT_NOT_FOUND', 'One or more products are unavailable.');
          }

          // Conditional atomic deduction: prevents overselling or negative stock
          const upd = this.db
            .prepare(
              `UPDATE products
               SET stock = stock - ?, sold_stock = sold_stock + ?, updated_at = ?
               WHERE id = ? AND is_active = 1 AND stock >= ?`
            )
            .run(qty, qty, nowIso, item.productId, qty);

          if (upd.changes === 0) {
            throw new ApiError(
              409,
              'INSUFFICIENT_STOCK',
              `Insufficient stock for ${prod.name}. Available: ${prod.stock}, requested: ${qty}.`
            );
          }

          const pricing = this._getEffectiveUnitPrice(item.productId, nowIso);
          if (pricing.flashSaleId) {
            this.db
              .prepare(
                `UPDATE flash_sales
                 SET sold_count = sold_count + ?
                 WHERE id = ? AND sold_count + ? <= sale_stock`
              )
              .run(qty, pricing.flashSaleId, qty);
          }

          this.db
            .prepare(
              `INSERT INTO inventory_logs (id, product_id, operation, quantity, previous_stock, new_stock, reference_id, created_at)
               VALUES (?, ?, 'DIRECT_PURCHASE', ?, ?, ?, ?, ?)`
            )
            .run(
              crypto.randomUUID(),
              item.productId,
              -qty,
              prod.stock,
              prod.stock - qty,
              orderId,
              nowIso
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
      this.db
        .prepare(
          `INSERT INTO orders (id, order_code, user_id, items_json, total_amount, shipping_address, status, payment_status, idempotency_key, reservation_id, created_at)
           VALUES (?, ?, ?, ?, ?, ?, 'confirmed', ?, ?, ?, ?)`
        )
        .run(
          orderId,
          orderCode,
          userId,
          JSON.stringify(orderItems),
          totalAmount,
          shippingAddress.trim(),
          paymentStatus,
          idempotencyKey,
          reservationId,
          nowIso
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

      this.db
        .prepare(
          `INSERT INTO idempotency_records (user_id, idempotency_key, request_hash, status_code, response_json, created_at)
           VALUES (?, ?, ?, 201, ?, ?)`
        )
        .run(userId, idempotencyKey, requestHash, JSON.stringify(successBody), nowIso);

      this.db.exec('COMMIT');
      return { replayed: false, statusCode: 201, body: successBody };
    } catch (err) {
      try {
        this.db.exec('ROLLBACK');
      } catch {
        // Ignore
      }
      if (err instanceof ApiError) throw err;
      throw err;
    }
  }

  _mapOrder(row) {
    if (!row) return null;
    return {
      id: row.id,
      orderCode: row.orderCode,
      userId: row.userId,
      customerName: row.customerName || null,
      customerEmail: row.customerEmail || null,
      items: JSON.parse(row.itemsJson),
      totalAmount: row.totalAmount,
      shippingAddress: row.shippingAddress,
      status: row.status,
      paymentStatus: row.paymentStatus,
      idempotencyKey: row.idempotencyKey,
      reservationId: row.reservationId,
      createdAt: row.createdAt,
      cancelledAt: row.cancelledAt,
    };
  }

  async getOrdersByUser(userId) {
    const rows = this.db
      .prepare(
        `SELECT o.id, o.order_code AS orderCode, o.user_id AS userId, o.items_json AS itemsJson,
                o.total_amount AS totalAmount, o.shipping_address AS shippingAddress,
                o.status, o.payment_status AS paymentStatus, o.idempotency_key AS idempotencyKey,
                o.reservation_id AS reservationId, o.created_at AS createdAt, o.cancelled_at AS cancelledAt
         FROM orders o
         WHERE o.user_id = ?
         ORDER BY o.created_at DESC`
      )
      .all(userId);
    return rows.map((r) => this._mapOrder(r));
  }

  async getOrderById(orderId) {
    const row = this.db
      .prepare(
        `SELECT o.id, o.order_code AS orderCode, o.user_id AS userId, o.items_json AS itemsJson,
                o.total_amount AS totalAmount, o.shipping_address AS shippingAddress,
                o.status, o.payment_status AS paymentStatus, o.idempotency_key AS idempotencyKey,
                o.reservation_id AS reservationId, o.created_at AS createdAt, o.cancelled_at AS cancelledAt,
                u.name AS customerName, u.email AS customerEmail
         FROM orders o
         JOIN users u ON u.id = o.user_id
         WHERE o.id = ?`
      )
      .get(orderId);
    return this._mapOrder(row);
  }

  async getAllOrders({ status } = {}) {
    const conditions = [];
    const params = [];
    if (status && status !== 'all') {
      conditions.push('o.status = ?');
      params.push(status);
    }
    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const rows = this.db
      .prepare(
        `SELECT o.id, o.order_code AS orderCode, o.user_id AS userId, o.items_json AS itemsJson,
                o.total_amount AS totalAmount, o.shipping_address AS shippingAddress,
                o.status, o.payment_status AS paymentStatus, o.idempotency_key AS idempotencyKey,
                o.reservation_id AS reservationId, o.created_at AS createdAt, o.cancelled_at AS cancelledAt,
                u.name AS customerName, u.email AS customerEmail
         FROM orders o
         JOIN users u ON u.id = o.user_id
         ${where}
         ORDER BY o.created_at DESC`
      )
      .all(...params);
    return rows.map((r) => this._mapOrder(r));
  }

  async cancelOrder(orderId) {
    const nowIso = new Date().toISOString();
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const orderRow = this.db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId);
      if (!orderRow) {
        throw new ApiError(404, 'ORDER_NOT_FOUND', 'Order not found.');
      }

      const upd = this.db
        .prepare(
          `UPDATE orders SET status = 'cancelled', cancelled_at = ?
           WHERE id = ? AND status = 'confirmed'`
        )
        .run(nowIso, orderId);

      if (upd.changes === 0) {
        throw new ApiError(409, 'ALREADY_CANCELLED', `Order ${orderRow.order_code} is already cancelled.`);
      }

      const items = JSON.parse(orderRow.items_json);
      for (const item of items) {
        const prod = this.db.prepare('SELECT stock FROM products WHERE id = ?').get(item.productId);
        if (!prod) continue;
        this.db
          .prepare(
            `UPDATE products
             SET stock = stock + ?, sold_stock = MAX(0, sold_stock - ?), updated_at = ?
             WHERE id = ?`
          )
          .run(item.quantity, item.quantity, nowIso, item.productId);

        this.db
          .prepare(
            `INSERT INTO inventory_logs (id, product_id, operation, quantity, previous_stock, new_stock, reference_id, created_at)
             VALUES (?, ?, 'CANCEL_ORDER', ?, ?, ?, ?, ?)`
          )
          .run(
            crypto.randomUUID(),
            item.productId,
            item.quantity,
            prod.stock,
            prod.stock + item.quantity,
            orderId,
            nowIso
          );
      }

      this.db.exec('COMMIT');
      return await this.getOrderById(orderId);
    } catch (err) {
      try {
        this.db.exec('ROLLBACK');
      } catch {
        // Ignore
      }
      throw err;
    }
  }

  async processExpiredReservations() {
    const nowIso = new Date().toISOString();
    const expiredCandidates = this.db
      .prepare(
        `SELECT id, product_id AS productId, quantity
         FROM reservations
         WHERE status = 'pending' AND expires_at <= ?`
      )
      .all(nowIso);

    let releasedCount = 0;

    for (const candidate of expiredCandidates) {
      this.db.exec('BEGIN IMMEDIATE');
      try {
        // Atomic state transition: only one worker can transition pending -> expired
        const updRes = this.db
          .prepare(
            `UPDATE reservations SET status = 'expired'
             WHERE id = ? AND status = 'pending' AND expires_at <= ?`
          )
          .run(candidate.id, nowIso);

        if (updRes.changes === 1) {
          const prod = this.db
            .prepare('SELECT stock FROM products WHERE id = ?')
            .get(candidate.productId);

          if (prod) {
            this.db
              .prepare(
                `UPDATE products
                 SET stock = stock + ?, reserved_stock = reserved_stock - ?, updated_at = ?
                 WHERE id = ? AND reserved_stock >= ?`
              )
              .run(
                candidate.quantity,
                candidate.quantity,
                nowIso,
                candidate.productId,
                candidate.quantity
              );

            this.db
              .prepare(
                `INSERT INTO inventory_logs (id, product_id, operation, quantity, previous_stock, new_stock, reference_id, created_at)
                 VALUES (?, ?, 'RELEASE_EXPIRED', ?, ?, ?, ?, ?)`
              )
              .run(
                crypto.randomUUID(),
                candidate.productId,
                candidate.quantity,
                prod.stock,
                prod.stock + candidate.quantity,
                candidate.id,
                nowIso
              );
          }
          releasedCount += 1;
        }
        this.db.exec('COMMIT');
      } catch (err) {
        try {
          this.db.exec('ROLLBACK');
        } catch {
          // Ignore
        }
        throw err;
      }
    }

    return { checked: expiredCandidates.length, released: releasedCount };
  }

  async getInventoryDetails(productId) {
    const product = await this.getProductById(productId);
    if (!product) {
      throw new ApiError(404, 'PRODUCT_NOT_FOUND', 'Product not found.');
    }
    const logs = this.db
      .prepare(
        `SELECT id, product_id AS productId, operation, quantity, previous_stock AS previousStock,
                new_stock AS newStock, reference_id AS referenceId, created_at AS createdAt
         FROM inventory_logs
         WHERE product_id = ?
         ORDER BY created_at DESC
         LIMIT 50`
      )
      .all(productId);
    return { product, logs };
  }

  async getAllInventoryLogs(limit = 100) {
    return this.db
      .prepare(
        `SELECT l.id, l.product_id AS productId, p.name AS productName, l.operation,
                l.quantity, l.previous_stock AS previousStock, l.new_stock AS newStock,
                l.reference_id AS referenceId, l.created_at AS createdAt
         FROM inventory_logs l
         JOIN products p ON p.id = l.product_id
         ORDER BY l.created_at DESC
         LIMIT ?`
      )
      .all(limit);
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
    this.db.close();
  }
}
