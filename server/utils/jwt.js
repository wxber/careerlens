import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';

export const COOKIE_NAME = 'careerlens_token';

export const signToken = (user, expiresIn = env.jwtExpiresIn) =>
  jwt.sign({ sub: String(user._id) }, env.jwtSecret, { expiresIn });

export const verifyToken = (token) => jwt.verify(token, env.jwtSecret);

// remember=true -> persistent 30-day cookie, otherwise session cookie
export function setAuthCookie(res, user, remember = false) {
  const token = signToken(user, remember ? '30d' : env.jwtExpiresIn);
  res.cookie(COOKIE_NAME, token, {
    httpOnly: true,
    secure: env.cookieSecure,
    sameSite: 'lax',
    path: '/',
    ...(remember ? { maxAge: 30 * 24 * 60 * 60 * 1000 } : {})
  });
}

export const clearAuthCookie = (res) =>
  res.clearCookie(COOKIE_NAME, { httpOnly: true, secure: env.cookieSecure, sameSite: 'lax', path: '/' });
