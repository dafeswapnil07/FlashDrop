import { config } from '../config/index.js';
import { ApiError } from '../utils/errors.js';

export function createReservationService(db) {
  return {
    reserve({ userId, productId, quantity, ttlMs = config.reservationTtlMs }) {
      const qty = Number(quantity);
      if (!productId || !Number.isInteger(qty) || qty <= 0) {
        throw new ApiError(400, 'VALIDATION_ERROR', 'productId and a positive integer quantity are required.');
      }
      return db.createReservation({ userId, productId, quantity: qty, ttlMs });
    },

    async getReservation(id, user) {
      const reservation = await db.getReservationById(id);
      if (!reservation) {
        throw new ApiError(404, 'RESERVATION_NOT_FOUND', 'Reservation not found.');
      }
      if (user.role !== 'admin' && reservation.userId !== user.id) {
        throw new ApiError(403, 'FORBIDDEN', 'You do not have access to this reservation.');
      }
      return reservation;
    },

    cancelReservation(id, user) {
      return db.cancelReservation(id, {
        userId: user.id,
        isAdmin: user.role === 'admin',
      });
    },
  };
}
