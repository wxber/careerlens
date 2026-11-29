import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Course } from '../../models/Course.js';
import { Skill } from '../../models/Skill.js';
import { RoadmapItem } from '../../models/RoadmapItem.js';
import { Role } from '../../models/Role.js';
import { SyncHistory } from '../../models/SyncHistory.js';
import { ApiError } from '../../utils/ApiError.js';
import { courseCache } from './cache.js';
import { SourceUnavailableError } from './errors.js';
import { searchUdemy } from './udemyScraper.js';
import { searchCoursera } from './courseraScraper.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
let running = false;

export const DIFFICULTIES = ['BEGINNER', 'INTERMEDIATE', 'ADVANCED', 'ALL_LEVELS'];
export function normalizeDifficulty(v) {
  const s = String(v || '').toLowerCase();
  if (/(begin|intro|novice|basic)/.test(s)) return 'BEGINNER';
  if (/(inter|mid)/.test(s)) return 'INTERMEDIATE';
  if (/(adv|expert)/.test(s)) return 'ADVANCED';
  return 'ALL_LEVELS';
}

// Tag a course with every known skill whose name/slug appears as a whole word in its title
export function matchSkills(title, skills) {
  const t = ` ${String(title).toLowerCase().replace(/[^a-z0-9+#.]+/g, ' ')} `;
  return skills.filter((s) => [s.name, s.slug].some((k) => t.includes(` ${k.toLowerCase().replace(/[^a-z0-9+#. ]+/g, ' ').trim()} `))).map((s) => s.slug);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function withRetry(fn, { retries = 2, baseDelayMs = 500 } = {}) {
  let lastErr;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try { return await fn(); } catch (err) {
      if (err instanceof SourceUnavailableError) throw err; // not retryable
      lastErr = err;
      if (attempt < retries) await sleep(baseDelayMs * 2 ** attempt);
    }
  }
  throw lastErr;
}

export async function readFallbackCatalog() {
  const raw = JSON.parse(await fs.readFile(path.join(__dirname, 'fallbackCatalog.json'), 'utf8'));
  return raw.courses;
}

// Inserts catalog entries that do not exist yet. Existing records (live-synced or manually edited) are never overwritten.
export async function importFallback(platforms) {
  const entries = (await readFallbackCatalog()).filter((c) => !platforms || platforms.includes(c.platform));
  if (!entries.length) return { inserted: 0 };
  const ops = entries.map((c) => ({
    updateOne: {
      filter: { courseUrl: c.courseUrl },
      update: { $setOnInsert: { ...c, difficulty: normalizeDifficulty(c.difficulty), dataSource: 'FALLBACK', lastSyncedAt: null, isFeatured: false } },
      upsert: true
    }
  }));
  const res = await Course.bulkWrite(ops, { ordered: false });
  return { inserted: res.upsertedCount };
}

async function upsertLive(platform, rows, querySlug, allSkills) {
  const unique = [...new Map(rows.map((r) => [r.courseUrl, r])).values()];
  if (!unique.length) return { inserted: 0, updated: 0 };
  const manual = new Set((await Course.find({ courseUrl: { $in: unique.map((r) => r.courseUrl) }, dataSource: 'MANUAL' }).select('courseUrl').lean()).map((c) => c.courseUrl));
  const now = new Date();
  const ops = unique.map((r) => {
    const tags = [...new Set([querySlug, ...matchSkills(r.title, allSkills)])];
    if (manual.has(r.courseUrl)) return { updateOne: { filter: { courseUrl: r.courseUrl }, update: { $addToSet: { matchedSkillTags: { $each: tags } } } } };
    return {
      updateOne: {
        filter: { courseUrl: r.courseUrl },
        update: {
          $set: { ...r, difficulty: normalizeDifficulty(r.difficulty), platform, dataSource: 'LIVE', lastSyncedAt: now },
          $addToSet: { matchedSkillTags: { $each: tags } },
          $setOnInsert: { isFeatured: false }
        },
        upsert: true
      }
    };
  });
  const res = await Course.bulkWrite(ops, { ordered: false });
  return { inserted: res.upsertedCount, updated: res.modifiedCount };
}

async function runPlatform(platform, skills, allSkills, deps) {
  const history = await SyncHistory.create({ platform, queriedSkills: skills.map((s) => s.slug) });
  const out = { platform, inserted: 0, updated: 0, failed: 0, status: 'SUCCESS', usedFallback: false, errors: [] };
  let anyOk = false;
  try {
    for (const skill of skills) {
      try {
        const rows = await courseCache.wrap(`${platform}:${skill.slug}`, () => withRetry(() => deps.adapters[platform](skill.name), deps.retry));
        const r = await upsertLive(platform, rows, skill.slug, allSkills);
        out.inserted += r.inserted; out.updated += r.updated; anyOk = true;
      } catch (err) {
        if (err instanceof SourceUnavailableError) throw err;
        out.failed++; out.errors.push(`${skill.name}: ${err.message}`);
      }
      if (deps.throttleMs) await sleep(deps.throttleMs); // be polite to the source
    }
    out.status = out.failed === 0 ? 'SUCCESS' : anyOk ? 'PARTIAL' : 'FAILED';
    if (!anyOk) throw new SourceUnavailableError(platform, out.errors[0] || 'no successful queries');
  } catch (err) {
    // Source unusable: say so honestly and serve the cached catalog instead
    out.usedFallback = true; out.status = 'FALLBACK';
    out.errors.unshift(err.message);
    try { out.inserted += (await importFallback([platform])).inserted; }
    catch (fbErr) { out.status = 'FAILED'; out.errors.push(`fallback import failed: ${fbErr.message}`); }
  }
  Object.assign(history, {
    completedAt: new Date(), insertedCount: out.inserted, updatedCount: out.updated, failedCount: out.failed,
    status: out.status, errorSummary: out.errors.join(' | ').slice(0, 1500)
  });
  await history.save();
  return out;
}

export async function activeSkills() {
  const roles = await Role.find({ isPublished: true }).select('_id').lean();
  const ids = await RoadmapItem.distinct('skillId', { roleId: { $in: roles.map((r) => r._id) }, skillId: { $ne: null } });
  return Skill.find({ _id: { $in: ids } }).lean();
}

/**
 * platform: 'UDEMY' | 'COURSERA' | 'ALL'; skillSlugs: explicit list, or empty/undefined for all active skills.
 * Platforms run independently - one failing never blocks the other.
 */
export async function syncCourses({ platform = 'ALL', skillSlugs, deps = {} } = {}) {
  if (running) throw ApiError.conflict('A synchronization is already running.');
  const platforms = platform === 'ALL' ? ['UDEMY', 'COURSERA'] : [platform];
  if (!platforms.every((p) => ['UDEMY', 'COURSERA'].includes(p))) throw ApiError.badRequest('Platform must be UDEMY, COURSERA or ALL.');
  running = true;
  try {
    const allSkills = await Skill.find().lean();
    let skills;
    if (skillSlugs?.length) {
      skills = allSkills.filter((s) => skillSlugs.includes(s.slug));
      if (!skills.length) throw ApiError.badRequest('None of the requested skills exist.');
    } else skills = await activeSkills();
    if (!skills.length) throw ApiError.badRequest('There are no active skills to synchronize.');

    const d = {
      adapters: { UDEMY: searchUdemy, COURSERA: searchCoursera },
      retry: { retries: 2, baseDelayMs: 500 }, throttleMs: 600, ...deps
    };
    const settled = await Promise.allSettled(platforms.map((p) => runPlatform(p, skills, allSkills, d)));
    const results = settled.map((s, i) => s.status === 'fulfilled' ? s.value
      : { platform: platforms[i], inserted: 0, updated: 0, failed: 1, status: 'FAILED', usedFallback: false, errors: [s.reason?.message || 'unknown error'] });
    return {
      skills: skills.map((s) => s.slug), results,
      totals: results.reduce((t, r) => ({ inserted: t.inserted + r.inserted, updated: t.updated + r.updated, failed: t.failed + r.failed }), { inserted: 0, updated: 0, failed: 0 })
    };
  } finally { running = false; }
}
