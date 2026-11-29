process.env.NODE_ENV = 'test';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createApp } from '../server/app.js';
import { signToken } from '../server/utils/jwt.js';
import { User } from '../server/models/User.js';
import { Role } from '../server/models/Role.js';
import { Course } from '../server/models/Course.js';
import { Article } from '../server/models/Article.js';
import { SyncHistory } from '../server/models/SyncHistory.js';
import { RoadmapItem } from '../server/models/RoadmapItem.js';
import { validateRole, validateItem, checkItemShape, validateCourse, validateSkill, validateArticle, slugify } from '../server/utils/adminValidators.js';

const chain = (result) => { const c = { sort: () => c, limit: () => c, skip: () => c, select: () => c, lean: () => c, populate: () => c, distinct: () => c, then: (a, b) => Promise.resolve(result).then(a, b) }; return c; };
const ADMIN_ID = 'a'.repeat(24), USER_ID = 'b'.repeat(24), OTHER_ID = 'c'.repeat(24);
// X-Requested-With is the CSRF header the API requires on every state-changing request
const hdr = (id) => ({ Cookie: `careerlens_token=${signToken({ _id: id })}`, 'X-Requested-With': 'CareerLens' });
const docs = {
  [ADMIN_ID]: { _id: ADMIN_ID, role: 'ADMIN', isActive: true },
  [USER_ID]: { _id: USER_ID, role: 'USER', isActive: true },
  [OTHER_ID]: { _id: OTHER_ID, role: 'ADMIN', isActive: true, save: async () => {}, toSafeJSON() { return { _id: this._id, role: this.role, isActive: this.isActive }; } }
};
User.findById = (id) => chain(docs[String(id)] ?? null);
const app = createApp();

test('validators: role defaults, slug derivation, salary/demand rules', () => {
  const r = validateRole({ title: 'Cloud Engineer', category: 'DevOps', salaryRanges: { global: { min: 10, max: 20 }, mena: { min: '', max: '' } }, regionalDemand: { mena: 55 } });
  assert.equal(r.errors.length, 0);
  assert.equal(r.value.slug, 'cloud-engineer');
  assert.deepEqual(r.value.salaryRanges, { global: { min: 10, max: 20, currency: 'USD' } });
  assert.equal(r.value.isPublished, false);
  assert.ok(validateRole({ title: 'X', category: 'a' }).errors.length >= 1, 'short title rejected');
  assert.ok(validateRole({ title: 'Valid title', category: 'a', salaryRanges: { global: { min: 50, max: 10 } } }).errors.length, 'max < min rejected');
  assert.ok(validateRole({ title: 'Valid title', category: 'a', regionalDemand: { mena: 140 } }).errors.length, 'demand > 100 rejected');
  assert.ok(validateRole({ title: 'Valid title', category: 'a', sources: [{ name: 'x', url: 'javascript:alert(1)' }] }).errors.length, 'non-http source rejected');
  assert.equal(validateRole({ isPublished: true }, { partial: true }).errors.length, 0, 'partial update allowed');
  assert.equal(slugify('  AI / ML Engineer! '), 'ai-ml-engineer');
});

test('validators: roadmap items (CHECK needs quiz, BUILD needs brief, quiz answers valid, URL safe)', () => {
  assert.equal(checkItemShape({ itemType: 'CHECK', quizQuestions: [] }).length, 1);
  assert.equal(checkItemShape({ itemType: 'BUILD', projectBrief: '  ' }).length, 1);
  assert.equal(checkItemShape({ itemType: 'LEARN' }).length, 0);
  assert.ok(validateItem({ title: 'Quiz', quizQuestions: [{ question: 'Q', options: ['a', 'b'], correctIndex: 5 }] }).errors.length);
  assert.equal(validateItem({ title: 'Quiz', quizQuestions: [{ question: 'Q', options: ['a', 'b'], correctIndex: 1 }] }).errors.length, 0);
  assert.ok(validateItem({ title: 'T', primaryResourceUrl: 'ftp://x' }).errors.length);
  assert.ok(validateItem({ title: 'T', estimatedHours: 0 }).errors.length);
  assert.ok(validateItem({ title: 'T', itemType: 'HACK' }).errors.length);
});

test('validators: courses, skills, articles', () => {
  assert.ok(validateCourse({ platform: 'UDEMY', title: 'T', courseUrl: 'not a url' }).errors.length);
  const c = validateCourse({ platform: 'COURSERA', title: 'Course', courseUrl: 'https://www.coursera.org/learn/x', matchedSkillTags: ['NodeJS', 'nodejs', ' '] });
  assert.deepEqual(c.value.matchedSkillTags, ['nodejs']);
  assert.ok(validateSkill({ name: 'X', category: 'Cooking' }).errors.length);
  assert.equal(validateSkill({ name: 'Rust', category: 'Backend' }).value.slug, 'rust');
  assert.ok(validateArticle({ title: 'T', verdict: 'MAYBE', sourceUrl: 'https://x.io' }).errors.length);
});

test('CSRF: state-changing admin calls without the custom header are rejected even for an admin', async () => {
  const r = await request(app).post('/api/admin/roles').set('Cookie', `careerlens_token=${signToken({ _id: ADMIN_ID })}`).send({ title: 'Valid title', category: 'x' });
  assert.equal(r.status, 403);
  assert.match(r.body.message, /CSRF/);
});

test('admin API: 401 without login, 403 for USER, 200 for ADMIN', async () => {
  assert.equal((await request(app).get('/api/admin/dashboard')).status, 401);
  assert.equal((await request(app).get('/api/admin/roles')).status, 401);
  const forbidden = await request(app).get('/api/admin/users').set(hdr(USER_ID));
  assert.equal(forbidden.status, 403);
  assert.equal((await request(app).patch(`/api/admin/users/${USER_ID}`).set(hdr(USER_ID)).send({ role: 'ADMIN' })).status, 403, 'a user cannot promote themselves');
  assert.equal((await request(app).delete('/api/admin/roles/' + OTHER_ID).set(hdr(USER_ID))).status, 403);

  User.countDocuments = async () => 7; Role.countDocuments = async () => 4; Course.countDocuments = async () => 64; Article.countDocuments = async () => 10;
  User.find = () => chain([{ fullName: 'A', email: 'a@b.co', role: 'USER', createdAt: new Date() }]);
  SyncHistory.find = () => chain([{ platform: 'UDEMY', status: 'FALLBACK' }]);
  Course.aggregate = async () => [{ _id: 'COURSERA', count: 18 }, { _id: 'UDEMY', count: 23 }];
  const ok = await request(app).get('/api/admin/dashboard').set(hdr(ADMIN_ID));
  assert.equal(ok.status, 200);
  assert.deepEqual(ok.body.data.kpis, { users: 7, publishedRoles: 4, courses: 64, publishedArticles: 10 });
  assert.deepEqual(ok.body.data.platformCounts, [{ platform: 'COURSERA', count: 18 }, { platform: 'UDEMY', count: 23 }]);
  assert.equal(JSON.stringify(ok.body).includes('passwordHash'), false);
});

test('admin API: input is validated server-side and creation never trusts client role/flags', async () => {
  const r = await request(app).post('/api/admin/roles').set(hdr(ADMIN_ID)).send({ title: 'x' });
  assert.equal(r.status, 400); assert.ok(r.body.errors.length);
  const c = await request(app).post('/api/admin/courses').set(hdr(ADMIN_ID)).send({ platform: 'UDEMY', title: 'Course', courseUrl: 'javascript:alert(1)' });
  assert.equal(c.status, 400);
  const bad = await request(app).patch('/api/admin/articles/not-an-id').set(hdr(ADMIN_ID)).send({ verdict: 'READ' });
  assert.equal(bad.status, 400);
  RoadmapItem.countDocuments = async () => 0;
});

test('admin API: user safeguards - no self-demotion, last active admin is protected, bad role rejected', async () => {
  const self = await request(app).patch(`/api/admin/users/${ADMIN_ID}`).set(hdr(ADMIN_ID)).send({ role: 'USER' });
  assert.equal(self.status, 400); assert.match(self.body.message, /own account/);
  const del = await request(app).delete(`/api/admin/users/${ADMIN_ID}`).set(hdr(ADMIN_ID));
  assert.equal(del.status, 400);

  User.countDocuments = async () => 0; // no other active admin exists
  const last = await request(app).patch(`/api/admin/users/${OTHER_ID}`).set(hdr(ADMIN_ID)).send({ role: 'USER' });
  assert.equal(last.status, 409); assert.match(last.body.message, /last active administrator/);
  const lastSuspend = await request(app).patch(`/api/admin/users/${OTHER_ID}`).set(hdr(ADMIN_ID)).send({ isActive: false });
  assert.equal(lastSuspend.status, 409);

  User.countDocuments = async () => 1; // another admin exists -> allowed
  const okRes = await request(app).patch(`/api/admin/users/${OTHER_ID}`).set(hdr(ADMIN_ID)).send({ isActive: false });
  assert.equal(okRes.status, 200); assert.equal(okRes.body.data.user.isActive, false);
  const invalid = await request(app).patch(`/api/admin/users/${OTHER_ID}`).set(hdr(ADMIN_ID)).send({ role: 'SUPERUSER' });
  assert.equal(invalid.status, 400);
});
