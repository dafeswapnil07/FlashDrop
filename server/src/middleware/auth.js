import { ApiError } from '../utils/errors.js';
import { verifyJwt } from '../utils/crypto.js';

export function requireAuth(req, _res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  const decoded = verifyJwt(token);

  if (!decoded || !decoded.sub) {
    return next(new ApiError(401, 'UNAUTHORIZED', 'Authentication is required.'));
  }

  req.user = {
    id: decoded.sub,
    email: decoded.email,
    name: decoded.name,
    role: decoded.role,
  };
  return next();
}

export function requireAdmin(req, _res, next) {
  if (!req.user || req.user.role !== 'admin') {
    return next(new ApiError(403, 'FORBIDDEN', 'Administrator privileges are required.'));
  }
  return next();
}
