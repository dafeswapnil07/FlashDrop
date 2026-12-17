const API_BASE = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '');

export class ApiError extends Error {
  constructor(status, code, message, details = null) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

async function request(path, { token, headers = {}, ...options } = {}) {
  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = data?.error || {};
    throw new ApiError(
      res.status,
      err.code || 'REQUEST_FAILED',
      err.message || `Request failed (${res.status})`,
      err.details || null
    );
  }
  return data;
}

export const api = {
  // Auth
  register: (body) => request('/api/auth/register', { method: 'POST', body: JSON.stringify(body) }),
  login: (body) => request('/api/auth/login', { method: 'POST', body: JSON.stringify(body) }),
  me: (token) => request('/api/auth/me', { token }),

  // Storefront
  getProducts: ({ category, search, includeInactive } = {}) => {
    const params = new URLSearchParams();
    if (category && category !== 'all') params.set('category', category);
    if (search) params.set('search', search);
    if (includeInactive) params.set('includeInactive', 'true');
    const qs = params.toString();
    return request(`/api/products${qs ? `?${qs}` : ''}`);
  },
  getProduct: (id) => request(`/api/products/${id}`),
  getFlashSales: () => request('/api/flash-sales'),

  // Reservations & Orders
  createReservation: (token, body) =>
    request('/api/reservations', { method: 'POST', token, body: JSON.stringify(body) }),
  getReservation: (token, id) => request(`/api/reservations/${id}`, { token }),
  cancelReservation: (token, id) =>
    request(`/api/reservations/${id}/cancel`, { method: 'POST', token }),
  placeOrder: (token, idempotencyKey, body) =>
    request('/api/orders', {
      method: 'POST',
      token,
      headers: { 'Idempotency-Key': idempotencyKey },
      body: JSON.stringify(body),
    }),
  getMyOrders: (token) => request('/api/orders/my-orders', { token }),

  // Admin
  getAdminDashboard: (token) => request('/api/admin/dashboard', { token }),
  createProduct: (token, body) =>
    request('/api/products', { method: 'POST', token, body: JSON.stringify(body) }),
  updateProduct: (token, id, body) =>
    request(`/api/products/${id}`, { method: 'PUT', token, body: JSON.stringify(body) }),
  deleteProduct: (token, id) => request(`/api/products/${id}`, { method: 'DELETE', token }),
  createFlashSale: (token, body) =>
    request('/api/flash-sales', { method: 'POST', token, body: JSON.stringify(body) }),
  updateFlashSale: (token, id, body) =>
    request(`/api/flash-sales/${id}`, { method: 'PUT', token, body: JSON.stringify(body) }),
  getAdminOrders: (token, status = 'all') =>
    request(`/api/admin/orders${status !== 'all' ? `?status=${status}` : ''}`, { token }),
  cancelOrder: (token, id) => request(`/api/orders/${id}/cancel`, { method: 'POST', token }),
  getInventoryLogs: (token) => request('/api/admin/inventory-logs', { token }),
};
