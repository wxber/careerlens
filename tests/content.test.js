import './helpers/env.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startDb, stopDb, need, registerUser, demoAgent, newAgent } from './helpers/db.js';
import { runSeed } from '../server/seed.js';
import { Role } from '../server/models/Role.js';
import { Course } from '../server/models/Course.js';
import { RoadmapItem } from '../server/models/RoadmapItem.js';
import { User } from '../server/models/User.js';

before(() => startDb('content'));
after(() => stopDb());

test('seed is idempotent: running it again creates no duplicates and keeps changed passwords', async (t) => {
  if (!need(t)) return;
  const snap = async () => ({ roles: await Role.countDocuments(), items: await RoadmapItem.countDocuments(), courses: await Course.countDocuments(), users: await User.countDocuments({ email: /careerlens\.app$/ }) });
  const first = await snap();
  await User.updateOne({ email: 'admin@careerlens.app' }, { $set: { fullName: 'Renamed Admin' } });
  await runSeed({ log: () => {} });
  assert.deepEqual(await snap(), first);
  assert.equal(first.roles, 4); assert.ok(first.courses >= 45); assert.equal(first.users, 2);
  assert.ok(first.items >= 4 * 12);
});

test('roles API: only published roles, analytics never invents salary data', async (t) => {
  if (!need(t)) return;
  const api = newAgent();
  const list = (await api.get('/api/roles')).body.data.roles;
  assert.equal(list.length, 4);
  const a = (await api.get('/api/roles/backend-nodejs-developer/analytics').query({ region: 'MENA' })).body.data;
  assert.equal(a.kpis.salary, null, 'seeded roles carry no salary figures');
  assert.ok(a.kpis.regionDemandIndex > 0); assert.match(a.dataDisclosure, /editorial/i);
  assert.equal(a.roadmap.phases, 4); assert.ok(a.roadmap.totalHours > 50); assert.ok(a.sources.length >= 1);
  assert.ok(a.regionalDemand[0].value >= a.regionalDemand.at(-1).value, 'sorted by demand');
  const pv = (await api.get('/api/roles/backend-nodejs-developer/preview')).body.data;
  assert.equal(pv.phase.phaseNumber, 2); assert.ok(pv.items.length >= 3);
  assert.equal((await api.get('/api/roles/nope')).status, 404);
  // a salary entered by an admin shows up
  await Role.updateOne({ slug: 'data-analyst' }, { 'salaryRanges.global': { min: 10, max: 20, currency: 'EUR' } });
  assert.deepEqual((await api.get('/api/roles/data-analyst/analytics')).body.data.kpis.salary, { min: 10, max: 20, currency: 'EUR' });
});

test('courses API: filters, pagination, recommended-by-gap, injection-safe search', async (t) => {
  if (!need(t)) return;
  const api = newAgent();
  const all = (await api.get('/api/courses').query({ limit: 100 })).body.data;
  assert.ok(all.pagination.total >= 45);
  const free = (await api.get('/api/courses').query({ free: 'true', limit: 100 })).body.data.courses;
  assert.ok(free.length > 0 && free.every((c) => c.isFree));
  const udemy = (await api.get('/api/courses').query({ platform: 'udemy', limit: 100 })).body.data.courses;
  assert.ok(udemy.length >= 15 && udemy.every((c) => c.platform === 'UDEMY'));
  const bySkill = (await api.get('/api/courses').query({ skill: 'mongodb', limit: 100 })).body.data.courses;
  assert.ok(bySkill.length > 0 && bySkill.every((c) => c.matchedSkillTags.includes('mongodb')));
  const q = (await api.get('/api/courses').query({ q: 'bootcamp' })).body.data.courses;
  assert.ok(q.every((c) => /bootcamp/i.test(c.title + c.instructorOrPartner)));
  assert.equal((await api.get('/api/courses').query({ q: '(.*)+$' })).status, 200, 'regex metacharacters are escaped');
  assert.equal((await api.get('/api/courses').query({ 'platform[$ne]': 'x' })).status, 200);
  const p2 = (await api.get('/api/courses').query({ limit: 12, page: 2 })).body.data;
  assert.equal(p2.pagination.page, 2); assert.equal(p2.courses.length, 12);
  const first = all.courses[0];
  assert.equal((await api.get(`/api/courses/${first._id}`)).body.data.course.title, first.title);
  assert.equal((await api.get('/api/courses/not-an-id')).status, 404);
  assert.ok(all.courses.every((c) => c.dataSource === 'FALLBACK' && c.rating == null), 'fallback entries carry no invented ratings');
  const demo = await demoAgent();
  const rec = (await demo.get('/api/courses').query({ recommended: 'true', limit: 100 })).body.data;
  assert.ok(rec.recommendedFor.length > 0);
  assert.ok(rec.courses.every((c) => c.matchedSkillTags.some((tag) => rec.recommendedFor.includes(tag))));
});

test('articles API: verdict filter, pagination, bookmarks per user', async (t) => {
  if (!need(t)) return;
  const api = newAgent();
  const all = (await api.get('/api/articles').query({ limit: 50 })).body.data;
  assert.ok(all.pagination.total >= 9);
  assert.ok(all.articles.every((a) => a.isBookmarked === false), 'anonymous has no bookmarks');
  const read = (await api.get('/api/articles').query({ verdict: 'read', limit: 50 })).body.data.articles;
  assert.ok(read.length > 0 && read.every((a) => a.verdict === 'READ'));
  assert.equal((await api.get('/api/articles').query({ bookmarked: 'true' })).status, 401);
  assert.equal((await api.post(`/api/articles/${all.articles[0]._id}/bookmark`)).status, 401);
  const demo = await demoAgent();
  const mine = (await demo.get('/api/articles').query({ bookmarked: 'true' })).body.data.articles;
  assert.equal(mine.length, 2);
  const other = await registerUser();
  assert.equal((await other.agent.get('/api/articles').query({ bookmarked: 'true' })).body.data.articles.length, 0, 'bookmarks are per user');
});

test('skills and health endpoints', async (t) => {
  if (!need(t)) return;
  const api = newAgent();
  const skills = (await api.get('/api/skills')).body.data.skills;
  assert.ok(skills.length >= 19 && skills.every((s) => s.slug && s.category));
  const h = await api.get('/api/health');
  assert.equal(h.status, 200); assert.equal(h.body.success, true);
});
