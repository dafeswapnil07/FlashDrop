import { useEffect, useState } from 'react';
import { useNavigate, useParams, Link } from 'react-router-dom';
import { ShoppingCart, Zap, ArrowLeft } from 'lucide-react';
import { api, ApiError } from '../services/api.js';
import { useApp } from '../context/AppContext.jsx';
import { CountdownTimer } from '../components/CountdownTimer.jsx';
import { formatINR } from '../components/ProductCard.jsx';

export function ProductDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { token, user, addToCart, notify } = useApp();

  const [product, setProduct] = useState(null);
  const [quantity, setQuantity] = useState(1);
  const [loading, setLoading] = useState(true);
  const [reserving, setReserving] = useState(false);

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const res = await api.getProduct(id);
        if (active) setProduct(res.product);
      } catch (err) {
        if (active) notify('Error', err.message, 'error');
      } finally {
        if (active) setLoading(false);
      }
    };
    load();
    const timer = setInterval(load, 5000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [id, notify]);

  async function handleInstantReserve() {
    if (!token || !user) {
      notify('Sign in required', 'Please sign in before reserving flash sale inventory.', 'error');
      navigate('/auth');
      return;
    }
    setReserving(true);
    try {
      const { reservation } = await api.createReservation(token, {
        productId: product.id,
        quantity,
      });
      notify('Inventory Reserved', `${quantity} unit(s) held for 10 minutes.`);
      navigate(`/checkout?reservationId=${reservation.id}`);
    } catch (err) {
      if (err instanceof ApiError) {
        notify(err.code, err.message, 'error');
      } else {
        notify('Reservation failed', 'Please try again.', 'error');
      }
    } finally {
      setReserving(false);
    }
  }

  if (loading) {
    return <div className="fd-skeleton" style={{ height: 380 }} />;
  }

  if (!product) {
    return (
      <div className="fd-panel fd-empty">
        Product not found. <Link to="/products">Back to catalog</Link>
      </div>
    );
  }

  const isFlashActive = product.flashSale?.status === 'active';
  const effectivePrice = isFlashActive ? product.flashSale.salePrice : product.price;
  const soldOut = product.stock <= 0;

  return (
    <div>
      <Link
        to="/products"
        className="fd-btn fd-btn-secondary fd-btn-sm"
        style={{ marginBottom: 16 }}
      >
        <ArrowLeft size={14} /> Back to Catalog
      </Link>

      <div className="fd-panel fd-two-col">
        <div>
          <img
            src={product.image}
            alt={product.name}
            style={{ width: '100%', borderRadius: 12, display: 'block' }}
          />
        </div>

        <div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 10 }}>
            <span className="fd-badge fd-badge-indigo">{product.category}</span>
            {soldOut ? (
              <span className="fd-badge fd-badge-red">Sold Out</span>
            ) : (
              <span className="fd-badge fd-badge-green">{product.stock} Available</span>
            )}
            {product.reservedStock > 0 ? (
              <span className="fd-badge fd-badge-amber">{product.reservedStock} Reserved</span>
            ) : null}
          </div>

          <h1 style={{ margin: '0 0 10px', fontSize: 26 }}>{product.name}</h1>
          <p style={{ margin: '0 0 16px', color: '#475569' }}>{product.description}</p>

          {isFlashActive ? (
            <div style={{ marginBottom: 14 }}>
              <CountdownTimer targetIso={product.flashSale.endTime} label="Flash Sale ends in" />
            </div>
          ) : null}

          <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, marginBottom: 18 }}>
            <span style={{ fontSize: 28, fontWeight: 800 }}>{formatINR(effectivePrice)}</span>
            {isFlashActive ? (
              <span className="fd-old-price" style={{ fontSize: 16 }}>
                {formatINR(product.price)}
              </span>
            ) : null}
          </div>

          <div className="fd-field" style={{ maxWidth: 160, marginBottom: 18 }}>
            <label htmlFor="qty-input">Quantity</label>
            <input
              id="qty-input"
              type="number"
              min={1}
              max={Math.max(1, product.stock)}
              value={quantity}
              disabled={soldOut}
              className="fd-input"
              onChange={(e) =>
                setQuantity(Math.max(1, Math.min(product.stock || 1, Number(e.target.value) || 1)))
              }
            />
          </div>

          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="fd-btn fd-btn-primary"
              disabled={soldOut || reserving}
              onClick={handleInstantReserve}
            >
              <Zap size={16} />
              {reserving ? 'Reserving…' : soldOut ? 'Sold Out' : 'Reserve & Buy Now'}
            </button>

            <button
              type="button"
              className="fd-btn fd-btn-secondary"
              disabled={soldOut}
              onClick={() => addToCart(product, quantity)}
            >
              <ShoppingCart size={16} /> Add to Cart
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
