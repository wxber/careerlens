import './helpers/env.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startDb, stopDb, need, registerUser, demoAgent } from './helpers/db.js';
import { RoadmapItem } from '../server/models/RoadmapItem.js';
import { CalendarEvent } from '../server/models/CalendarEvent.js';
import { UserProgress } from '../server/models/UserProgress.js';
import { User } from '../server/models/User.js';

before(() => startDb('roadmap'));
after(() => stopDb());

const BACKEND = 'backend-nodejs-developer';
const generate = (agent, over = {}) => agent.post('/api/roadmap/generate').send({ roleSlug: BACKEND, region: 'MENA', weeklyStudyHours: 10, timezone: 'UTC', skills: [], ...over });
const phase = (view, n) => view.phases.find((p) => p.phaseNumber === n);

test('generate: recognises known skills, never auto-completes CHECK/BUILD, finds gaps, builds a calendar, labels recommendations', async (t) => {
  if (!need(t)) return;
  const { agent } = await registerUser();
  const res = await generate(agent, { skills: [{ skillSlug: 'javascript', proficiency: 'ADVANCED' }, { skillSlug: 'git', proficiency: 'INTERMEDIATE' }, { skillSlug: 'nodejs', proficiency: 'BEGINNER' }] });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  const d = res.body.data;
  assert.ok(d.autoCompleted >= 2, 'javascript + git LEARN tasks completed');
  const items = d.phases.flatMap((p) => p.items);
  assert.ok(items.filter((i) => i.itemType === 'CHECK' || i.itemType === 'BUILD').every((i) => !i.completed), 'checks/builds must be demonstrated');
  assert.ok(items.find((i) => i.skill?.slug === 'javascript' && i.itemType === 'LEARN').completed);
  assert.ok(!items.find((i) => i.skill?.slug === 'nodejs' && i.itemType === 'LEARN').completed, 'BEGINNER does not complete tasks');
  assert.ok(d.gaps.some((g) => g.skill.slug === 'nodejs'));
  assert.ok(!d.gaps.some((g) => g.skill.slug === 'javascript'), 'known skill is not a gap');
  assert.ok(d.schedule.created > 0);
  assert.equal(d.recommendations.source, 'rules');
  assert.match(d.recommendations.disclaimer, /not verified labor-market statistics/);
  assert.equal(d.totalProgress.percent, Math.round((d.totalProgress.done / d.totalProgress.items) * 100));
  assert.ok(await CalendarEvent.countDocuments({ roadmapItemId: { $ne: null } }) > 0);
});

test('generate validates input and rejects unknown roles/skills', async (t) => {
  if (!need(t)) return;
  const { agent } = await registerUser();
  assert.equal((await generate(agent, { roleSlug: 'nope' })).status, 404);
  assert.equal((await generate(agent, { skills: [{ skillSlug: 'cobol-9000', proficiency: 'BEGINNER' }] })).status, 400);
  assert.equal((await generate(agent, { skills: [{ skillSlug: 'git', proficiency: 'GOD' }] })).status, 400);
  assert.equal((await generate(agent, { weeklyStudyHours: 500 })).status, 400);
  assert.equal((await generate(agent, { region: 'Mars' })).status, 400);
});

test('roadmap payload never contains quiz answers', async (t) => {
  if (!need(t)) return;
  const { agent } = await registerUser();
  const res = await generate(agent);
  assert.equal(JSON.stringify(res.body).includes('correctIndex'), false);
  assert.equal(JSON.stringify((await agent.get('/api/roadmap')).body).includes('correctIndex'), false);
});

test('toggle persists, recalculates progress, can be undone, and syncs the calendar', async (t) => {
  if (!need(t)) return;
  const { agent, user } = await registerUser();
  const g = (await generate(agent)).body.data;
  const item = phase(g, 1).items.find((i) => i.itemType === 'LEARN');
  assert.ok(await CalendarEvent.exists({ userId: user._id, roadmapItemId: item.id, status: 'SCHEDULED' }));
  const on = await agent.patch(`/api/roadmap/items/${item.id}/toggle`);
  assert.equal(on.status, 200); assert.equal(on.body.data.completed, true);
  assert.ok(on.body.data.totalProgress.done >= 1);
  assert.equal((await CalendarEvent.findOne({ userId: user._id, roadmapItemId: item.id })).status, 'COMPLETED');
  const view = (await agent.get('/api/roadmap')).body.data;
  assert.equal(phase(view, 1).items.find((i) => i.id === item.id).completed, true, 'persisted across requests');
  const off = await agent.patch(`/api/roadmap/items/${item.id}/toggle`);
  assert.equal(off.body.data.completed, false);
});

test('locked phases refuse changes; CHECK items cannot be ticked manually', async (t) => {
  if (!need(t)) return;
  const { agent } = await registerUser();
  const g = (await generate(agent)).body.data;
  const locked = phase(g, 2).items[0];
  const r = await agent.patch(`/api/roadmap/items/${locked.id}/toggle`);
  assert.equal(r.status, 403);
  const check = phase(g, 1).items.find((i) => i.itemType === 'CHECK');
  assert.equal((await agent.patch(`/api/roadmap/items/${check.id}/toggle`)).status, 400);
});

test('quiz is graded on the server: wrong answers fail, right answers complete the check', async (t) => {
  if (!need(t)) return;
  const { agent } = await registerUser();
  const g = (await generate(agent)).body.data;
  const check = phase(g, 1).items.find((i) => i.itemType === 'CHECK');
  const real = await RoadmapItem.findById(check.id);
  const wrong = real.quizQuestions.map((q) => (q.correctIndex + 1) % q.options.length);
  const bad = await agent.post(`/api/roadmap/items/${check.id}/quiz`).send({ answers: wrong });
  assert.equal(bad.status, 200); assert.equal(bad.body.data.passed, false);
  assert.equal(JSON.stringify(bad.body).includes('correctIndex'), false);
  assert.equal(phase((await agent.get('/api/roadmap')).body.data, 1).items.find((i) => i.id === check.id).completed, false);
  assert.equal((await agent.post(`/api/roadmap/items/${check.id}/quiz`).send({ answers: [0] })).status, 400, 'wrong shape');
  const good = await agent.post(`/api/roadmap/items/${check.id}/quiz`).send({ answers: real.quizQuestions.map((q) => q.correctIndex) });
  assert.equal(good.body.data.passed, true);
  assert.equal(phase((await agent.get('/api/roadmap')).body.data, 1).items.find((i) => i.id === check.id).completed, true);
});

test('readiness gate: the server checks threshold + quizzes, then unlocks the next phase', async (t) => {
  if (!need(t)) return;
  const { agent } = await registerUser();
  const g = (await generate(agent)).body.data;
  const p1 = phase(g, 1);
  const early = await agent.post(`/api/roadmap/phases/${p1.id}/verify`).send({});
  assert.equal(early.status, 400);
  assert.equal((await agent.post(`/api/roadmap/phases/${phase(g, 2).id}/verify`).send({})).status, 403, 'locked phase cannot be verified');
  for (const it of p1.items) {
    if (it.itemType === 'CHECK') { const real = await RoadmapItem.findById(it.id); await agent.post(`/api/roadmap/items/${it.id}/quiz`).send({ answers: real.quizQuestions.map((q) => q.correctIndex) }); }
    else await agent.patch(`/api/roadmap/items/${it.id}/toggle`);
  }
  const pass = await agent.post(`/api/roadmap/phases/${p1.id}/verify`).send({});
  assert.equal(pass.status, 200, JSON.stringify(pass.body));
  const view = (await agent.get('/api/roadmap')).body.data;
  assert.equal(phase(view, 1).gate.isPassed, true);
  assert.equal(phase(view, 2).gate.isUnlocked, true);
  const next = phase(view, 2).items.find((i) => i.itemType === 'LEARN');
  assert.equal((await agent.patch(`/api/roadmap/items/${next.id}/toggle`)).status, 200, 'unlocked phase accepts progress');
  // un-checking a task in a passed phase revokes the pass when the threshold is no longer met
  const learn = p1.items.filter((i) => i.itemType === 'LEARN');
  for (const it of learn) await agent.patch(`/api/roadmap/items/${it.id}/toggle`);
  assert.equal(phase((await agent.get('/api/roadmap')).body.data, 1).gate.isPassed, false);
});

test('GitHub gate: phases that require a repo reject missing/invalid URLs before any network call', async (t) => {
  if (!need(t)) return;
  const { agent, user } = await registerUser();
  const g = (await generate(agent)).body.data;
  const p3 = phase(g, 3);
  // force phases 1-2 to look passed so phase 3 is unlocked, then complete its tasks
  const progress = await UserProgress.findOne({ userId: user._id });
  const allItems = await RoadmapItem.find({ roleId: progress.roleId });
  progress.completedItemIds = allItems.map((i) => i._id);
  progress.phaseGates = g.phases.map((p) => ({ phaseId: p.id, isUnlocked: p.phaseNumber <= 3, isPassed: p.phaseNumber < 3, githubRepoUrl: '' }));
  await progress.save();
  assert.equal(p3.requiresGithubRepo, true);
  const none = await agent.post(`/api/roadmap/phases/${p3.id}/verify`).send({ githubRepoUrl: '' });
  assert.equal(none.status, 400); assert.match(none.body.message, /GitHub/);
  const wrong = await agent.post(`/api/roadmap/phases/${p3.id}/verify`).send({ githubRepoUrl: 'https://evil.example/a/b' });
  assert.equal(wrong.status, 400);
});

test('ownership: a user cannot touch tasks, phases or quizzes of a role they did not choose', async (t) => {
  if (!need(t)) return;
  const a = await registerUser(); const b = await registerUser();
  const ga = (await generate(a.agent)).body.data;
  await generate(b.agent, { roleSlug: 'data-analyst' });
  const foreign = phase(ga, 1).items[0];
  assert.equal((await b.agent.patch(`/api/roadmap/items/${foreign.id}/toggle`)).status, 404);
  assert.equal((await b.agent.post(`/api/roadmap/items/${foreign.id}/quiz`).send({ answers: [0] })).status, 404);
  assert.equal((await b.agent.post(`/api/roadmap/phases/${phase(ga, 1).id}/verify`).send({})).status, 404);
  assert.equal((await b.agent.patch('/api/roadmap/items/not-an-id/toggle')).status, 400);
});

test('changing role resets progress; regenerating the same role preserves completed work', async (t) => {
  if (!need(t)) return;
  const { agent, user } = await registerUser();
  const g1 = (await generate(agent)).body.data;
  const it = phase(g1, 1).items.find((i) => i.itemType === 'LEARN' && !i.completed);
  await agent.patch(`/api/roadmap/items/${it.id}/toggle`);
  const again = (await generate(agent, { skills: [{ skillSlug: 'git', proficiency: 'BEGINNER' }] })).body.data;
  assert.equal(again.preservedProgress, true);
  assert.equal(phase(again, 1).items.find((i) => i.id === it.id).completed, true);
  const other = (await generate(agent, { roleSlug: 'data-analyst' })).body.data;
  assert.equal(other.preservedProgress, false);
  assert.equal(other.totalProgress.done, 0);
  assert.equal((await User.findById(user._id)).timezone, 'UTC');
});

test('seeded demo user: Backend track at 67% in phase 2, phase 1 passed', async (t) => {
  if (!need(t)) return;
  const agent = await demoAgent();
  const v = (await agent.get('/api/roadmap')).body.data;
  assert.equal(v.role.slug, BACKEND);
  assert.equal(phase(v, 1).gate.isPassed, true);
  assert.equal(phase(v, 2).progress.percent, 67);
  assert.equal(phase(v, 2).gate.isUnlocked, true);
  assert.equal(phase(v, 3).gate.isUnlocked, false);
  const me = (await agent.get('/api/auth/me')).body.data.user;
  assert.equal(me.fullName, 'Amr Mohamed'); assert.equal(me.savedArticles.length, 2);
});

test('every progress-changing endpoint returns totalProgress and phases (the UI redraws from them)', async (t) => {
  if (!need(t)) return;
  const { agent } = await registerUser();
  const g = (await generate(agent)).body.data;
  const p1 = phase(g, 1);
  const learn = p1.items.find((i) => i.itemType === 'LEARN');
  const tog = (await agent.patch(`/api/roadmap/items/${learn.id}/toggle`)).body.data;
  assert.ok(tog.totalProgress && tog.phases.length === 4);
  const check = p1.items.find((i) => i.itemType === 'CHECK');
  const real = await RoadmapItem.findById(check.id);
  const quiz = (await agent.post(`/api/roadmap/items/${check.id}/quiz`).send({ answers: real.quizQuestions.map((q) => q.correctIndex) })).body.data;
  assert.ok(quiz.totalProgress);
  for (const it of p1.items.filter((i) => i.itemType === 'LEARN' && i.id !== learn.id)) await agent.patch(`/api/roadmap/items/${it.id}/toggle`);
  const ver = (await agent.post(`/api/roadmap/phases/${p1.id}/verify`).send({})).body.data;
  assert.ok(ver.totalProgress && ver.totalProgress.percent > 0, 'verify response must carry totalProgress');
  assert.equal(ver.phases.length, 4);
});
