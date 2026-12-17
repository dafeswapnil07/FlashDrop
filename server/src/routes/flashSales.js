import { Router } from 'express';
import { requireAdmin, requireAuth } from '../middleware/auth.js';

export function createFlashSalesRouter(flashSaleService) {
  const router = Router();

  router.get('/flash-sales', async (_req, res, next) => {
    try {
      const flashSales = await flashSaleService.listFlashSales();
      res.json({ flashSales });
    } catch (err) {
      next(err);
    }
  });

  router.post('/flash-sales', requireAuth, requireAdmin, async (req, res, next) => {
    try {
      const flashSale = await flashSaleService.createFlashSale(req.body);
      res.status(201).json({ flashSale });
    } catch (err) {
      next(err);
    }
  });

  router.put('/flash-sales/:id', requireAuth, requireAdmin, async (req, res, next) => {
    try {
      const flashSale = await flashSaleService.updateFlashSale(req.params.id, req.body);
      res.json({ flashSale });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
