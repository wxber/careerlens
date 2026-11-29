import { Router } from 'express';
import mongoose from 'mongoose';
import { Article } from '../models/Article.js';
import { User } from '../models/User.js';
import { optionalAuth, requireAuth } from '../middleware/auth.js';
import { parsePagination, pageMeta } from '../utils/pagination.js';
import { ApiError, ok } from '../utils/ApiError.js';

const router = Router();
const wrap = (fn) => async (req, res, next) => { try { await fn(req, res); } catch (e) { next(e); } };

router.get('/', optionalAuth, wrap(async (req, res) => {
  const pg = parsePagination(req.query, { defaultLimit: 12 });
  const filter = { isPublished: true };
  const verdict = String(req.query.verdict || '').toUpperCase();
  if (['READ', 'SKIM', 'SKIP'].includes(verdict)) filter.verdict = verdict;
  if (typeof req.query.role === 'string' && req.query.role) filter.targetRoleSlug = req.query.role.toLowerCase();
  const saved = new Set((req.user?.savedArticles || []).map(String));
  if (req.query.bookmarked === 'true') {
    if (!req.user) throw ApiError.unauthorized();
    filter._id = { $in: req.user.savedArticles };
  }
  const [articles, total] = await Promise.all([
    Article.find(filter).sort('-createdAt').skip(pg.skip).limit(pg.limit).lean(), Article.countDocuments(filter)
  ]);
  ok(res, { articles: articles.map((a) => ({ ...a, isBookmarked: saved.has(String(a._id)) })), pagination: pageMeta(total, pg) });
}));

router.get('/:id', optionalAuth, wrap(async (req, res) => {
  const a = mongoose.isValidObjectId(req.params.id) ? await Article.findOne({ _id: req.params.id, isPublished: true }).lean() : null;
  if (!a) throw ApiError.notFound('Article not found.');
  ok(res, { article: { ...a, isBookmarked: !!req.user?.savedArticles.some((x) => String(x) === String(a._id)) } });
}));

router.post('/:id/bookmark', requireAuth, wrap(async (req, res) => {
  const a = mongoose.isValidObjectId(req.params.id) ? await Article.exists({ _id: req.params.id, isPublished: true }) : null;
  if (!a) throw ApiError.notFound('Article not found.');
  const has = req.user.savedArticles.some((x) => String(x) === String(req.params.id));
  await User.updateOne({ _id: req.user._id }, has ? { $pull: { savedArticles: req.params.id } } : { $addToSet: { savedArticles: req.params.id } });
  ok(res, { isBookmarked: !has }, has ? 'Bookmark removed' : 'Bookmarked');
}));

export default router;
