import crypto from 'node:crypto';
import { ApiError } from '../utils/errors.js';
import { hashRequestPayload } from '../utils/crypto.js';
import { evaluateSimulatedPayment } from './paymentService.js';

export function createOrderService(db) {
  return {
    async placeOrder({ userId, idempotencyKeyHeader, body }) {
      const shippingAddress =
        typeof body?.shippingAddress === 'string' ? body.shippingAddress.trim() : '';
      if (shippingAddress.length < 5) {
        throw new ApiError(
          400,
          'VALIDATION_ERROR',
          'Shipping address must be at least 5 characters.',
          { fields: { shippingAddress: 'Enter a complete shipping address.' } }
        );
      }

      const idempotencyKey =
        typeof idempotencyKeyHeader === 'string' && idempotencyKeyHeader.trim()
          ? idempotencyKeyHeader.trim()
          : crypto.randomUUID();

      const payment = evaluateSimulatedPayment({
        paymentMethod: body?.paymentMethod,
        simulateOutcome: body?.simulateOutcome,
      });

      const canonicalPayload = {
        reservationId: body?.reservationId || null,
        items: Array.isArray(body?.items)
          ? body.items.map((i) => ({ productId: i.productId, quantity: Number(i.quantity) }))
          : [],
        shippingAddress,
        paymentOutcome: payment.outcome,
      };
      const requestHash = hashRequestPayload(canonicalPayload);

      return db.placeOrder({
        userId,
        idempotencyKey,
        requestHash,
        reservationId: canonicalPayload.reservationId,
        items: canonicalPayload.items,
        shippingAddress,
        paymentOutcome: payment.outcome,
      });
    },

    getMyOrders(userId) {
      return db.getOrdersByUser(userId);
    },

    async getOrderById(orderId, user) {
      const order = await db.getOrderById(orderId);
      if (!order) {
        throw new ApiError(404, 'ORDER_NOT_FOUND', 'Order not found.');
      }
      if (user.role !== 'admin' && order.userId !== user.id) {
        throw new ApiError(403, 'FORBIDDEN', 'You do not have access to this order.');
      }
      return order;
    },

    getAllOrders(filters) {
      return db.getAllOrders(filters);
    },

    cancelOrder(orderId) {
      return db.cancelOrder(orderId);
    },
  };
}
