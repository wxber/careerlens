// Strip MongoDB operator keys ($where, $ne, a.b) from user input -> NoSQL injection guard
function clean(obj) {
  if (Array.isArray(obj)) return obj.map(clean);
  if (obj && typeof obj === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(obj)) {
      if (k.startsWith('$') || k.includes('.')) continue;
      out[k] = clean(v);
    }
    return out;
  }
  return obj;
}

export function sanitizeInput(req, _res, next) {
  if (req.body) req.body = clean(req.body);
  if (req.query) {
    const q = clean({ ...req.query });
    Object.defineProperty(req, 'query', { value: q, writable: true, configurable: true });
  }
  next();
}

// validate(fn): fn(body) -> { errors, value }
export const validate = (fn) => (req, res, next) => {
  const { errors, value } = fn(req.body);
  if (errors.length) {
    return res.status(400).json({ success: false, message: errors[0].message, errors });
  }
  req.valid = value;
  next();
};
