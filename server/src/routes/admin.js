import { Router } from 'express';
import { requireAdmin, requireAuth } from '../middleware/auth.js';

export function createAdminRouter(db, orderService) {
  const router = Router();

  router.get('/inventory/:productId', requireAuth, requireAdmin, async (req, res, next) => {
    try {
      const data = await db.getInventoryDetails(req.params.productId);
      res.json(data);
    } catch (err) {
      next(err);
    }
  });

  router.get('/admin/orders', requireAuth, requireAdmin, async (req, res, next) => {
    try {
      const orders = await orderService.getAllOrders({ status: req.query.status });
      res.json({ orders });
    } catch (err) {
      next(err);
    }
  });

  router.get('/admin/inventory-logs', requireAuth, requireAdmin, async (_req, res, next) => {
    try {
      const logs = await db.getAllInventoryLogs(120);
      res.json({ logs });
    } catch (err) {
      next(err);
    }
  });

  router.get('/admin/dashboard', requireAuth, requireAdmin, async (_req, res, next) => {
    try {
      const dashboard = await db.getAdminDashboard();
      res.json(dashboard);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
