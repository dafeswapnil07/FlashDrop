import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';

export function createAuthRouter(authService, authLimiter) {
  const router = Router();

  router.post('/auth/register', authLimiter, async (req, res, next) => {
    try {
      const result = await authService.register(req.body);
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post('/auth/login', authLimiter, async (req, res, next) => {
    try {
      const result = await authService.login(req.body);
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  router.get('/auth/me', requireAuth, async (req, res, next) => {
    try {
      const user = await authService.getProfile(req.user.id);
      res.json({ user });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
