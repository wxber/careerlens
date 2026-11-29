import './helpers/env.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startDb, stopDb, need, registerUser } from './helpers/db.js';
import { CalendarEvent } from '../server/models/CalendarEvent.js';
import { weekKey } from '../server/utils/tz.js';

before(() => startDb('calendar'));
after(() => stopDb());

const range = () => ({ from: new Date(Date.now() - 2 * 86400000).toISOString(), to: new Date(Date.now() + 180 * 86400000).toISOString() });
const list = async (agent) => (await agent.get('/api/calendar/events').query(range())).body.data;
async function setup(hours = 6) {
  const u = await registerUser({ weeklyStudyHours: hours });
  const g = await u.agent.post('/api/roadmap/generate').send({ roleSlug: 'backend-nodejs-developer', region: 'Global', weeklyStudyHours: hours, timezone: 'UTC', skills: [] });
  assert.equal(g.status, 200, JSON.stringify(g.body));
  return u;
}
const inDays = (n, h = 10) => { const d = new Date(Date.now() + n * 86400000); d.setUTCHours(h, 0, 0, 0); return d.toISOString(); };

test('generated calendar respects the weekly budget and only uses study days', async (t) => {
  if (!need(t)) return;
  const { agent } = await setup(6);
  const { events, weeklyStudyHours } = await list(agent);
  assert.equal(weeklyStudyHours, 6);
  assert.ok(events.length > 5);
  const perWeek = new Map();
  for (const e of events) {
    assert.ok([1, 3, 6].includes(new Date(e.scheduledDate).getUTCDay()), 'Mon/Wed/Sat for <=6h/week');
    const k = weekKey(new Date(e.scheduledDate), 'UTC');
    perWeek.set(k, (perWeek.get(k) || 0) + e.durationMinutes);
  }
  for (const [, m] of perWeek) assert.ok(m <= 360, `week total ${m} exceeds 6h`);
});

test('create / edit / complete / skip / delete a custom block', async (t) => {
  if (!need(t)) return;
  const { agent } = await setup();
  const c = await agent.post('/api/calendar/events').send({ title: 'Read MDN', scheduledDate: inDays(3), durationMinutes: 45, notes: 'ch.1' });
  assert.equal(c.status, 201); assert.equal(c.body.data.event.isCustom, true); assert.equal(c.body.data.event.isPinned, true);
  const id = c.body.data.event._id;
  const e = await agent.patch(`/api/calendar/events/${id}`).send({ notes: 'ch.1-2', durationMinutes: 90, title: 'Read MDN deeply' });
  assert.equal(e.status, 200); assert.equal(e.body.data.event.durationMinutes, 90); assert.equal(e.body.data.event.title, 'Read MDN deeply');
  assert.equal((await agent.patch(`/api/calendar/events/${id}`).send({ status: 'COMPLETED' })).body.data.event.status, 'COMPLETED');
  assert.equal((await agent.patch(`/api/calendar/events/${id}`).send({ status: 'SKIPPED' })).body.data.event.status, 'SKIPPED');
  assert.equal((await agent.patch(`/api/calendar/events/${id}`).send({ status: 'DONE' })).status, 400);
  assert.equal((await agent.delete(`/api/calendar/events/${id}`)).status, 200);
  assert.equal((await agent.delete(`/api/calendar/events/${id}`)).status, 404);
});

test('validation: bad dates, durations and missing titles are rejected', async (t) => {
  if (!need(t)) return;
  const { agent } = await setup();
  assert.equal((await agent.post('/api/calendar/events').send({ title: 'x', scheduledDate: 'banana' })).status, 400);
  assert.equal((await agent.post('/api/calendar/events').send({ title: 'x', scheduledDate: inDays(1), durationMinutes: 1 })).status, 400);
  assert.equal((await agent.post('/api/calendar/events').send({ title: 'x', scheduledDate: inDays(1), durationMinutes: 5000 })).status, 400);
  assert.equal((await agent.post('/api/calendar/events').send({ scheduledDate: inDays(1) })).status, 400);
  assert.equal((await agent.get('/api/calendar/events').query({ from: 'x' })).status, 400);
  assert.equal((await agent.get('/api/calendar/events').query({ from: '2020-01-01', to: '2030-01-01' })).status, 400, 'range too large');
});

test('roadmap blocks: add a task to the calendar; reschedule pins it; they cannot be deleted; titles are fixed', async (t) => {
  if (!need(t)) return;
  const { agent } = await setup();
  const view = (await agent.get('/api/roadmap')).body.data;
  const item = view.phases[0].items.find((i) => i.itemType === 'LEARN' && !i.completed);
  const add = await agent.post('/api/calendar/events').send({ roadmapItemId: item.id, scheduledDate: inDays(2) });
  assert.equal(add.status, 201); assert.equal(add.body.data.event.title, item.title); assert.equal(add.body.data.event.isCustom, false);
  const auto = (await list(agent)).events.find((e) => e.roadmapItemId === item.id && !e.isPinned);
  assert.ok(auto, 'an automatic block exists for the task');
  const moved = await agent.patch(`/api/calendar/events/${auto._id}`).send({ scheduledDate: inDays(5) });
  assert.equal(moved.body.data.event.isPinned, true, 'moving a block protects it');
  assert.equal((await agent.delete(`/api/calendar/events/${auto._id}`)).status, 400);
  assert.equal((await agent.patch(`/api/calendar/events/${auto._id}`).send({ title: 'hacked' })).status, 400);
  const foreign = await agent.post('/api/calendar/events').send({ roadmapItemId: '0'.repeat(24), scheduledDate: inDays(2) });
  assert.equal(foreign.status, 404);
});

test('rebalance keeps manual/pinned/completed blocks untouched and stays within the budget', async (t) => {
  if (!need(t)) return;
  const { agent, user } = await setup(6);
  const custom = (await agent.post('/api/calendar/events').send({ title: 'My own block', scheduledDate: inDays(4), durationMinutes: 60 })).body.data.event;
  const before = (await list(agent)).events;
  const victim = before.find((e) => !e.isCustom && !e.isPinned);
  const moved = (await agent.patch(`/api/calendar/events/${victim._id}`).send({ scheduledDate: inDays(6, 11) })).body.data.event;
  const done = before.find((e) => !e.isCustom && !e.isPinned && e._id !== victim._id);
  await agent.patch(`/api/calendar/events/${done._id}`).send({ status: 'COMPLETED' });
  const unpinnedBefore = (await list(agent)).events.filter((e) => !e.isCustom && !e.isPinned && e.status === 'SCHEDULED').length;

  const r = await agent.post('/api/calendar/rebalance');
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.ok(r.body.data.keptManual >= 2);
  const after = (await list(agent)).events;
  const byId = new Map(after.map((e) => [e._id, e]));
  assert.equal(byId.get(custom._id).scheduledDate, custom.scheduledDate, 'custom block untouched');
  assert.equal(byId.get(moved._id).scheduledDate, moved.scheduledDate, 'pinned block untouched');
  assert.equal(byId.get(done._id).status, 'COMPLETED', 'completed block untouched');
  assert.ok(after.filter((e) => !e.isCustom && !e.isPinned && e.status === 'SCHEDULED').length >= Math.min(unpinnedBefore, 1));
  const perWeek = new Map();
  for (const e of after.filter((x) => x.status !== 'SKIPPED')) { const k = weekKey(new Date(e.scheduledDate), 'UTC'); perWeek.set(k, (perWeek.get(k) || 0) + e.durationMinutes); }
  // the manual blocks may legitimately push a week over budget on their own; automatic planning must not add to an already-full week
  for (const [k, m] of perWeek) { const manualOnly = after.filter((e) => weekKey(new Date(e.scheduledDate), 'UTC') === k && (e.isPinned || e.isCustom || e.status === 'COMPLETED')).reduce((s, e) => s + e.durationMinutes, 0); assert.ok(m <= Math.max(360, manualOnly), `week ${k}: ${m} min`); }
  assert.equal(await CalendarEvent.countDocuments({ userId: user._id, title: 'My own block' }), 1);
});

test('ownership: other users get 404 for read-by-id style access, and never see my events', async (t) => {
  if (!need(t)) return;
  const a = await setup(); const b = await setup();
  const mine = (await a.agent.post('/api/calendar/events').send({ title: 'Private', scheduledDate: inDays(2) })).body.data.event;
  assert.equal((await b.agent.patch(`/api/calendar/events/${mine._id}`).send({ notes: 'x' })).status, 404);
  assert.equal((await b.agent.delete(`/api/calendar/events/${mine._id}`)).status, 404);
  assert.ok(!(await list(b.agent)).events.some((e) => e._id === mine._id));
  assert.equal((await a.agent.get('/api/calendar/events').query(range())).body.data.events.some((e) => e._id === mine._id), true);
  const anon = (await import('./helpers/db.js')).newAgent();
  assert.equal((await anon.get('/api/calendar/events')).status, 401);
  assert.equal((await anon.post('/api/calendar/rebalance')).status, 401);
});

test('rebalance without a target role is a safe no-op', async (t) => {
  if (!need(t)) return;
  const { agent } = await registerUser();
  const r = await agent.post('/api/calendar/rebalance');
  assert.equal(r.status, 200); assert.equal(r.body.data.created, 0);
});
