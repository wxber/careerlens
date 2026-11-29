import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { env } from './config/env.js';
import { isDbReady } from './config/db.js';
import { sanitizeInput } from './middleware/validate.js';
import { csrfGuard } from './middleware/csrf.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import authRoutes from './routes/auth.js';
import roleRoutes from './routes/roles.js';
import skillRoutes from './routes/skills.js';
import roadmapRoutes from './routes/roadmap.js';
import courseRoutes from './routes/courses.js';
import calendarRoutes from './routes/calendar.js';
import articleRoutes from './routes/articles.js';
import adminRoutes from './routes/admin.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const publicDir = path.join(__dirname, '..', 'public');

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  // behind nginx / a PaaS load balancer: set TRUST_PROXY=1 so rate limiting sees the real client IP
  if (env.trustProxy) app.set('trust proxy', /^\d+$/.test(env.trustProxy) ? Number(env.trustProxy) : env.trustProxy);

  app.use(helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'", 'https://unpkg.com', 'https://cdn.jsdelivr.net'],
        styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
        fontSrc: ["'self'", 'https://fonts.gstatic.com'],
        imgSrc: ["'self'", 'data:'],
        connectSrc: ["'self'"],
        objectSrc: ["'none'"],
        frameAncestors: ["'none'"]
      }
    }
  }));
  app.use(cors({ origin: env.clientOrigin, credentials: true }));
  app.use(express.json({ limit: '100kb' }));
  app.use(cookieParser());
  app.use(sanitizeInput);

  app.get('/api/health', (_req, res) =>
    res.status(isDbReady() ? 200 : 503).json({ success: isDbReady(), message: isDbReady() ? 'OK' : 'Database not connected', data: {} }));

  app.use('/api', csrfGuard);
  app.use('/api/auth', authRoutes);
  app.use('/api/roles', roleRoutes);
  app.use('/api/skills', skillRoutes);
  app.use('/api/roadmap', roadmapRoutes);
  app.use('/api/courses', courseRoutes);
  app.use('/api/calendar', calendarRoutes);
  app.use('/api/articles', articleRoutes);
  app.use('/api/admin', adminRoutes);

  app.use('/api', notFoundHandler);

  app.use(express.static(publicDir, { extensions: ['html'] }));
  // SPA fallback for the user app (client-side router); admin.html is served statically
  app.get(/^\/(?!api\/|admin).*/, (_req, res) => res.sendFile(path.join(publicDir, 'index.html')));

  app.use(errorHandler);
  return app;
}
