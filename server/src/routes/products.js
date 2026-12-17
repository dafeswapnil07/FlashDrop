import { Router } from 'express';
import { requireAdmin, requireAuth } from '../middleware/auth.js';

export function createProductsRouter(productService) {
  const router = Router();

  router.get('/products', async (req, res, next) => {
    try {
      const { category, search, includeInactive } = req.query;
      const products = await productService.listProducts({
        category,
        search,
        includeInactive: includeInactive === 'true',
      });
      res.json({ products });
    } catch (err) {
      next(err);
    }
  });

  router.get('/products/:id', async (req, res, next) => {
    try {
      const product = await productService.getProduct(req.params.id);
      res.json({ product });
    } catch (err) {
      next(err);
    }
  });

  router.post('/products', requireAuth, requireAdmin, async (req, res, next) => {
    try {
      const product = await productService.createProduct(req.body);
      res.status(201).json({ product });
    } catch (err) {
      next(err);
    }
  });

  router.put('/products/:id', requireAuth, requireAdmin, async (req, res, next) => {
    try {
      const product = await productService.updateProduct(req.params.id, req.body);
      res.json({ product });
    } catch (err) {
      next(err);
    }
  });

  router.delete('/products/:id', requireAuth, requireAdmin, async (req, res, next) => {
    try {
      const result = await productService.deleteProduct(req.params.id);
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
