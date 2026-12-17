import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';

export function createReservationsRouter(reservationService, purchaseLimiter) {
  const router = Router();

  router.post('/reservations', requireAuth, purchaseLimiter, async (req, res, next) => {
    try {
      const reservation = await reservationService.reserve({
        userId: req.user.id,
        productId: req.body?.productId,
        quantity: req.body?.quantity,
        ttlMs: req.body?.ttlMs,
      });
      res.status(201).json({ reservation });
    } catch (err) {
      next(err);
    }
  });

  router.get('/reservations/:id', requireAuth, async (req, res, next) => {
    try {
      const reservation = await reservationService.getReservation(req.params.id, req.user);
      res.json({ reservation });
    } catch (err) {
      next(err);
    }
  });

  router.post('/reservations/:id/cancel', requireAuth, async (req, res, next) => {
    try {
      const reservation = await reservationService.cancelReservation(req.params.id, req.user);
      res.json({ reservation });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
