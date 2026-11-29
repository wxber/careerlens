import { env } from '../config/env.js';

export const notFoundHandler = (req, res) =>
  res.status(404).json({ success: false, message: `Route not found: ${req.method} ${req.originalUrl}`, errors: [] });

export function errorHandler(err, _req, res, _next) {
  let status = err.status || 500;
  let message = err.message || 'Internal server error';
  let errors = err.errors || [];

  if (err.name === 'ValidationError' && err.errors) {
    status = 400;
    errors = Object.values(err.errors).map((e) => ({ field: e.path, message: e.message }));
    message = errors[0]?.message || 'Validation failed';
  } else if (err.code === 11000) {
    status = 409;
    const field = Object.keys(err.keyPattern || {})[0] || 'field';
    message = `A record with this ${field} already exists.`;
    errors = [{ field, message }];
  } else if (err.name === 'CastError') {
    status = 400;
    message = `Invalid ${err.path}.`;
  } else if (err.type === 'entity.parse.failed') {
    status = 400;
    message = 'Malformed JSON body.';
  } else if (/buffering timed out|ECONNREFUSED|MongoNetworkError|MongoServerSelectionError/i.test(err.message || '')) {
    status = 503;
    message = 'Database temporarily unavailable. Please try again shortly.';
  }

  if (status >= 500) console.error('[error]', err);
  if (status >= 500 && env.isProd) message = 'Internal server error';

  res.status(status).json({
    success: false,
    message,
    errors,
    ...(env.isProd || status < 500 ? {} : { stack: err.stack })
  });
}
