import { ApiError } from '../utils/errors.js';

const VALID_OUTCOMES = new Set(['success', 'failure', 'pending']);

/**
 * Simulated Payment Service Abstraction.
 * Explicitly models payment gateway outcomes (success, failure, pending)
 * so real Stripe/Razorpay integration can replace evaluateSimulatedPayment later.
 */
export function evaluateSimulatedPayment({ paymentMethod = 'card', simulateOutcome = 'success' } = {}) {
  const outcome = String(simulateOutcome || 'success').toLowerCase();
  if (!VALID_OUTCOMES.has(outcome)) {
    throw new ApiError(
      400,
      'INVALID_PAYMENT_OUTCOME',
      'simulateOutcome must be one of: success, failure, pending.'
    );
  }
  return {
    provider: 'simulated-gateway',
    paymentMethod,
    outcome,
  };
}
