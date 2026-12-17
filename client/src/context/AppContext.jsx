import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api } from '../services/api.js';

const AppContext = createContext(null);
const TOKEN_KEY = 'flashdrop_token';
const CART_KEY = 'flashdrop_cart';

export function AppProvider({ children }) {
  const [token, setToken] = useState(() => window.sessionStorage.getItem(TOKEN_KEY) || '');
  const [user, setUser] = useState(null);
  const [authReady, setAuthReady] = useState(false);

  const [cart, setCart] = useState(() => {
    try {
      return JSON.parse(window.sessionStorage.getItem(CART_KEY) || '[]');
    } catch {
      return [];
    }
  });

  const [toast, setToast] = useState(null);

  const notify = useCallback((title, message = '', type = 'success') => {
    setToast({ title, message, type });
  }, []);

  useEffect(() => {
    if (!toast) return undefined;
    const t = setTimeout(() => setToast(null), 4500);
    return () => clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    window.sessionStorage.setItem(CART_KEY, JSON.stringify(cart));
  }, [cart]);

  useEffect(() => {
    if (!token) {
      setUser(null);
      setAuthReady(true);
      return;
    }
    let active = true;
    api
      .me(token)
      .then((res) => {
        if (active) setUser(res.user);
      })
      .catch(() => {
        if (!active) return;
        window.sessionStorage.removeItem(TOKEN_KEY);
        setToken('');
        setUser(null);
      })
      .finally(() => {
        if (active) setAuthReady(true);
      });
    return () => {
      active = false;
    };
  }, [token]);

  const setSession = useCallback((newToken, newUser) => {
    window.sessionStorage.setItem(TOKEN_KEY, newToken);
    setToken(newToken);
    setUser(newUser);
  }, []);

  const logout = useCallback(() => {
    window.sessionStorage.removeItem(TOKEN_KEY);
    setToken('');
    setUser(null);
    notify('Signed out', 'Your session has ended.');
  }, [notify]);

  const addToCart = useCallback(
    (product, quantity = 1) => {
      const unitPrice =
        product.flashSale?.status === 'active' ? product.flashSale.salePrice : product.price;
      setCart((prev) => {
        const idx = prev.findIndex((i) => i.productId === product.id);
        if (idx >= 0) {
          const next = [...prev];
          const updatedQty = Math.min(product.stock, next[idx].quantity + quantity);
          next[idx] = { ...next[idx], quantity: updatedQty, price: unitPrice, maxStock: product.stock };
          return next;
        }
        return [
          ...prev,
          {
            productId: product.id,
            name: product.name,
            image: product.image,
            price: unitPrice,
            quantity: Math.min(product.stock, quantity),
            maxStock: product.stock,
          },
        ];
      });
      notify('Added to cart', `${product.name} (${quantity}x) added.`);
    },
    [notify]
  );

  const updateCartQty = useCallback((productId, quantity) => {
    setCart((prev) =>
      prev
        .map((i) => (i.productId === productId ? { ...i, quantity: Math.max(1, quantity) } : i))
        .filter((i) => i.quantity > 0)
    );
  }, []);

  const removeFromCart = useCallback((productId) => {
    setCart((prev) => prev.filter((i) => i.productId !== productId));
  }, []);

  const clearCart = useCallback(() => setCart([]), []);

  const cartCount = cart.reduce((sum, i) => sum + i.quantity, 0);

  return (
    <AppContext.Provider
      value={{
        token,
        user,
        authReady,
        setSession,
        logout,
        cart,
        cartCount,
        addToCart,
        updateCartQty,
        removeFromCart,
        clearCart,
        toast,
        setToast,
        notify,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  return useContext(AppContext);
}
