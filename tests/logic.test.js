import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planSchedule, studyDaysFor } from '../server/services/calendarScheduler.js';
import { gradeQuiz, evaluatePhase, parseGithubRepo } from '../server/services/roadmapGenerator.js';
import { zonedToUtc, localParts, weekKey } from '../server/utils/tz.js';
import { validateRegister, validateGenerate } from '../server/utils/validators.js';
import { QUIZZES } from '../server/seedData/skills.js';
import { ROLES } from '../server/seedData/roles.js';

test('zonedToUtc converts Cairo wall-clock time and round-trips', () => {
  const d = zonedToUtc(2026, 6, 15, 18, 0, 'Africa/Cairo');
  const l = localParts(d, 'Africa/Cairo');
  assert.deepEqual([l.y, l.m, l.d, l.h, l.min], [2026, 6, 15, 18, 0]);
  assert.equal(zonedToUtc(2026, 1, 15, 12, 0, 'UTC').toISOString(), '2026-01-15T12:00:00.000Z');
});

test('weekKey is Monday-based', () => {
  assert.equal(weekKey(new Date('2026-11-22T10:00:00Z'), 'UTC'), '2026-11-16'); // Sunday -> Monday 16th
  assert.equal(weekKey(new Date('2026-11-16T00:30:00Z'), 'UTC'), '2026-11-16');
});

test('planner respects weekly budget, study days and block size', () => {
  const from = new Date('2026-11-23T08:00:00Z'); // Monday
  const items = [{ _id: 'a', title: 'Big task', estimatedHours: 20 }, { _id: 'b', title: 'Small', estimatedHours: 2 }];
  const plan = planSchedule({ items, weeklyStudyHours: 6, timezone: 'UTC', from });
  const days = studyDaysFor(6);
  const perWeek = new Map();
  for (const e of plan) {
    assert.ok(days.includes(new Date(e.scheduledDate).getUTCDay()), 'only study days');
    assert.ok(e.durationMinutes <= 120 && e.durationMinutes >= 15);
    const wk = weekKey(e.scheduledDate, 'UTC');
    perWeek.set(wk, (perWeek.get(wk) || 0) + e.durationMinutes);
  }
  for (const [, mins] of perWeek) assert.ok(mins <= 6 * 60, 'weekly budget not exceeded');
  assert.equal(plan.reduce((s, e) => s + e.durationMinutes, 0), 22 * 60, 'all hours scheduled');
  assert.match(plan[0].title, /Big task \(1\/\d+\)/);
});

test('planner never overlaps or overwrites existing events and counts them in the budget', () => {
  const from = new Date('2026-11-23T08:00:00Z');
  const existing = [{ scheduledDate: new Date('2026-11-23T18:00:00Z'), durationMinutes: 120 }];
  const plan = planSchedule({ items: [{ _id: 'a', title: 'T', estimatedHours: 2 }], existing, weeklyStudyHours: 6, timezone: 'UTC', from });
  const first = plan[0];
  assert.ok(first.scheduledDate.getTime() >= new Date('2026-11-23T20:00:00Z').getTime() || new Date(first.scheduledDate).getUTCDate() !== 23);
  const week = plan.filter((e) => weekKey(e.scheduledDate, 'UTC') === '2026-11-23').reduce((s, e) => s + e.durationMinutes, 0);
  assert.ok(week + 120 <= 360);
});

test('planner returns nothing when there is nothing to schedule', () => {
  assert.deepEqual(planSchedule({ items: [], weeklyStudyHours: 10 }), []);
});

test('gradeQuiz grades on the server and validates answer shape', () => {
  const qs = QUIZZES.javascript;
  assert.equal(gradeQuiz(qs, qs.map((q) => q.correctIndex)).passed, true);
  const bad = gradeQuiz(qs, qs.map((q) => (q.correctIndex + 1) % 4));
  assert.equal(bad.passed, false);
  assert.equal(bad.score, 0);
  assert.throws(() => gradeQuiz(qs, [1]), /Answer every question/);
  assert.throws(() => gradeQuiz(qs, ['x', 'y']), /Answer every question/);
});

test('evaluatePhase requires threshold AND all checks', () => {
  const items = [
    { _id: 1, itemType: 'LEARN' }, { _id: 2, itemType: 'LEARN' }, { _id: 3, itemType: 'LEARN' }, { _id: 4, itemType: 'LEARN' },
    { _id: 5, itemType: 'CHECK' }
  ];
  const a = evaluatePhase({ items, completed: new Set(['1', '2', '3', '4']), thresholdPct: 80 });
  assert.equal(a.pct, 80); assert.equal(a.meetsThreshold, true); assert.equal(a.checksPassed, false); assert.equal(a.eligible, false);
  const b = evaluatePhase({ items, completed: new Set(['1', '2', '3', '4', '5']), thresholdPct: 80 });
  assert.equal(b.eligible, true);
  assert.equal(evaluatePhase({ items: [], completed: new Set(), thresholdPct: 80 }).pct, 0);
});

test('parseGithubRepo accepts only github.com owner/repo URLs', () => {
  assert.deepEqual(parseGithubRepo('https://github.com/octocat/Hello-World'), { owner: 'octocat', repo: 'Hello-World' });
  assert.equal(parseGithubRepo('https://github.com/octocat'), null);
  assert.equal(parseGithubRepo('http://github.com/a/b'), null);
  assert.equal(parseGithubRepo('https://evil.com/github.com/a/b'), null);
});

test('validators reject bad registration and generate input', () => {
  assert.ok(validateRegister({ fullName: 'A', email: 'x', password: '1', confirmPassword: '2' }).errors.length >= 4);
  const okReg = validateRegister({ fullName: 'Ahmed', email: 'A@B.co', password: 'password1', confirmPassword: 'password1' });
  assert.equal(okReg.errors.length, 0);
  assert.equal(okReg.value.email, 'a@b.co');
  assert.ok(validateGenerate({ roleSlug: '', skills: [{ skillSlug: 'x', proficiency: 'GOD' }] }).errors.length >= 2);
});

test('seed data: 4 roles x 4 phases, quizzes valid, demo phase-2 progress is 67%', () => {
  assert.equal(ROLES.length, 4);
  for (const r of ROLES) {
    assert.equal(r.phases.length, 4);
    for (const it of r.phases.flatMap((p) => p.items)) {
      if (it.itemType === 'CHECK') for (const q of it.quizQuestions) assert.ok(q.correctIndex < q.options.length);
      if (it.itemType === 'BUILD') assert.ok(it.projectBrief.length > 20);
    }
  }
  const p2 = ROLES[0].phases[1].items;
  assert.equal(Math.round((4 / p2.length) * 100), 67);
});
