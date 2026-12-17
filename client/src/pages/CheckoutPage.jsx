import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ShieldCheck, CheckCircle2 } from 'lucide-react';
import { api, ApiError } from '../services/api.js';
import { useApp } from '../context/AppContext.jsx';
import { CountdownTimer } from '../components/CountdownTimer.jsx';
import { formatINR } from '../components/ProductCard.jsx';

export function CheckoutPage() {
  const [searchParams] = useSearchParams();
  const reservationId = searchParams.get('reservationId');
  const navigate = useNavigate();
  const { token, user, cart, clearCart, notify } = useApp();

  const [reservation, setReservation] = useState(null);
  const [shippingAddress, setShippingAddress] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('card');
  const [simulateOutcome, setSimulateOutcome] = useState('success');
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [confirmedOrder, setConfirmedOrder] = useState(null);

  useEffect(() => {
    if (!token) {
      navigate('/auth');
      return;
    }
    if (reservationId) {
      api
        .getReservation(token, reservationId)
        .then((res) => setReservation(res.reservation))
        .catch((err) => setError(err.message));
    }
  }, [token, reservationId, navigate]);

  async function handleCheckout(event) {
    event.preventDefault();
    setSubmitting(true);
    setError('');

    try {
      const payload = reservationId
        ? { reservationId, shippingAddress, paymentMethod, simulateOutcome }
        : {
            items: cart.map((i) => ({ productId: i.productId, quantity: i.quantity })),
            shippingAddress,
            paymentMethod,
            simulateOutcome,
          };

      const res = await api.placeOrder(token, idempotencyKey, payload);
      if (res.order) {
        if (!reservationId) clearCart();
        setConfirmedOrder(res.order);
        notify('Order Confirmed', `Order ${res.order.orderCode} placed.`);
      } else {
        notify('Payment Pending', res.message || 'Payment is pending.');
      }
    } catch (err) {
      if (err instanceof ApiError) {
        setError(`${err.code}: ${err.message}`);
      } else {
        setError('Checkout request failed.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCancelReservation() {
    if (!reservation) return;
    try {
      await api.cancelReservation(token, reservation.id);
      notify('Reservation Released', 'Held inventory returned to available stock.');
      navigate('/products');
    } catch (err) {
      notify('Error', err.message, 'error');
    }
  }

  if (confirmedOrder) {
    return (
      <div className="fd-panel" style={{ maxWidth: 580, margin: '0 auto' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, color: '#15803d' }}>
          <CheckCircle2 size={28} />
          <h2 style={{ margin: 0 }}>Order Confirmed!</h2>
        </div>
        <p style={{ color: '#475569' }}>
          Reference <strong className="mono">{confirmedOrder.orderCode}</strong> · Total{' '}
          <strong>{formatINR(confirmedOrder.totalAmount)}</strong>
        </p>
        <div style={{ fontSize: 13, color: '#475569', marginBottom: 18 }}>
          Idempotency Key: <span className="mono">{confirmedOrder.idempotencyKey}</span>
        </div>
        <div style={{ display: 'flex', gap: 10 }}>
          <Link to="/orders" className="fd-btn fd-btn-primary">
            View My Orders
          </Link>
          <Link to="/products" className="fd-btn fd-btn-secondary">
            Continue Shopping
          </Link>
        </div>
      </div>
    );
  }

  const totalAmount = reservation
    ? reservation.unitPrice * reservation.quantity
    : cart.reduce((sum, i) => sum + i.price * i.quantity, 0);

  if (!reservation && cart.length === 0) {
    return (
      <div className="fd-panel fd-empty">
        No active reservation or cart items to check out.{' '}
        <Link to="/products" className="fd-btn fd-btn-primary" style={{ marginLeft: 8 }}>
          Browse Products
        </Link>
      </div>
    );
  }

  return (
    <div className="fd-two-col">
      <section className="fd-panel">
        <h2 style={{ marginTop: 0 }}>Checkout &amp; Simulated Payment</h2>

        {reservation ? (
          <div
            style={{
              background: '#eef2ff',
              border: '1px solid #c7d2fe',
              borderRadius: 10,
              padding: 12,
              marginBottom: 16,
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: 10,
            }}
          >
            <div>
              <strong>Inventory Held:</strong> {reservation.quantity}x {reservation.productName}
              <div style={{ marginTop: 4 }}>
                <CountdownTimer targetIso={reservation.expiresAt} label="Expires in" />
              </div>
            </div>
            <button
              type="button"
              className="fd-btn fd-btn-secondary fd-btn-sm"
              onClick={handleCancelReservation}
            >
              Release Hold
            </button>
          </div>
        ) : null}

        {error ? (
          <div className="fd-alert-err" style={{ marginBottom: 14 }}>
            {error}
          </div>
        ) : null}

        <form className="fd-form" onSubmit={handleCheckout}>
          <div className="fd-field">
            <label htmlFor="ship-addr">Shipping Address</label>
            <textarea
              id="ship-addr"
              rows={3}
              required
              className="fd-textarea"
              placeholder="House/Hostel No, Street, City, PIN"
              value={shippingAddress}
              onChange={(e) => setShippingAddress(e.target.value)}
            />
          </div>

          <div className="fd-field">
            <label htmlFor="pay-method">Payment Method (Simulated Gateway)</label>
            <select
              id="pay-method"
              className="fd-select"
              value={paymentMethod}
              onChange={(e) => setPaymentMethod(e.target.value)}
            >
              <option value="card">Simulated Credit / Debit Card</option>
              <option value="upi">Simulated UPI</option>
              <option value="wallet">Simulated Wallet</option>
            </select>
          </div>

          <div className="fd-field">
            <label htmlFor="pay-outcome">Simulate Payment Outcome</label>
            <select
              id="pay-outcome"
              className="fd-select"
              value={simulateOutcome}
              onChange={(e) => setSimulateOutcome(e.target.value)}
            >
              <option value="success">Success (Confirm Order)</option>
              <option value="failure">Failure (Release Inventory)</option>
              <option value="pending">Pending (Keep Reservation Held)</option>
            </select>
          </div>

          <div style={{ fontSize: 12, color: '#64748b' }}>
            <ShieldCheck size={14} style={{ verticalAlign: 'middle', marginRight: 4 }} />
            Idempotency-Key: <span className="mono">{idempotencyKey}</span>
          </div>

          <button type="submit" className="fd-btn fd-btn-primary" disabled={submitting}>
            {submitting ? 'Processing…' : `Pay ${formatINR(totalAmount)}`}
          </button>
        </form>
      </section>

      <aside className="fd-panel">
        <h3 style={{ marginTop: 0 }}>Order Summary</h3>
        <div style={{ fontSize: 13, color: '#475569', marginBottom: 12 }}>
          Customer: <strong>{user?.name}</strong> ({user?.email})
        </div>

        {reservation ? (
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 10 }}>
            <span>
              {reservation.productName} × {reservation.quantity}
            </span>
            <strong>{formatINR(reservation.unitPrice * reservation.quantity)}</strong>
          </div>
        ) : (
          cart.map((item) => (
            <div
              key={item.productId}
              style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 10 }}
            >
              <span>
                {item.name} × {item.quantity}
              </span>
              <strong>{formatINR(item.price * item.quantity)}</strong>
            </div>
          ))
        )}

        <div
          style={{
            borderTop: '1px solid var(--border)',
            paddingTop: 12,
            marginTop: 12,
            display: 'flex',
            justifyContent: 'space-between',
            fontSize: 18,
            fontWeight: 800,
          }}
        >
          <span>Total</span>
          <span>{formatINR(totalAmount)}</span>
        </div>
      </aside>
    </div>
  );
}
