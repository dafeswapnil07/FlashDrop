import { ApiError } from '../utils/errors.js';

export function createFlashSaleService(db) {
  return {
    listFlashSales() {
      return db.getFlashSales();
    },

    createFlashSale(payload) {
      const { productId, salePrice, startTime, endTime, saleStock } = payload || {};
      if (!productId) {
        throw new ApiError(400, 'VALIDATION_ERROR', 'productId is required.');
      }
      if (!Number.isFinite(Number(salePrice)) || Number(salePrice) < 0) {
        throw new ApiError(400, 'VALIDATION_ERROR', 'Valid salePrice is required.');
      }
      if (!Number.isInteger(Number(saleStock)) || Number(saleStock) <= 0) {
        throw new ApiError(400, 'VALIDATION_ERROR', 'saleStock must be a positive integer.');
      }
      if (!startTime || !endTime || new Date(endTime) <= new Date(startTime)) {
        throw new ApiError(400, 'VALIDATION_ERROR', 'endTime must be after startTime.');
      }

      return db.createFlashSale({ productId, salePrice, startTime, endTime, saleStock });
    },

    updateFlashSale(id, payload) {
      return db.updateFlashSale(id, payload);
    },
  };
}
