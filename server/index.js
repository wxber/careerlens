import { createApp } from './app.js';
import { connectDB } from './config/db.js';
import { env } from './config/env.js';

try {
  await connectDB();
} catch (err) {
  console.error('[startup] Could not connect to MongoDB:', err.message);
  console.error('[startup] Check MONGODB_URI in .env and that MongoDB is running.');
  process.exit(1);
}

const server = createApp().listen(env.port, () =>
  console.info(`[server] CareerLens running on http://localhost:${env.port}`));

const shutdown = () => server.close(() => process.exit(0));
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
