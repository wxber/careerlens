import './helpers/env.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcryptjs';
import { startDb, stopDb, need, registerUser, loginAs, newAgent, PASSWORD, email } from './helpers/db.js';
import { User } from '../server/models/User.js';
import { UserProgress } from '../server/models/UserProgress.js';

before(() => startDb('auth'));
after(() => stopDb());

test('register: creates user, hashes password, sets httpOnly cookie, never leaks the hash, ignores client-supplied role', async (t) => {
  if (!need(t)) return;
  const { res, body, agent } = await registerUser({ role: 'ADMIN', targetRoleSlug: 'backend-nodejs-developer' });
  assert.equal(res.status, 201);
  assert.equal(res.body.data.user.role, 'USER', 'role must come from the server');
  assert.equal(JSON.stringify(res.body).includes('passwordHash'), false);
  const cookie = res.headers['set-cookie'].find((c) => c.startsWith('careerlens_token='));
  assert.match(cookie, /HttpOnly/i); assert.match(cookie, /SameSite=Lax/i);
  const db = await User.findOne({ email: body.email }).select('+passwordHash');
  assert.notEqual(db.passwordHash, PASSWORD);
  assert.ok(await bcrypt.compare(PASSWORD, db.passwordHash));
  assert.ok(await UserProgress.exists({ userId: db._id }), 'progress initialised');
  assert.equal((await agent.get('/api/auth/me')).status, 200, 'cookie authenticates');
});

test('register: duplicate email, short password, mismatch, bad role are rejected', async (t) => {
  if (!need(t)) return;
  const { body } = await registerUser();
  const dup = await newAgent().post('/api/auth/register').send({ ...body, email: body.email.toUpperCase() });
  assert.equal(dup.status, 409);
  const short = await newAgent().post('/api/auth/register').send({ ...body, email: email(), password: '123', confirmPassword: '123' });
  assert.equal(short.status, 400);
  const mismatch = await newAgent().post('/api/auth/register').send({ ...body, email: email(), confirmPassword: 'different1' });
  assert.equal(mismatch.status, 400); assert.ok(mismatch.body.errors.some((e) => e.field === 'confirmPassword'));
  const role = await newAgent().post('/api/auth/register').send({ ...body, email: email(), targetRoleSlug: 'does-not-exist' });
  assert.equal(role.status, 400);
});

test('login: success, wrong password and unknown email give the same message, NoSQL operators rejected', async (t) => {
  if (!need(t)) return;
  const { body } = await registerUser();
  const ok = await loginAs(body.email, PASSWORD);
  assert.equal(ok.res.status, 200); assert.equal(ok.res.body.data.user.email, body.email);
  const wrong = await loginAs(body.email, 'Wrong-pass-1');
  const unknown = await loginAs('nobody@test.co', PASSWORD);
  assert.equal(wrong.res.status, 401); assert.equal(unknown.res.status, 401);
  assert.equal(wrong.res.body.message, unknown.res.body.message, 'no account enumeration');
  const inj = await newAgent().post('/api/auth/login').send({ email: { $ne: null }, password: { $ne: null } });
  assert.equal(inj.status, 400);
});

test('remember me issues a persistent cookie, otherwise a session cookie', async (t) => {
  if (!need(t)) return;
  const { body } = await registerUser();
  const a = await newAgent().post('/api/auth/login').send({ email: body.email, password: PASSWORD, remember: true });
  const b = await newAgent().post('/api/auth/login').send({ email: body.email, password: PASSWORD });
  assert.match(a.headers['set-cookie'][0], /Expires=|Max-Age=/i);
  assert.doesNotMatch(b.headers['set-cookie'][0], /Expires=|Max-Age=/i);
});

test('logout clears the cookie and /me then returns 401; unauthenticated /me is 401', async (t) => {
  if (!need(t)) return;
  const { agent } = await registerUser();
  const out = await agent.post('/api/auth/logout');
  assert.equal(out.status, 200);
  assert.match(out.headers['set-cookie'][0], /careerlens_token=;/);
  assert.equal((await agent.get('/api/auth/me')).status, 401);
  assert.equal((await newAgent().get('/api/auth/me')).status, 401);
});

test('suspended account cannot log in and an existing session stops working', async (t) => {
  if (!need(t)) return;
  const { agent, body } = await registerUser();
  await User.updateOne({ email: body.email }, { isActive: false });
  assert.equal((await agent.get('/api/auth/me')).status, 403);
  const login = await loginAs(body.email, PASSWORD);
  assert.equal(login.res.status, 403);
});

test('a tampered or garbage token is rejected', async (t) => {
  if (!need(t)) return;
  const res = await newAgent().get('/api/auth/me').set('Cookie', 'careerlens_token=not.a.jwt');
  assert.equal(res.status, 401);
});

test('regular users cannot reach admin routes; demo admin can', async (t) => {
  if (!need(t)) return;
  const { agent } = await registerUser();
  assert.equal((await agent.get('/api/admin/dashboard')).status, 403);
  assert.equal((await agent.get('/api/admin/users')).status, 403);
  const admin = await loginAs('admin@careerlens.app', 'Admin1234!');
  assert.equal(admin.res.status, 200); assert.equal(admin.res.body.data.user.role, 'ADMIN');
  assert.equal((await admin.agent.get('/api/admin/dashboard')).status, 200);
});
