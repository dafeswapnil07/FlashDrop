import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Flame, ArrowRight, ShieldCheck } from 'lucide-react';
import { api } from '../services/api.js';
import { ProductCard, formatINR } from '../components/ProductCard.jsx';
import { CountdownTimer } from '../components/CountdownTimer.jsx';

export function LandingPage() {
  const [products, setProducts] = useState([]);
  const [flashSales, setFlashSales] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const [prodRes, saleRes] = await Promise.all([api.getProducts(), api.getFlashSales()]);
        if (!active) return;
        setProducts(prodRes.products || []);
        setFlashSales(saleRes.flashSales || []);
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
  }, []);

  const activeSales = flashSales.filter((s) => s.status === 'active');
  const totalAvailableUnits = products.reduce((sum, p) => sum + p.stock, 0);

  return (
    <div>
      <section className="fd-hero">
        <div>
          <span className="fd-badge fd-badge-indigo" style={{ background: 'rgba(255,255,255,0.14)', color: '#fff' }}>
            <ShieldCheck size={13} style={{ marginRight: 5 }} /> Atomic Inventory &amp; Idempotent Checkout
          </span>
          <h1>Limited-Stock Flash Drops. Zero Overselling.</h1>
          <p>
            Compete for limited-run hardware drops backed by transactional inventory locking,
            10-minute checkout reservations, and idempotent order processing.
          </p>
          <div style={{ display: 'flex', gap: 10, marginTop: 18, flexWrap: 'wrap' }}>
            <Link to="/products" className="fd-btn fd-btn-primary">
              Browse All Drops <ArrowRight size={16} />
            </Link>
            <Link to="/orders" className="fd-btn fd-btn-ghost">
              Track My Orders
            </Link>
          </div>
        </div>

        <div className="fd-hero-stats">
          <div className="fd-hero-stat">
            <span>Active Flash Sales</span>
            <strong>{activeSales.length}</strong>
          </div>
          <div className="fd-hero-stat">
            <span>Live Units Available</span>
            <strong>{totalAvailableUnits}</strong>
          </div>
          <div className="fd-hero-stat">
            <span>Products Catalog</span>
            <strong>{products.length}</strong>
          </div>
          <div className="fd-hero-stat">
            <span>Reservation Window</span>
            <strong>10 min</strong>
          </div>
        </div>
      </section>

      {activeSales.length > 0 ? (
        <section style={{ marginBottom: 30 }}>
          <div className="fd-section-head">
            <h2>
              <Flame size={20} color="#dc2626" style={{ verticalAlign: 'middle', marginRight: 6 }} />
              Live Flash Sales
            </h2>
            <Link to="/products" className="fd-btn fd-btn-secondary fd-btn-sm">
              View All
            </Link>
          </div>
          <div className="fd-grid">
            {activeSales.map((sale) => (
              <div key={sale.id} className="fd-panel" style={{ marginBottom: 0 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
                  <span className="fd-badge fd-badge-red">LIVE DROP</span>
                  <CountdownTimer targetIso={sale.endTime} label="Ends" />
                </div>
                <h3 style={{ margin: '0 0 6px', fontSize: 17 }}>{sale.productName}</h3>
                <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, marginBottom: 10 }}>
                  <span className="fd-price">{formatINR(sale.salePrice)}</span>
                  <span className="fd-old-price">{formatINR(sale.originalPrice)}</span>
                </div>
                <div style={{ fontSize: 13, color: '#475569', marginBottom: 12 }}>
                  Remaining drop stock: <strong>{sale.productStock}</strong> · Sold:{' '}
                  <strong>{sale.soldCount}</strong> / {sale.saleStock}
                </div>
                <Link
                  to={`/products/${sale.productId}`}
                  className="fd-btn fd-btn-primary fd-btn-sm"
                  style={{ width: '100%' }}
                >
                  Grab This Drop
                </Link>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      <section>
        <div className="fd-section-head">
          <h2>Featured Inventory</h2>
          <Link to="/products" className="fd-btn fd-btn-secondary fd-btn-sm">
            Explore Catalog
          </Link>
        </div>

        {loading ? (
          <div className="fd-grid">
            {[1, 2, 3].map((n) => (
              <div key={n} className="fd-skeleton" />
            ))}
          </div>
        ) : (
          <div className="fd-grid">
            {products.map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
