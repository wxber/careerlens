import { Router } from 'express';
import mongoose from 'mongoose';
import { Course } from '../models/Course.js';
import { optionalAuth, requireAuth } from '../middleware/auth.js';
import { adminOnly } from '../middleware/adminOnly.js';
import { syncCourses } from '../services/courseSync/syncManager.js';
import { buildRoadmapView } from '../services/roadmapGenerator.js';
import { parsePagination, pageMeta } from '../utils/pagination.js';
import { ApiError, ok } from '../utils/ApiError.js';

const router = Router();
const wrap = (fn) => async (req, res, next) => { try { await fn(req, res); } catch (e) { next(e); } };
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Triggering a sync is an administrative action, so it is admin-only even on this path.
router.post('/sync', requireAuth, adminOnly, wrap(async (req, res) => {
  const platform = String(req.body?.platform || 'ALL').toUpperCase();
  const skillSlugs = Array.isArray(req.body?.skills) ? req.body.skills.filter((x) => typeof x === 'string').slice(0, 30) : undefined;
  ok(res, await syncCourses({ platform, skillSlugs }), 'Synchronization finished');
}));

router.get('/', optionalAuth, wrap(async (req, res) => {
  const pg = parsePagination(req.query, { defaultLimit: 12 });
  const q = req.query, filter = {};
  if (typeof q.q === 'string' && q.q.trim()) filter.$or = [{ title: new RegExp(esc(q.q.trim()), 'i') }, { instructorOrPartner: new RegExp(esc(q.q.trim()), 'i') }];
  if (typeof q.platform === 'string' && q.platform) filter.platform = q.platform.toUpperCase();
  if (typeof q.difficulty === 'string' && q.difficulty) filter.difficulty = q.difficulty.toUpperCase();
  if (q.free === 'true') filter.isFree = true;
  if (typeof q.skill === 'string' && q.skill) filter.matchedSkillTags = q.skill.toLowerCase();

  let recommendedFor = null;
  if (q.recommended === 'true' && req.user?.targetRoleId) {
    const view = await buildRoadmapView(req.user);
    recommendedFor = view.gaps.map((g) => g.skill.slug);
    if (recommendedFor.length && !filter.matchedSkillTags) filter.matchedSkillTags = { $in: recommendedFor };
  }
  const [courses, total] = await Promise.all([
    Course.find(filter).sort({ isFeatured: -1, rating: -1, title: 1 }).skip(pg.skip).limit(pg.limit).lean(), Course.countDocuments(filter)
  ]);
  ok(res, { courses, recommendedFor, pagination: pageMeta(total, pg) });
}));

router.get('/:id', wrap(async (req, res) => {
  const c = mongoose.isValidObjectId(req.params.id) ? await Course.findById(req.params.id).lean() : null;
  if (!c) throw ApiError.notFound('Course not found.');
  ok(res, { course: c });
}));

export default router;
