import { Link } from 'react-router-dom';
import { ShoppingCart, Flame } from 'lucide-react';
import { CountdownTimer } from './CountdownTimer.jsx';
import { useApp } from '../context/AppContext.jsx';

export function formatINR(amount) {
  return `₹${Number(amount).toLocaleString('en-IN')}`;
}

export function ProductCard({ product }) {
  const { addToCart } = useApp();
  const isFlashActive = product.flashSale?.status === 'active';
  const effectivePrice = isFlashActive ? product.flashSale.salePrice : product.price;
  const soldOut = product.stock <= 0;
  const lowStock = product.stock > 0 && product.stock <= 5;

  return (
    <article className="fd-card">
      <Link to={`/products/${product.id}`} className="fd-card-img-wrap">
        <img src={product.image} alt={product.name} className="fd-card-img" />
        {isFlashActive ? (
          <span className="fd-flash-tag">
            <Flame size={13} /> FLASH DROP
          </span>
        ) : null}
      </Link>

      <div className="fd-card-body">
        <div className="fd-card-meta">
          <span className="fd-cat">{product.category}</span>
          {soldOut ? (
            <span className="fd-badge fd-badge-red">Sold Out</span>
          ) : lowStock ? (
            <span className="fd-badge fd-badge-amber">Only {product.stock} left</span>
          ) : (
            <span className="fd-badge fd-badge-green">{product.stock} in stock</span>
          )}
        </div>

        <Link to={`/products/${product.id}`} className="fd-card-title">
          {product.name}
        </Link>

        <p className="fd-card-desc">{product.description}</p>

        {isFlashActive ? (
          <div style={{ marginBottom: 8 }}>
            <CountdownTimer targetIso={product.flashSale.endTime} label="Ends in" />
          </div>
        ) : null}

        <div className="fd-card-footer">
          <div className="fd-price-block">
            <span className="fd-price">{formatINR(effectivePrice)}</span>
            {isFlashActive ? (
              <span className="fd-old-price">{formatINR(product.price)}</span>
            ) : null}
          </div>

          <div style={{ display: 'flex', gap: 6 }}>
            <Link to={`/products/${product.id}`} className="fd-btn fd-btn-secondary fd-btn-sm">
              Details
            </Link>
            <button
              type="button"
              className="fd-btn fd-btn-primary fd-btn-sm"
              disabled={soldOut}
              onClick={() => addToCart(product, 1)}
            >
              <ShoppingCart size={14} /> {soldOut ? 'Out' : 'Add'}
            </button>
          </div>
        </div>
      </div>
    </article>
  );
}
