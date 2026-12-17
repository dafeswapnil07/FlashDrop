import { Link, NavLink, useNavigate } from 'react-router-dom';
import { ShoppingCart, Zap, ShieldCheck, LogOut, User, Package } from 'lucide-react';
import { useApp } from '../context/AppContext.jsx';

export function Navbar() {
  const { user, logout, cartCount } = useApp();
  const navigate = useNavigate();

  return (
    <header className="fd-header">
      <div className="fd-container fd-header-inner">
        <Link to="/" className="fd-brand">
          <div className="fd-logo">
            <Zap size={20} strokeWidth={2.5} />
          </div>
          <div>
            <span className="fd-brand-name">FlashDrop</span>
            <span className="fd-brand-sub">Concurrency-Safe Flash Commerce</span>
          </div>
        </Link>

        <nav className="fd-nav" aria-label="Main navigation">
          <NavLink to="/" end className={({ isActive }) => `fd-nav-link ${isActive ? 'active' : ''}`}>
            Drops
          </NavLink>
          <NavLink
            to="/products"
            className={({ isActive }) => `fd-nav-link ${isActive ? 'active' : ''}`}
          >
            Catalog
          </NavLink>
          {user ? (
            <NavLink
              to="/orders"
              className={({ isActive }) => `fd-nav-link ${isActive ? 'active' : ''}`}
            >
              <Package size={15} /> My Orders
            </NavLink>
          ) : null}
          {user?.role === 'admin' ? (
            <NavLink
              to="/admin"
              className={({ isActive }) => `fd-nav-link ${isActive ? 'active' : ''}`}
            >
              <ShieldCheck size={15} /> Admin Console
            </NavLink>
          ) : (
            <NavLink
              to="/admin"
              className={({ isActive }) => `fd-nav-link ${isActive ? 'active' : ''}`}
            >
              Admin
            </NavLink>
          )}
        </nav>

        <div className="fd-header-actions">
          <Link to="/cart" className="fd-cart-btn" aria-label="Shopping cart">
            <ShoppingCart size={18} />
            <span>Cart</span>
            {cartCount > 0 ? <span className="fd-cart-badge">{cartCount}</span> : null}
          </Link>

          {user ? (
            <div className="fd-user-menu">
              <span className="fd-user-pill">
                <User size={14} /> {user.name}
              </span>
              <button
                type="button"
                className="fd-btn fd-btn-ghost fd-btn-sm"
                onClick={() => {
                  logout();
                  navigate('/');
                }}
              >
                <LogOut size={14} /> Sign Out
              </button>
            </div>
          ) : (
            <Link to="/auth" className="fd-btn fd-btn-primary fd-btn-sm">
              Sign In / Register
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}
