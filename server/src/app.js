import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import cors from 'cors';
import { config } from './config/index.js';
import { createAuthService } from './services/authService.js';
import { createProductService } from './services/productService.js';
import { createFlashSaleService } from './services/flashSaleService.js';
import { createReservationService } from './services/reservationService.js';
import { createOrderService } from './services/orderService.js';
import { createAuthRouter } from './routes/auth.js';
import { createProductsRouter } from './routes/products.js';
import { createFlashSalesRouter } from './routes/flashSales.js';
import { createReservationsRouter } from './routes/reservations.js';
import { createOrdersRouter } from './routes/orders.js';
import { createAdminRouter } from './routes/admin.js';
import { createRateLimiter, securityHeaders } from './middleware/security.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';

export function createApp(db, options = {}) {
  const app = express();
  const corsOrigin = options.corsOrigin ?? config.corsOrigin;
  const clientDistPath = options.clientDistPath ?? config.clientDistPath;
  const enableRateLimit = options.enableRateLimit ?? config.nodeEnv !== 'test';

  const allowedOrigins =
    corsOrigin === '*'
      ? true
      : corsOrigin.split(',').map((o) => o.trim()).filter(Boolean);

  app.use(securityHeaders);
  app.use(cors({ origin: allowedOrigins }));
  app.use(express.json({ limit: '100kb' }));

  const authService = createAuthService(db);
  const productService = createProductService(db);
  const flashSaleService = createFlashSaleService(db);
  const reservationService = createReservationService(db);
  const orderService = createOrderService(db);

  const authLimiter = createRateLimiter({ windowMs: 60_000, max: 60, enabled: enableRateLimit });
  const purchaseLimiter = createRateLimiter({ windowMs: 60_000, max: 120, enabled: enableRateLimit });

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      service: 'flashdrop',
      engine: db.engine,
      timestamp: new Date().toISOString(),
    });
  });

  app.use('/api', createAuthRouter(authService, authLimiter));
  app.use('/api', createProductsRouter(productService));
  app.use('/api', createFlashSalesRouter(flashSaleService));
  app.use('/api', createReservationsRouter(reservationService, purchaseLimiter));
  app.use('/api', createOrdersRouter(orderService, purchaseLimiter));
  app.use('/api', createAdminRouter(db, orderService));

  app.use('/api', notFoundHandler);

  if (fs.existsSync(clientDistPath)) {
    app.use(express.static(clientDistPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(clientDistPath, 'index.html'));
    });
  }

  app.use(errorHandler);
  return app;
}
