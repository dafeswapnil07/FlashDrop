import { useEffect, useState } from 'react';
import { Search } from 'lucide-react';
import { api } from '../services/api.js';
import { ProductCard } from '../components/ProductCard.jsx';

export function ProductsPage() {
  const [products, setProducts] = useState([]);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('all');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const res = await api.getProducts({ category, search });
        if (active) setProducts(res.products || []);
      } finally {
        if (active) setLoading(false);
      }
    };
    const timer = setTimeout(load, 150);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [category, search]);

  const categories = ['all', 'Smartphones', 'Audio', 'Laptops', 'Wearables', 'Accessories'];

  return (
    <div>
      <div className="fd-section-head">
        <h2>Product Catalog</h2>
      </div>

      <div className="fd-panel fd-filter-bar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flex: '1 1 260px' }}>
          <Search size={17} color="#64748b" />
          <input
            type="search"
            className="fd-input"
            style={{ width: '100%' }}
            placeholder="Search products by name or keyword…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <select
            className="fd-select"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            aria-label="Filter by category"
          >
            {categories.map((c) => (
              <option key={c} value={c}>
                {c === 'all' ? 'All Categories' : c}
              </option>
            ))}
          </select>
        </div>
      </div>

      {loading ? (
        <div className="fd-grid">
          {[1, 2, 3].map((n) => (
            <div key={n} className="fd-skeleton" />
          ))}
        </div>
      ) : products.length === 0 ? (
        <div className="fd-panel fd-empty">No products match your search criteria.</div>
      ) : (
        <div className="fd-grid">
          {products.map((product) => (
            <ProductCard key={product.id} product={product} />
          ))}
        </div>
      )}
    </div>
  );
}
