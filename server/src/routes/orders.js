import { Router } from 'express';
import { requireAdmin, requireAuth } from '../middleware/auth.js';

export function createOrdersRouter(orderService, purchaseLimiter) {
  const router = Router();

  router.post('/orders', requireAuth, purchaseLimiter, async (req, res, next) => {
    try {
      const result = await orderService.placeOrder({
        userId: req.user.id,
        idempotencyKeyHeader: req.headers['idempotency-key'],
        body: req.body,
      });
      if (result.replayed) {
        res.setHeader('X-Idempotent-Replay', 'true');
      }
      res.status(result.statusCode).json(result.body);
    } catch (err) {
      next(err);
    }
  });

  router.get('/orders/my-orders', requireAuth, async (req, res, next) => {
    try {
      const orders = await orderService.getMyOrders(req.user.id);
      res.json({ orders });
    } catch (err) {
      next(err);
    }
  });

  router.get('/orders/:id', requireAuth, async (req, res, next) => {
    try {
      const order = await orderService.getOrderById(req.params.id, req.user);
      res.json({ order });
    } catch (err) {
      next(err);
    }
  });

  router.post('/orders/:id/cancel', requireAuth, requireAdmin, async (req, res, next) => {
    try {
      const order = await orderService.cancelOrder(req.params.id);
      res.json({ order });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
