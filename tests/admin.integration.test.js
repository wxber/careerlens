import './helpers/env.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startDb, stopDb, need, registerUser, adminAgent, newAgent } from './helpers/db.js';
import { Role } from '../server/models/Role.js';
import { Skill } from '../server/models/Skill.js';
import { RoadmapItem } from '../server/models/RoadmapItem.js';
import { RoadmapPhase } from '../server/models/RoadmapPhase.js';
import { UserProgress } from '../server/models/UserProgress.js';
import { CalendarEvent } from '../server/models/CalendarEvent.js';
import { Course } from '../server/models/Course.js';
import { Article } from '../server/models/Article.js';
import { User } from '../server/models/User.js';
import { SyncHistory } from '../server/models/SyncHistory.js';

before(() => startDb('admin'));
after(() => stopDb());

test('dashboard KPIs equal the real database counts', async (t) => {
  if (!need(t)) return;
  const admin = await adminAgent();
  await registerUser();
  const d = (await admin.get('/api/admin/dashboard')).body.data;
  assert.equal(d.kpis.users, await User.countDocuments());
  assert.equal(d.kpis.publishedRoles, await Role.countDocuments({ isPublished: true }));
  assert.equal(d.kpis.courses, await Course.countDocuments());
  assert.equal(d.kpis.publishedArticles, await Article.countDocuments({ isPublished: true }));
  assert.ok(d.kpis.courses >= 45);
  assert.equal(d.platformCounts.reduce((s, p) => s + p.count, 0), d.kpis.courses);
  assert.ok(d.recentUsers.length > 0);
});

test('roles: create, edit, publish/unpublish, search, duplicate slug, delete cascades', async (t) => {
  if (!need(t)) return;
  const admin = await adminAgent();
  const c = await admin.post('/api/admin/roles').send({ title: 'Cloud Engineer', category: 'DevOps', salaryRanges: { global: { min: 1, max: 2 } }, sources: [{ name: 'Src', url: 'https://example.org' }] });
  assert.equal(c.status, 201, JSON.stringify(c.body));
  const role = c.body.data.role;
  assert.equal(role.slug, 'cloud-engineer'); assert.equal(role.isPublished, false);
  assert.equal((await admin.post('/api/admin/roles').send({ title: 'Cloud Engineer', category: 'DevOps' })).status, 409, 'duplicate slug');
  assert.equal((await admin.post('/api/admin/roles').send({ title: 'x' })).status, 400);
  const pub = await admin.patch(`/api/admin/roles/${role._id}`).send({ isPublished: true, summary: 'Runs clouds' });
  assert.equal(pub.body.data.role.isPublished, true);
  assert.equal((await newAgent().get('/api/roles/cloud-engineer')).status, 200, 'published role is public');
  await admin.patch(`/api/admin/roles/${role._id}`).send({ isPublished: false });
  assert.equal((await newAgent().get('/api/roles/cloud-engineer')).status, 404, 'unpublished role is hidden');
  assert.ok((await admin.get('/api/admin/roles').query({ q: 'cloud' })).body.data.roles.some((r) => r._id === role._id));

  // roadmap content, then delete the role -> everything cascades
  const ph = (await admin.post('/api/admin/roadmaps/phases').send({ roleId: role._id, phaseNumber: 1, title: 'Foundations' })).body.data.phase;
  const it = (await admin.post('/api/admin/roadmaps/items').send({ phaseId: ph._id, title: 'Learn clouds', itemType: 'LEARN' })).body.data.item;
  assert.equal(await RoadmapItem.countDocuments({ roleId: role._id }), 1);
  const del = await admin.delete(`/api/admin/roles/${role._id}`);
  assert.equal(del.status, 200);
  assert.equal(await RoadmapItem.countDocuments({ roleId: role._id }), 0);
  assert.equal(await RoadmapPhase.countDocuments({ roleId: role._id }), 0);
  assert.equal(await Role.countDocuments({ _id: role._id }), 0);
  assert.ok(it);
});

test('a role chosen by users cannot be deleted', async (t) => {
  if (!need(t)) return;
  const admin = await adminAgent();
  const backend = await Role.findOne({ slug: 'backend-nodejs-developer' });
  const r = await admin.delete(`/api/admin/roles/${backend._id}`);
  assert.equal(r.status, 409); assert.match(r.body.message, /user\(s\)/);
  assert.ok(await Role.exists({ _id: backend._id }));
});

test('roadmap builder: validation, reorder, edit, delete task protects user progress and calendar', async (t) => {
  if (!need(t)) return;
  const admin = await adminAgent();
  const role = (await admin.post('/api/admin/roles').send({ title: 'QA Engineer', category: 'Quality', isPublished: true })).body.data.role;
  const ph = (await admin.post('/api/admin/roadmaps/phases').send({ roleId: role._id, phaseNumber: 1, title: 'Foundations', unlockThresholdPct: 50 })).body.data.phase;
  assert.equal((await admin.post('/api/admin/roadmaps/phases').send({ roleId: role._id, phaseNumber: 1, title: 'Dup' })).status, 409, 'phase number unique per role');
  assert.equal((await admin.post('/api/admin/roadmaps/phases').send({ roleId: role._id, phaseNumber: 9, title: 'Bad' })).status, 400);
  const js = await Skill.findOne({ slug: 'javascript' });
  const mk = (b) => admin.post('/api/admin/roadmaps/items').send({ phaseId: ph._id, ...b });
  const a = (await mk({ title: 'Task A', itemType: 'LEARN', skillId: String(js._id), estimatedHours: 3 })).body.data.item;
  const b = (await mk({ title: 'Task B', itemType: 'PRACTICE' })).body.data.item;
  assert.equal((await mk({ title: 'Quiz without questions', itemType: 'CHECK' })).status, 400);
  assert.equal((await mk({ title: 'Build without brief', itemType: 'BUILD' })).status, 400);
  assert.equal((await mk({ title: 'Bad skill', skillId: 'f'.repeat(24) })).status, 400);
  const q = (await mk({ title: 'Quiz', itemType: 'CHECK', quizQuestions: [{ question: 'Q?', options: ['a', 'b'], correctIndex: 1 }] }));
  assert.equal(q.status, 201);
  assert.equal(String(q.body.data.item.roleId), String(role._id), 'roleId derived from the phase');
  const ro = await admin.post(`/api/admin/roadmaps/phases/${ph._id}/reorder`).send({ orderedIds: [b._id, q.body.data.item._id, a._id] });
  assert.equal(ro.status, 200);
  const got = (await admin.get(`/api/admin/roadmaps/${role._id}`)).body.data.phases[0].items.map((i) => i.title);
  assert.deepEqual(got, ['Task B', 'Quiz', 'Task A']);
  assert.equal((await admin.post(`/api/admin/roadmaps/phases/${ph._id}/reorder`).send({ orderedIds: [a._id] })).status, 400);
  assert.equal((await admin.patch(`/api/admin/roadmaps/items/${a._id}`).send({ estimatedHours: 5, title: 'Task A2' })).body.data.item.estimatedHours, 5);
  assert.equal((await admin.patch(`/api/admin/roadmaps/items/${a._id}`).send({ itemType: 'CHECK' })).status, 400, 'cannot turn into CHECK without questions');

  // a learner completes Task A and has a calendar block for it
  const u = await registerUser();
  await u.agent.post('/api/roadmap/generate').send({ roleSlug: 'qa-engineer', region: 'Global', weeklyStudyHours: 10, timezone: 'UTC', skills: [] });
  await u.agent.patch(`/api/roadmap/items/${a._id}/toggle`);
  const uid = u.user._id;
  assert.equal((await UserProgress.findOne({ userId: uid })).completedItemIds.map(String).includes(String(a._id)), true);
  assert.ok(await CalendarEvent.exists({ userId: uid, roadmapItemId: a._id }));
  assert.equal((await admin.delete(`/api/admin/roadmaps/items/${a._id}`)).status, 200);
  assert.equal((await UserProgress.findOne({ userId: uid })).completedItemIds.map(String).includes(String(a._id)), false, 'removed from progress');
  assert.equal(await CalendarEvent.countDocuments({ roadmapItemId: a._id }), 0, 'calendar blocks removed');
  assert.equal((await u.agent.get('/api/roadmap')).status, 200, 'the learner roadmap still loads');
});

test('skills: CRUD, canonical slug rename updates course tags, in-use deletion needs ?force=true', async (t) => {
  if (!need(t)) return;
  const admin = await adminAgent();
  const c = await admin.post('/api/admin/skills').send({ name: 'Rust', category: 'Backend' });
  assert.equal(c.status, 201); assert.equal(c.body.data.skill.slug, 'rust');
  assert.equal((await admin.post('/api/admin/skills').send({ name: 'Rust 2', slug: 'rust', category: 'Backend' })).status, 409);
  assert.equal((await admin.post('/api/admin/skills').send({ name: 'X', category: 'Cooking' })).status, 400);
  const id = c.body.data.skill._id;
  await admin.post('/api/admin/courses').send({ platform: 'UDEMY', title: 'Rust course', courseUrl: 'https://www.udemy.com/course/rust-x/', matchedSkillTags: ['rust'] });
  await admin.patch(`/api/admin/skills/${id}`).send({ slug: 'rustlang' });
  assert.deepEqual((await Course.findOne({ courseUrl: 'https://www.udemy.com/course/rust-x/' })).matchedSkillTags, ['rustlang']);

  const node = await Skill.findOne({ slug: 'testing' }); // in use by roadmap tasks (nodejs is used by later tests)
  const blocked = await admin.delete(`/api/admin/skills/${node._id}`);
  assert.equal(blocked.status, 409); assert.equal(blocked.body.errors[0].code, 'IN_USE');
  assert.ok(await Skill.exists({ _id: node._id }), 'nothing deleted without confirmation');
  const forced = await admin.delete(`/api/admin/skills/${node._id}`).query({ force: 'true' });
  assert.equal(forced.status, 200); assert.ok(forced.body.data.detachedItems > 0);
  assert.equal(await RoadmapItem.countDocuments({ skillId: node._id }), 0);
  assert.equal((await admin.delete(`/api/admin/skills/${id}`)).status, 200, 'unused skill deletes without confirmation');
  assert.equal(await Skill.countDocuments({ _id: id }), 0);
});

test('courses: manual CRUD, URL uniqueness, featured toggle, filters', async (t) => {
  if (!need(t)) return;
  const admin = await adminAgent();
  const body = { platform: 'COURSERA', title: 'Manual course', courseUrl: 'https://www.coursera.org/learn/manual-x', difficulty: 'BEGINNER', isFree: true, matchedSkillTags: ['git'] };
  const c = await admin.post('/api/admin/courses').send(body);
  assert.equal(c.status, 201); assert.equal(c.body.data.course.dataSource, 'MANUAL');
  assert.equal((await admin.post('/api/admin/courses').send(body)).status, 409, 'duplicate URL');
  assert.equal((await admin.post('/api/admin/courses').send({ ...body, courseUrl: 'javascript:alert(1)' })).status, 400);
  const id = c.body.data.course._id;
  assert.equal((await admin.patch(`/api/admin/courses/${id}`).send({ isFeatured: true })).body.data.course.isFeatured, true);
  assert.equal((await admin.patch(`/api/admin/courses/${id}`).send({ rating: 9 })).status, 400);
  assert.equal((await admin.patch(`/api/admin/courses/${id}`).send({ title: 'Renamed' })).body.data.course.title, 'Renamed');
  const f = (await admin.get('/api/admin/courses').query({ platform: 'COURSERA', free: 'true', featured: 'true', q: 'renamed' })).body.data;
  assert.equal(f.courses.length, 1);
  assert.equal((await admin.delete(`/api/admin/courses/${id}`)).status, 200);
  assert.equal((await admin.delete(`/api/admin/courses/${id}`)).status, 404);
});

test('course sync without credentials degrades honestly to the cached catalog and records history', async (t) => {
  if (!need(t)) return;
  const admin = await adminAgent();
  const before = await Course.countDocuments();
  const r = await admin.post('/api/admin/courses/sync').send({ platform: 'UDEMY', skills: ['nodejs'] });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const res = r.body.data.results[0];
  assert.equal(res.status, 'FALLBACK'); assert.equal(res.usedFallback, true); assert.match(res.errors[0], /not configured/);
  assert.equal(await Course.countDocuments(), before, 'seeded catalog already present -> no duplicates');
  const h = (await admin.get('/api/admin/sync-history')).body.data.history;
  assert.equal(h[0].platform, 'UDEMY'); assert.equal(h[0].status, 'FALLBACK');
  assert.equal(await SyncHistory.countDocuments({ status: 'RUNNING' }), 0, 'no run left hanging');
  assert.equal((await admin.post('/api/admin/courses/sync').send({ platform: 'FACEBOOK' })).status, 400);
  assert.equal((await admin.post('/api/admin/courses/sync').send({ platform: 'UDEMY', skills: ['no-such-skill'] })).status, 400);
  // the user-facing sync path is admin-only too
  const { agent } = await registerUser();
  assert.equal((await agent.post('/api/courses/sync').send({})).status, 403);
  assert.equal((await admin.post('/api/courses/sync').send({ platform: 'UDEMY', skills: ['git'] })).status, 200);
});

test('articles: CRUD, publish/unpublish visibility, delete removes bookmarks', async (t) => {
  if (!need(t)) return;
  const admin = await adminAgent();
  const art = { title: 'Test article', verdict: 'SKIM', verdictReason: 'meh', summary: 's', keyTakeaways: ['a', 'b'], sourceName: 'Src', sourceUrl: 'https://example.org/a1', readTimeMinutes: 4 };
  const c = await admin.post('/api/admin/articles').send(art);
  assert.equal(c.status, 201); assert.equal(c.body.data.article.isPublished, false);
  assert.equal((await admin.post('/api/admin/articles').send(art)).status, 409, 'duplicate source URL');
  assert.equal((await admin.post('/api/admin/articles').send({ ...art, sourceUrl: 'https://example.org/a2', verdict: 'MAYBE' })).status, 400);
  const id = c.body.data.article._id;
  const { agent } = await registerUser();
  assert.equal((await agent.get(`/api/articles/${id}`)).status, 404, 'draft hidden');
  await admin.patch(`/api/admin/articles/${id}`).send({ isPublished: true });
  assert.equal((await agent.get(`/api/articles/${id}`)).status, 200);
  assert.equal((await agent.post(`/api/articles/${id}/bookmark`)).body.data.isBookmarked, true);
  assert.equal((await agent.get('/api/articles').query({ bookmarked: 'true' })).body.data.articles.length, 1);
  assert.equal((await agent.post(`/api/articles/${id}/bookmark`)).body.data.isBookmarked, false, 'toggle');
  await agent.post(`/api/articles/${id}/bookmark`);
  await admin.delete(`/api/admin/articles/${id}`);
  const me = (await agent.get('/api/auth/me')).body.data.user;
  assert.equal(me.savedArticles.length, 0, 'bookmark removed with the article');
});

test('users: list with completion, suspend/reactivate, reset progress, promote/demote, last-admin and self protection, delete', async (t) => {
  if (!need(t)) return;
  const admin = await adminAgent();
  const list = (await admin.get('/api/admin/users').query({ q: 'demo' })).body.data;
  const demo = list.users.find((u) => u.email === 'demo@careerlens.app');
  assert.equal(demo.roadmapCompletionPct, Math.round((demo.roadmapCompletionPct)), 'number');
  assert.ok(demo.roadmapCompletionPct > 30 && demo.roadmapCompletionPct < 60, `demo completion ${demo.roadmapCompletionPct}`);
  assert.equal(JSON.stringify(list).includes('passwordHash'), false);
  const adminDoc = await User.findOne({ email: 'admin@careerlens.app' });
  assert.equal((await admin.patch(`/api/admin/users/${adminDoc._id}`).send({ role: 'USER' })).status, 400, 'no self-demotion');
  assert.equal((await admin.patch(`/api/admin/users/${adminDoc._id}`).send({ isActive: false })).status, 400);
  assert.equal((await admin.delete(`/api/admin/users/${adminDoc._id}`)).status, 400);

  const u = await registerUser();
  await u.agent.post('/api/roadmap/generate').send({ roleSlug: 'backend-nodejs-developer', region: 'Global', weeklyStudyHours: 10, timezone: 'UTC', skills: [{ skillSlug: 'javascript', proficiency: 'ADVANCED' }] });
  assert.ok((await UserProgress.findOne({ userId: u.user._id })).completedItemIds.length > 0);
  assert.equal((await admin.patch(`/api/admin/users/${u.user._id}`).send({ isActive: false })).status, 200);
  assert.equal((await u.agent.get('/api/auth/me')).status, 403, 'suspended session blocked');
  await admin.patch(`/api/admin/users/${u.user._id}`).send({ isActive: true });
  assert.equal((await u.agent.get('/api/auth/me')).status, 200);
  await admin.patch(`/api/admin/users/${u.user._id}`).send({ resetProgress: true });
  assert.equal((await UserProgress.findOne({ userId: u.user._id })).completedItemIds.length, 0);
  const promo = await admin.patch(`/api/admin/users/${u.user._id}`).send({ role: 'ADMIN' });
  assert.equal(promo.body.data.user.role, 'ADMIN');
  assert.equal((await u.agent.get('/api/admin/dashboard')).status, 200, 'promoted user is an admin now');
  assert.equal((await admin.patch(`/api/admin/users/${u.user._id}`).send({ role: 'USER' })).status, 200);
  assert.equal((await u.agent.get('/api/admin/dashboard')).status, 403, 'demoted user loses access immediately');
  assert.equal((await admin.patch(`/api/admin/users/${u.user._id}`).send({ role: 'SUPERUSER' })).status, 400);
  assert.equal((await admin.delete(`/api/admin/users/${u.user._id}`)).status, 200);
  assert.equal(await UserProgress.countDocuments({ userId: u.user._id }), 0);
  assert.equal(await CalendarEvent.countDocuments({ userId: u.user._id }), 0);
  assert.equal((await admin.delete(`/api/admin/users/${u.user._id}`)).status, 404);
});

test('admins can never be locked out: no self-demotion, and demoting another admin always leaves an active admin', async (t) => {
  if (!need(t)) return;
  const admin = await adminAgent();
  const adminDoc = await User.findOne({ email: 'admin@careerlens.app' });
  const b = await registerUser();
  await admin.patch(`/api/admin/users/${b.user._id}`).send({ role: 'ADMIN' });
  assert.equal(await User.countDocuments({ role: 'ADMIN', isActive: true }), 2);
  assert.equal((await b.agent.patch(`/api/admin/users/${b.user._id}`).send({ role: 'USER' })).status, 400, 'self-demotion blocked');
  assert.equal((await b.agent.patch(`/api/admin/users/${b.user._id}`).send({ isActive: false })).status, 400, 'self-suspension blocked');
  assert.equal((await admin.patch(`/api/admin/users/${b.user._id}`).send({ role: 'USER' })).status, 200);
  assert.equal(await User.countDocuments({ role: 'ADMIN', isActive: true }), 1);
  assert.equal((await admin.patch(`/api/admin/users/${adminDoc._id}`).send({ role: 'USER' })).status, 400, 'the remaining admin cannot demote itself');
  assert.equal((await admin.delete(`/api/admin/users/${adminDoc._id}`)).status, 400);
  assert.equal(await User.countDocuments({ role: 'ADMIN', isActive: true }), 1);
});
