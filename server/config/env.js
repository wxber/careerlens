import 'dotenv/config';

const isProd = process.env.NODE_ENV === 'production';

if (isProd && (!process.env.JWT_SECRET || process.env.JWT_SECRET.startsWith('replace_with'))) {
  throw new Error('JWT_SECRET must be set to a strong random value in production.');
}

export const env = {
  isProd,
  isTest: process.env.NODE_ENV === 'test',
  port: Number(process.env.PORT) || 5000,
  mongoUri: process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/careerlens',
  jwtSecret: process.env.JWT_SECRET || 'dev_only_insecure_secret_change_me',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  cookieSecure: process.env.COOKIE_SECURE === 'true' || isProd,
  clientOrigin: process.env.CLIENT_ORIGIN || `http://localhost:${process.env.PORT || 5000}`,
  trustProxy: process.env.TRUST_PROXY || '',
  demoLoginEnabled: !isProd && process.env.DEMO_LOGIN_ENABLED !== 'false'
};
