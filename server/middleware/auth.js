import { COOKIE_NAME, verifyToken } from '../utils/jwt.js';
import { ApiError } from '../utils/ApiError.js';
import { User } from '../models/User.js';

async function resolveUser(req) {
  const token = req.cookies?.[COOKIE_NAME];
  if (!token) return null;
  let payload;
  try { payload = verifyToken(token); } catch { return null; }
  return User.findById(payload.sub);
}

export async function requireAuth(req, _res, next) {
  try {
    const user = await resolveUser(req);
    if (!user) throw ApiError.unauthorized();
    if (!user.isActive) throw ApiError.forbidden('This account has been suspended.');
    req.user = user; // role always comes from the database, never from the client
    next();
  } catch (e) { next(e); }
}

export async function optionalAuth(req, _res, next) {
  try {
    const user = await resolveUser(req);
    if (user?.isActive) req.user = user;
    next();
  } catch (e) { next(e); }
}
