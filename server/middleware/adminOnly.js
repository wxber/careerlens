import { ApiError } from '../utils/ApiError.js';

export function adminOnly(req, _res, next) {
  if (!req.user) return next(ApiError.unauthorized());
  if (req.user.role !== 'ADMIN') return next(ApiError.forbidden('Administrator access required.'));
  next();
}
