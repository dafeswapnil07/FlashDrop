import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../services/api.js';
import { useApp } from '../context/AppContext.jsx';
import { formatINR } from '../components/ProductCard.jsx';

export function OrdersPage() {
  const { token, user } = useApp();
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!token) {
      setLoading(false);
      return;
    }
    let active = true;
    const load = async () => {
      try {
        const res = await api.getMyOrders(token);
        if (active) setOrders(res.orders || []);
      } finally {
        if (active) setLoading(false);
      }
    };
    load();
    const id = setInterval(load, 5000);
    return () => {
      active = false;
      clearInterval(id);
    };
  }, [token]);

  if (!user) {
    return (
      <div className="fd-panel fd-empty">
        Please sign in to view your order history.{' '}
        <Link to="/auth" className="fd-btn fd-btn-primary" style={{ marginLeft: 8 }}>
          Sign In
        </Link>
      </div>
    );
  }

  return (
    <div className="fd-panel">
      <h2 style={{ marginTop: 0 }}>My Orders ({orders.length})</h2>

      {loading ? (
        <div className="fd-skeleton" style={{ height: 180 }} />
      ) : orders.length === 0 ? (
        <div className="fd-empty">
          You have not placed any orders yet.{' '}
          <Link to="/products" className="fd-btn fd-btn-primary" style={{ marginLeft: 8 }}>
            Browse Drops
          </Link>
        </div>
      ) : (
        <div className="fd-table-wrap">
          <table className="fd-table">
            <thead>
              <tr>
                <th>Order Code</th>
                <th>Items</th>
                <th>Total</th>
                <th>Payment</th>
                <th>Status</th>
                <th>Date</th>
              </tr>
            </thead>
            <tbody>
              {orders.map((order) => (
                <tr key={order.id}>
                  <td className="mono" style={{ fontWeight: 700 }}>
                    {order.orderCode}
                  </td>
                  <td>
                    {order.items.map((item, idx) => (
                      <div key={idx}>
                        {item.productName} × {item.quantity}
                      </div>
                    ))}
                  </td>
                  <td style={{ fontWeight: 700 }}>{formatINR(order.totalAmount)}</td>
                  <td>
                    <span className="fd-badge fd-badge-indigo">{order.paymentStatus}</span>
                  </td>
                  <td>
                    <span
                      className={`fd-badge ${
                        order.status === 'confirmed' ? 'fd-badge-green' : 'fd-badge-red'
                      }`}
                    >
                      {order.status}
                    </span>
                  </td>
                  <td className="mono" style={{ fontSize: 12 }}>
                    {new Date(order.createdAt).toLocaleString('en-IN')}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
