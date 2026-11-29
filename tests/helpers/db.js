import mongoose from 'mongoose';
import request from 'supertest';
import { createApp } from '../../server/app.js';
import { runSeed } from '../../server/seed.js';

// Integration tests use their OWN throw-away database per test file (names always end in "_test").
// Set TEST_MONGODB_HOST to point at another server (default: local mongod).
const HOST = process.env.TEST_MONGODB_HOST || 'mongodb://127.0.0.1:27017';
export const app = createApp();
export const PASSWORD = 'Passw0rd!x';
let ready = false;

export async function startDb(suffix, { seed = true } = {}) {
  const uri = `${HOST}/careerlens_${suffix}_test`;
  try { await mongoose.connect(uri, { serverSelectionTimeoutMS: 2500 }); } catch { return (ready = false); }
  if (!mongoose.connection.name.endsWith('_test')) throw new Error('Refusing to drop a database that is not a *_test database.');
  await mongoose.connection.dropDatabase();
  await Promise.all(Object.values(mongoose.models).map((m) => m.syncIndexes())); // unique indexes exist again after the drop
  if (seed) await runSeed({ log: () => {} });
  return (ready = true);
}
export const stopDb = () => mongoose.disconnect();
// Use at the top of each test: returns false (and marks the test skipped) when MongoDB is not reachable.
export function need(t) { if (!ready) { t.skip('MongoDB not reachable - set TEST_MONGODB_HOST or start mongod'); return false; } return true; }

let n = 0;
export const email = () => `user${Date.now()}_${++n}@test.co`;
export function newAgent() { return request.agent(app); }

export async function registerUser(overrides = {}) {
  const agent = newAgent();
  const body = { fullName: 'Test User', email: email(), password: PASSWORD, confirmPassword: PASSWORD, region: 'Global', weeklyStudyHours: 10, timezone: 'UTC', ...overrides };
  const res = await agent.post('/api/auth/register').send(body);
  return { agent, res, body, user: res.body?.data?.user };
}
export async function loginAs(emailAddr, password) {
  const agent = newAgent();
  const res = await agent.post('/api/auth/login').send({ email: emailAddr, password });
  return { agent, res };
}
export const adminAgent = async () => (await loginAs('admin@careerlens.app', 'Admin1234!')).agent;
export const demoAgent = async () => (await loginAs('demo@careerlens.app', 'Demo1234!')).agent;
