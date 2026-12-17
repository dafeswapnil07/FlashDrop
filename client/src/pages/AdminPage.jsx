import { useCallback, useEffect, useState } from 'react';
import { api, ApiError } from '../services/api.js';
import { useApp } from '../context/AppContext.jsx';
import { formatINR } from '../components/ProductCard.jsx';

export function AdminPage() {
  const { token, user, setSession, notify } = useApp();
  const [tab, setTab] = useState('dashboard');

  // Admin Login state when unauthenticated or non-admin
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loginError, setLoginError] = useState('');

  // Console Data
  const [dashboard, setDashboard] = useState(null);
  const [products, setProducts] = useState([]);
  const [flashSales, setFlashSales] = useState([]);
  const [orders, setOrders] = useState([]);
  const [orderStatusFilter, setOrderStatusFilter] = useState('all');
  const [logs, setLogs] = useState([]);

  // Product Form
  const [prodForm, setProdForm] = useState({
    name: '',
    description: '',
    price: '',
    stock: '',
    category: 'Smartphones',
  });

  // Flash Sale Form
  const [saleForm, setSaleForm] = useState({
    productId: '',
    salePrice: '',
    saleStock: '',
    durationMinutes: '60',
  });

  const isAdmin = Boolean(token && user?.role === 'admin');

  const loadAdminData = useCallback(async () => {
    if (!isAdmin) return;
    try {
      const [dashRes, prodRes, saleRes, ordRes, logRes] = await Promise.all([
        api.getAdminDashboard(token),
        api.getProducts({ includeInactive: true }),
        api.getFlashSales(),
        api.getAdminOrders(token, orderStatusFilter),
        api.getInventoryLogs(token),
      ]);
      setDashboard(dashRes);
      setProducts(prodRes.products || []);
      setFlashSales(saleRes.flashSales || []);
      setOrders(ordRes.orders || []);
      setLogs(logRes.logs || []);
      setSaleForm((prev) => ({
        ...prev,
        productId: prev.productId || prodRes.products?.[0]?.id || '',
      }));
    } catch (err) {
      notify('Admin sync failed', err.message, 'error');
    }
  }, [isAdmin, token, orderStatusFilter, notify]);

  useEffect(() => {
    loadAdminData();
    if (!isAdmin) return undefined;
    const id = setInterval(loadAdminData, 5000);
    return () => clearInterval(id);
  }, [isAdmin, loadAdminData]);

  async function handleAdminLogin(e) {
    e.preventDefault();
    setLoginError('');
    try {
      const res = await api.login({ email, password });
      if (res.user.role !== 'admin') {
        setLoginError('This account does not have administrator privileges.');
        return;
      }
      setSession(res.token, res.user);
      notify('Admin Signed In', `Welcome, ${res.user.name}`);
    } catch (err) {
      setLoginError(err.message);
    }
  }

  async function handleCreateProduct(e) {
    e.preventDefault();
    try {
      await api.createProduct(token, {
        ...prodForm,
        price: Number(prodForm.price),
        stock: Number(prodForm.stock),
      });
      setProdForm({ name: '', description: '', price: '', stock: '', category: 'Smartphones' });
      notify('Product Created', 'Inventory item added.');
      loadAdminData();
    } catch (err) {
      notify('Error', err.message, 'error');
    }
  }

  async function handleRestock(product) {
    const nextStock = Number(window.prompt(`Set new stock for ${product.name}:`, String(product.stock)));
    if (!Number.isInteger(nextStock) || nextStock < 0) return;
    try {
      await api.updateProduct(token, product.id, { stock: nextStock });
      notify('Inventory Updated', `${product.name} stock set to ${nextStock}.`);
      loadAdminData();
    } catch (err) {
      notify('Error', err.message, 'error');
    }
  }

  async function handleDeleteProduct(product) {
    try {
      await api.deleteProduct(token, product.id);
      notify('Product Deleted', product.name);
      loadAdminData();
    } catch (err) {
      notify('Error', err.message, 'error');
    }
  }

  async function handleCreateFlashSale(e) {
    e.preventDefault();
    const now = Date.now();
    const durationMs = Number(saleForm.durationMinutes || 60) * 60 * 1000;
    try {
      await api.createFlashSale(token, {
        productId: saleForm.productId,
        salePrice: Number(saleForm.salePrice),
        saleStock: Number(saleForm.saleStock),
        startTime: new Date(now).toISOString(),
        endTime: new Date(now + durationMs).toISOString(),
      });
      setSaleForm((p) => ({ ...p, salePrice: '', saleStock: '' }));
      notify('Flash Sale Live', 'Sale scheduled and active.');
      loadAdminData();
    } catch (err) {
      notify('Error', err.message, 'error');
    }
  }

  async function handleCancelOrder(order) {
    try {
      await api.cancelOrder(token, order.id);
      notify('Order Cancelled', `${order.orderCode} cancelled and stock restored.`);
      loadAdminData();
    } catch (err) {
      notify('Error', err instanceof ApiError ? err.message : 'Cancel failed', 'error');
    }
  }

  if (!isAdmin) {
    return (
      <div className="fd-panel" style={{ maxWidth: 440, margin: '24px auto' }}>
        <h2 style={{ marginTop: 0 }}>Administrator Sign-In</h2>
        <p style={{ fontSize: 13, color: '#475569' }}>
          Authorized administrators manage products, flash sales, orders, and inventory logs.
        </p>
        {loginError ? (
          <div className="fd-alert-err" style={{ marginBottom: 12 }}>
            {loginError}
          </div>
        ) : null}
        <form className="fd-form" onSubmit={handleAdminLogin}>
          <div className="fd-field">
            <label htmlFor="adm-email">Admin Email</label>
            <input
              id="adm-email"
              type="email"
              required
              className="fd-input"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>
          <div className="fd-field">
            <label htmlFor="adm-pass">Password</label>
            <input
              id="adm-pass"
              type="password"
              required
              className="fd-input"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>
          <button type="submit" className="fd-btn fd-btn-primary">
            Sign In to Admin Console
          </button>
        </form>
      </div>
    );
  }

  return (
    <div>
      <div className="fd-section-head">
        <h2>Admin Operations Console</h2>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {[
            ['dashboard', 'Dashboard'],
            ['products', 'Products'],
            ['sales', 'Flash Sales'],
            ['orders', 'Orders'],
            ['inventory', 'Inventory & Logs'],
          ].map(([key, label]) => (
            <button
              key={key}
              type="button"
              className={`fd-btn fd-btn-sm ${tab === key ? 'fd-btn-primary' : 'fd-btn-secondary'}`}
              onClick={() => setTab(key)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {tab === 'dashboard' && dashboard ? (
        <>
          <div className="fd-kpi-grid">
            <div className="fd-kpi-card">
              <span>Total Products</span>
              <strong>{dashboard.stats.totalProducts}</strong>
            </div>
            <div className="fd-kpi-card">
              <span>Total Orders</span>
              <strong>{dashboard.stats.totalOrders}</strong>
            </div>
            <div className="fd-kpi-card">
              <span>Total Revenue</span>
              <strong>{formatINR(dashboard.stats.totalRevenue)}</strong>
            </div>
            <div className="fd-kpi-card">
              <span>Active Flash Sales</span>
              <strong>{dashboard.stats.activeFlashSales}</strong>
            </div>
            <div className="fd-kpi-card">
              <span>Low-Stock Alerts (≤5)</span>
              <strong style={{ color: dashboard.stats.lowStockCount > 0 ? '#b45309' : '#15803d' }}>
                {dashboard.stats.lowStockCount}
              </strong>
            </div>
          </div>

          <div className="fd-panel">
            <h3 style={{ marginTop: 0 }}>Low-Stock Products</h3>
            {dashboard.lowStockProducts.length === 0 ? (
              <p style={{ color: '#475569' }}>All products are well stocked.</p>
            ) : (
              <div className="fd-table-wrap">
                <table className="fd-table">
                  <thead>
                    <tr>
                      <th>Product</th>
                      <th>Category</th>
                      <th>Available</th>
                      <th>Reserved</th>
                      <th>Sold</th>
                    </tr>
                  </thead>
                  <tbody>
                    {dashboard.lowStockProducts.map((p) => (
                      <tr key={p.id}>
                        <td style={{ fontWeight: 600 }}>{p.name}</td>
                        <td>{p.category}</td>
                        <td>
                          <span className="fd-badge fd-badge-amber">{p.stock}</span>
                        </td>
                        <td>{p.reservedStock}</td>
                        <td>{p.soldStock}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      ) : null}

      {tab === 'products' ? (
        <div className="fd-two-col">
          <div className="fd-panel">
            <h3 style={{ marginTop: 0 }}>Add New Product</h3>
            <form className="fd-form" onSubmit={handleCreateProduct}>
              <div className="fd-field">
                <label>Product Name</label>
                <input
                  required
                  className="fd-input"
                  value={prodForm.name}
                  onChange={(e) => setProdForm((p) => ({ ...p, name: e.target.value }))}
                />
              </div>
              <div className="fd-field">
                <label>Description</label>
                <textarea
                  required
                  rows={2}
                  className="fd-textarea"
                  value={prodForm.description}
                  onChange={(e) => setProdForm((p) => ({ ...p, description: e.target.value }))}
                />
              </div>
              <div className="fd-field">
                <label>Category</label>
                <select
                  className="fd-select"
                  value={prodForm.category}
                  onChange={(e) => setProdForm((p) => ({ ...p, category: e.target.value }))}
                >
                  <option>Smartphones</option>
                  <option>Audio</option>
                  <option>Laptops</option>
                  <option>Wearables</option>
                  <option>Accessories</option>
                </select>
              </div>
              <div className="fd-field">
                <label>Price (INR)</label>
                <input
                  type="number"
                  required
                  min={0}
                  className="fd-input"
                  value={prodForm.price}
                  onChange={(e) => setProdForm((p) => ({ ...p, price: e.target.value }))}
                />
              </div>
              <div className="fd-field">
                <label>Initial Stock</label>
                <input
                  type="number"
                  required
                  min={0}
                  className="fd-input"
                  value={prodForm.stock}
                  onChange={(e) => setProdForm((p) => ({ ...p, stock: e.target.value }))}
                />
              </div>
              <button type="submit" className="fd-btn fd-btn-primary">
                Create Product
              </button>
            </form>
          </div>

          <div className="fd-panel">
            <h3 style={{ marginTop: 0 }}>Manage Products ({products.length})</h3>
            <div className="fd-table-wrap">
              <table className="fd-table">
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Price</th>
                    <th>Stock</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {products.map((p) => (
                    <tr key={p.id}>
                      <td style={{ fontWeight: 600 }}>{p.name}</td>
                      <td>{formatINR(p.price)}</td>
                      <td>{p.stock}</td>
                      <td style={{ display: 'flex', gap: 6 }}>
                        <button
                          type="button"
                          className="fd-btn fd-btn-secondary fd-btn-sm"
                          onClick={() => handleRestock(p)}
                        >
                          Update Stock
                        </button>
                        <button
                          type="button"
                          className="fd-btn fd-btn-danger fd-btn-sm"
                          onClick={() => handleDeleteProduct(p)}
                        >
                          Delete
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : null}

      {tab === 'sales' ? (
        <div className="fd-two-col">
          <div className="fd-panel">
            <h3 style={{ marginTop: 0 }}>Schedule Flash Sale</h3>
            <form className="fd-form" onSubmit={handleCreateFlashSale}>
              <div className="fd-field">
                <label>Product</label>
                <select
                  className="fd-select"
                  value={saleForm.productId}
                  onChange={(e) => setSaleForm((s) => ({ ...s, productId: e.target.value }))}
                >
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} (Reg: {formatINR(p.price)})
                    </option>
                  ))}
                </select>
              </div>
              <div className="fd-field">
                <label>Sale Price (INR)</label>
                <input
                  type="number"
                  required
                  min={0}
                  className="fd-input"
                  value={saleForm.salePrice}
                  onChange={(e) => setSaleForm((s) => ({ ...s, salePrice: e.target.value }))}
                />
              </div>
              <div className="fd-field">
                <label>Sale Inventory Cap</label>
                <input
                  type="number"
                  required
                  min={1}
                  className="fd-input"
                  value={saleForm.saleStock}
                  onChange={(e) => setSaleForm((s) => ({ ...s, saleStock: e.target.value }))}
                />
              </div>
              <div className="fd-field">
                <label>Duration (Minutes)</label>
                <input
                  type="number"
                  required
                  min={5}
                  className="fd-input"
                  value={saleForm.durationMinutes}
                  onChange={(e) => setSaleForm((s) => ({ ...s, durationMinutes: e.target.value }))}
                />
              </div>
              <button type="submit" className="fd-btn fd-btn-primary">
                Launch Flash Sale
              </button>
            </form>
          </div>

          <div className="fd-panel">
            <h3 style={{ marginTop: 0 }}>Flash Sales ({flashSales.length})</h3>
            <div className="fd-table-wrap">
              <table className="fd-table">
                <thead>
                  <tr>
                    <th>Product</th>
                    <th>Sale Price</th>
                    <th>Progress</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {flashSales.map((s) => (
                    <tr key={s.id}>
                      <td style={{ fontWeight: 600 }}>{s.productName}</td>
                      <td>{formatINR(s.salePrice)}</td>
                      <td>
                        {s.soldCount} / {s.saleStock}
                      </td>
                      <td>
                        <span
                          className={`fd-badge ${
                            s.status === 'active'
                              ? 'fd-badge-green'
                              : s.status === 'scheduled'
                              ? 'fd-badge-amber'
                              : 'fd-badge-red'
                          }`}
                        >
                          {s.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : null}

      {tab === 'orders' ? (
        <div className="fd-panel">
          <div className="fd-section-head">
            <h3>Order Management ({orders.length})</h3>
            <select
              className="fd-select"
              value={orderStatusFilter}
              onChange={(e) => setOrderStatusFilter(e.target.value)}
            >
              <option value="all">All Statuses</option>
              <option value="confirmed">Confirmed</option>
              <option value="cancelled">Cancelled</option>
            </select>
          </div>
          <div className="fd-table-wrap">
            <table className="fd-table">
              <thead>
                <tr>
                  <th>Order Code</th>
                  <th>Customer</th>
                  <th>Items</th>
                  <th>Total</th>
                  <th>Status</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {orders.map((o) => (
                  <tr key={o.id}>
                    <td className="mono" style={{ fontWeight: 700 }}>
                      {o.orderCode}
                    </td>
                    <td>
                      <div>{o.customerName}</div>
                      <div style={{ fontSize: 12, color: '#64748b' }}>{o.customerEmail}</div>
                    </td>
                    <td>
                      {o.items.map((it, idx) => (
                        <div key={idx}>
                          {it.productName} × {it.quantity}
                        </div>
                      ))}
                    </td>
                    <td>{formatINR(o.totalAmount)}</td>
                    <td>
                      <span
                        className={`fd-badge ${
                          o.status === 'confirmed' ? 'fd-badge-green' : 'fd-badge-red'
                        }`}
                      >
                        {o.status}
                      </span>
                    </td>
                    <td>
                      {o.status === 'confirmed' ? (
                        <button
                          type="button"
                          className="fd-btn fd-btn-danger fd-btn-sm"
                          onClick={() => handleCancelOrder(o)}
                        >
                          Cancel Order
                        </button>
                      ) : (
                        <span style={{ fontSize: 12, color: '#64748b' }}>Restored</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}

      {tab === 'inventory' ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          <div className="fd-panel">
            <h3 style={{ marginTop: 0 }}>Live Inventory Distribution</h3>
            <div className="fd-table-wrap">
              <table className="fd-table">
                <thead>
                  <tr>
                    <th>Product</th>
                    <th>Available Stock</th>
                    <th>Reserved Stock</th>
                    <th>Sold Stock</th>
                  </tr>
                </thead>
                <tbody>
                  {products.map((p) => (
                    <tr key={p.id}>
                      <td style={{ fontWeight: 600 }}>{p.name}</td>
                      <td>{p.stock}</td>
                      <td>{p.reservedStock}</td>
                      <td>{p.soldStock}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="fd-panel">
            <h3 style={{ marginTop: 0 }}>Inventory Audit Trail ({logs.length})</h3>
            <div className="fd-table-wrap">
              <table className="fd-table">
                <thead>
                  <tr>
                    <th>Time</th>
                    <th>Product</th>
                    <th>Operation</th>
                    <th>Delta</th>
                    <th>Stock Change</th>
                  </tr>
                </thead>
                <tbody>
                  {logs.map((l) => (
                    <tr key={l.id}>
                      <td className="mono" style={{ fontSize: 12 }}>
                        {new Date(l.createdAt).toLocaleTimeString('en-IN')}
                      </td>
                      <td>{l.productName}</td>
                      <td className="mono" style={{ fontSize: 12 }}>
                        {l.operation}
                      </td>
                      <td className="mono">{l.quantity > 0 ? `+${l.quantity}` : l.quantity}</td>
                      <td className="mono">
                        {l.previousStock} → {l.newStock}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
