import { Link, useNavigate } from 'react-router-dom';
import { Trash2, ArrowRight } from 'lucide-react';
import { useApp } from '../context/AppContext.jsx';
import { formatINR } from '../components/ProductCard.jsx';

export function CartPage() {
  const { cart, updateCartQty, removeFromCart, token, notify } = useApp();
  const navigate = useNavigate();

  const total = cart.reduce((sum, item) => sum + item.price * item.quantity, 0);

  if (cart.length === 0) {
    return (
      <div className="fd-panel fd-empty">
        <h2 style={{ marginTop: 0 }}>Your Cart is Empty</h2>
        <p>Browse active flash drops and add items to your cart.</p>
        <Link to="/products" className="fd-btn fd-btn-primary">
          Explore Products
        </Link>
      </div>
    );
  }

  return (
    <div className="fd-panel">
      <h2 style={{ marginTop: 0 }}>Shopping Cart ({cart.length})</h2>

      <div className="fd-table-wrap">
        <table className="fd-table">
          <thead>
            <tr>
              <th>Product</th>
              <th>Unit Price</th>
              <th>Quantity</th>
              <th>Subtotal</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            {cart.map((item) => (
              <tr key={item.productId}>
                <td style={{ fontWeight: 600 }}>{item.name}</td>
                <td>{formatINR(item.price)}</td>
                <td>
                  <input
                    type="number"
                    min={1}
                    max={item.maxStock || 99}
                    value={item.quantity}
                    className="fd-input"
                    style={{ width: 82 }}
                    onChange={(e) =>
                      updateCartQty(item.productId, Math.max(1, Number(e.target.value) || 1))
                    }
                  />
                </td>
                <td style={{ fontWeight: 700 }}>{formatINR(item.price * item.quantity)}</td>
                <td>
                  <button
                    type="button"
                    className="fd-btn fd-btn-danger fd-btn-sm"
                    onClick={() => removeFromCart(item.productId)}
                  >
                    <Trash2 size={14} /> Remove
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 12,
          marginTop: 18,
          paddingTop: 14,
          borderTop: '1px solid var(--border)',
        }}
      >
        <div style={{ fontSize: 20, fontWeight: 800 }}>Total: {formatINR(total)}</div>
        <button
          type="button"
          className="fd-btn fd-btn-primary"
          onClick={() => {
            if (!token) {
              notify('Sign in required', 'Please sign in before checkout.', 'error');
              navigate('/auth');
              return;
            }
            navigate('/checkout');
          }}
        >
          Proceed to Checkout <ArrowRight size={16} />
        </button>
      </div>
    </div>
  );
}
