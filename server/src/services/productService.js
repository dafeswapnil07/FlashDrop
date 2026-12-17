import { ApiError } from '../utils/errors.js';

export function createProductService(db) {
  return {
    listProducts(filters) {
      return db.getProducts(filters);
    },

    async getProduct(id) {
      const product = await db.getProductById(id);
      if (!product) {
        throw new ApiError(404, 'PRODUCT_NOT_FOUND', 'Product not found.');
      }
      return product;
    },

    createProduct(payload) {
      const fields = {};
      if (!payload?.name || String(payload.name).trim().length < 2) {
        fields.name = 'Product name is required.';
      }
      if (!payload?.description || String(payload.description).trim().length < 5) {
        fields.description = 'Description must be at least 5 characters.';
      }
      if (!Number.isFinite(Number(payload?.price)) || Number(payload.price) < 0) {
        fields.price = 'Price must be 0 or greater.';
      }
      if (!Number.isInteger(Number(payload?.stock)) || Number(payload.stock) < 0) {
        fields.stock = 'Stock must be a non-negative integer.';
      }
      if (!payload?.category || String(payload.category).trim().length < 2) {
        fields.category = 'Category is required.';
      }

      if (Object.keys(fields).length) {
        throw new ApiError(400, 'VALIDATION_ERROR', 'Invalid product details.', { fields });
      }

      const fallbackImg = `data:image/svg+xml;utf8,${encodeURIComponent(
        `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="420"><rect width="640" height="420" rx="24" fill="#0f172a"/><text x="48" y="220" font-family="system-ui,sans-serif" font-size="30" font-weight="700" fill="#ffffff">${String(
          payload.name
        )
          .trim()
          .slice(0, 26)}</text></svg>`
      )}`;

      return db.createProduct({
        ...payload,
        image: payload.image?.trim() ? payload.image : fallbackImg,
      });
    },

    updateProduct(id, payload) {
      if (payload.stock !== undefined && (!Number.isInteger(Number(payload.stock)) || Number(payload.stock) < 0)) {
        throw new ApiError(400, 'VALIDATION_ERROR', 'Stock must be a non-negative integer.');
      }
      if (payload.price !== undefined && (!Number.isFinite(Number(payload.price)) || Number(payload.price) < 0)) {
        throw new ApiError(400, 'VALIDATION_ERROR', 'Price must be 0 or greater.');
      }
      return db.updateProduct(id, payload);
    },

    deleteProduct(id) {
      return db.deleteProduct(id);
    },
  };
}
