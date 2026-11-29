import { env } from '../config/env.js';

// CSRF defence for cookie auth: SameSite=Lax cookie + required custom header + Origin check.
// A cross-site page cannot set X-Requested-With without a CORS preflight, which is not allowed.
const SAFE = new Set(['GET', 'HEAD', 'OPTIONS']);

export function csrfGuard(req, res, next) {
  if (SAFE.has(req.method) || env.isTest) return next();
  const origin = req.get('origin');
  if (origin && origin !== env.clientOrigin) {
    return res.status(403).json({ success: false, message: 'Cross-origin request blocked.' });
  }
  if (req.get('x-requested-with') !== 'CareerLens') {
    return res.status(403).json({ success: false, message: 'Missing CSRF header.' });
  }
  next();
}
