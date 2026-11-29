import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { TtlCache } from '../server/services/courseSync/cache.js';
import { SourceUnavailableError } from '../server/services/courseSync/errors.js';
import { normalizeUdemy, searchUdemy } from '../server/services/courseSync/udemyScraper.js';
import { normalizeCoursera, searchCoursera } from '../server/services/courseSync/courseraScraper.js';
import { normalizeDifficulty, matchSkills, withRetry, readFallbackCatalog, syncCourses } from '../server/services/courseSync/syncManager.js';
import { Course } from '../server/models/Course.js';
import { Skill } from '../server/models/Skill.js';
import { SyncHistory } from '../server/models/SyncHistory.js';
import { SKILLS } from '../server/seedData/skills.js';

test('TtlCache expires entries and wraps async loaders', async () => {
  const c = new TtlCache(1000);
  c.set('k', 1, 0);
  assert.equal(c.get('k', 999), 1);
  assert.equal(c.get('k', 1000), undefined);
  let calls = 0;
  const loader = async () => ++calls;
  assert.equal(await c.wrap('x', loader), 1);
  assert.equal(await c.wrap('x', loader), 1);
  assert.equal(calls, 1);
});

test('normalizeDifficulty maps free-text levels', () => {
  assert.equal(normalizeDifficulty('Beginner Level'), 'BEGINNER');
  assert.equal(normalizeDifficulty('Intermediate'), 'INTERMEDIATE');
  assert.equal(normalizeDifficulty('Expert Level'), 'ADVANCED');
  assert.equal(normalizeDifficulty('All Levels'), 'ALL_LEVELS');
  assert.equal(normalizeDifficulty(undefined), 'ALL_LEVELS');
});

test('matchSkills tags by whole-word title match', () => {
  const skills = [{ slug: 'nodejs', name: 'Node.js' }, { slug: 'react', name: 'React' }, { slug: 'sql', name: 'SQL' }];
  assert.deepEqual(matchSkills('Node.js, Express & React bootcamp', skills).sort(), ['nodejs', 'react']);
  assert.deepEqual(matchSkills('Reactive programming', skills), []);
});

test('normalizeUdemy / normalizeCoursera map API payloads and never invent data', () => {
  const u = normalizeUdemy({ id: 7, title: ' Test ', url: '/course/test/', avg_rating: 4.46, num_reviews: 120, is_paid: true, price: '$19.99',
    instructional_level: 'Beginner Level', content_info_short: '12.5 total hours', visible_instructors: [{ display_name: 'Ann' }] });
  assert.deepEqual([u.courseUrl, u.rating, u.difficulty, u.durationHours, u.instructorOrPartner], ['https://www.udemy.com/course/test/', 4.5, 'BEGINNER', 12.5, 'Ann']);
  assert.equal(normalizeUdemy({ title: 'no url' }), null);
  const c = normalizeCoursera({ id: 'x1', name: 'Course', slug: 'course', partnerIds: ['p1'] }, new Map([['p1', 'Uni']]));
  assert.equal(c.courseUrl, 'https://www.coursera.org/learn/course');
  assert.equal(c.instructorOrPartner, 'Uni');
  assert.equal(c.rating, null); assert.equal(c.durationHours, null);
});

test('adapters report unavailable sources instead of faking data', async () => {
  await assert.rejects(searchUdemy('x', { clientId: '', clientSecret: '' }), SourceUnavailableError);
  const forbidden = { get: async () => { const e = new Error('no'); e.response = { status: 403 }; throw e; } };
  await assert.rejects(searchCoursera('x', { http: forbidden }), SourceUnavailableError);
  const timeout = { get: async () => { throw new Error('timeout'); } };
  await assert.rejects(searchCoursera('x', { http: timeout }), /timeout/); // transient -> retryable, not "unavailable"
  const ok = { get: async () => ({ data: { elements: [{ name: 'A', slug: 'a', partnerIds: [] }], linked: {} } }) };
  assert.equal((await searchCoursera('x', { http: ok })).length, 1);
});

test('withRetry retries transient errors but not SourceUnavailableError', async () => {
  let n = 0;
  assert.equal(await withRetry(async () => { if (++n < 3) throw new Error('flaky'); return 'ok'; }, { retries: 2, baseDelayMs: 1 }), 'ok');
  let m = 0;
  await assert.rejects(withRetry(async () => { m++; throw new SourceUnavailableError('UDEMY', 'x'); }, { retries: 3, baseDelayMs: 1 }), SourceUnavailableError);
  assert.equal(m, 1);
});

test('fallback catalog: 45+ entries, unique URLs, valid platforms/tags/difficulties, no invented stats', async () => {
  const list = await readFallbackCatalog();
  assert.ok(list.length >= 45);
  assert.equal(new Set(list.map((c) => c.courseUrl)).size, list.length, 'unique URLs');
  for (const c of list) {
    assert.ok(['UDEMY', 'COURSERA', 'OFFICIAL_DOCS', 'PRACTICE_SITE'].includes(c.platform));
    assert.ok(['BEGINNER', 'INTERMEDIATE', 'ADVANCED', 'ALL_LEVELS'].includes(c.difficulty));
    assert.ok(c.courseUrl.startsWith('https://'));
    assert.ok(c.matchedSkillTags.length && c.matchedSkillTags.every((t) => t in SKILLS), `bad tag in ${c.title}`);
    assert.ok(!('rating' in c) && !('reviewCount' in c) && !('durationHours' in c), 'no unverifiable stats');
  }
  assert.ok(list.filter((c) => c.platform === 'UDEMY').length >= 15 && list.filter((c) => c.platform === 'COURSERA').length >= 15);
  assert.match(JSON.parse(fs.readFileSync(new URL('../server/services/courseSync/fallbackCatalog.json', import.meta.url))) ._note, /NOT been live-verified/);
});

test('syncCourses isolates platform failures and records honest history (models stubbed)', async () => {
  const skills = [{ slug: 'nodejs', name: 'Node.js' }, { slug: 'react', name: 'React' }];
  const saved = [], bulk = [];
  Skill.find = () => ({ lean: async () => skills });
  Course.find = () => ({ select: () => ({ lean: async () => [] }) });
  Course.bulkWrite = async (ops) => { bulk.push(ops); return { upsertedCount: ops.length, modifiedCount: 0 }; };
  SyncHistory.create = async (d) => { const o = { ...d, save: async () => { saved.push({ ...o }); } }; return o; };

  const res = await syncCourses({
    platform: 'ALL', skillSlugs: ['nodejs', 'react'],
    deps: {
      throttleMs: 0, retry: { retries: 0, baseDelayMs: 1 },
      adapters: {
        UDEMY: async () => { throw new SourceUnavailableError('UDEMY', 'credentials missing'); },
        COURSERA: async (q) => [{ externalId: q, title: `${q} course`, instructorOrPartner: 'U', courseUrl: `https://www.coursera.org/learn/${q.replace('.', '')}`, difficulty: 'ALL_LEVELS', isFree: false, priceLabel: '', rating: null, reviewCount: null, durationHours: null }]
      }
    }
  });
  const u = res.results.find((r) => r.platform === 'UDEMY'), c = res.results.find((r) => r.platform === 'COURSERA');
  assert.equal(u.status, 'FALLBACK'); assert.equal(u.usedFallback, true); assert.match(u.errors[0], /credentials missing/);
  assert.equal(c.status, 'SUCCESS'); assert.equal(c.inserted, 2); assert.equal(c.usedFallback, false);
  assert.equal(saved.length, 2);
  assert.equal(saved.find((h) => h.platform === 'UDEMY').status, 'FALLBACK');
  assert.ok(saved.find((h) => h.platform === 'UDEMY').errorSummary.includes('credentials missing'));
  // fallback import only inserts missing records ($setOnInsert) - never overwrites existing ones
  const fbOps = bulk.find((ops) => ops[0].updateOne.update.$setOnInsert?.platform === 'UDEMY');
  assert.ok(fbOps && fbOps.every((o) => o.updateOne.update.$set === undefined && o.updateOne.update.$setOnInsert.dataSource === 'FALLBACK'));
  // live upserts are keyed by courseUrl (duplicate prevention)
  assert.ok(bulk.some((ops) => ops[0].updateOne.filter.courseUrl?.startsWith('https://www.coursera.org/learn/')));
});

test('a platform where every query fails (non-"unavailable") also degrades to fallback with status recorded', async () => {
  const saved = [];
  Skill.find = () => ({ lean: async () => [{ slug: 'sql', name: 'SQL' }] });
  Course.bulkWrite = async (ops) => ({ upsertedCount: ops.length, modifiedCount: 0 });
  SyncHistory.create = async (d) => { const o = { ...d, save: async () => { saved.push({ ...o }); } }; return o; };
  const res = await syncCourses({ platform: 'COURSERA', skillSlugs: ['sql'], deps: { throttleMs: 0, retry: { retries: 0, baseDelayMs: 1 }, adapters: { COURSERA: async () => { throw new Error('HTTP 500'); } } } });
  assert.equal(res.results[0].status, 'FALLBACK');
  assert.equal(res.results[0].failed, 1);
  assert.match(saved[0].errorSummary, /HTTP 500/);
});
