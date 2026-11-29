import { buildRoadmapView, generateRoadmap, toggleItem, submitQuiz, verifyPhase } from '../services/roadmapGenerator.js';
import { ok, ApiError } from '../utils/ApiError.js';

const wrap = (fn) => async (req, res, next) => { try { await fn(req, res); } catch (e) { next(e); } };

export const generate = wrap(async (req, res) => ok(res, await generateRoadmap(req.user, req.valid), 'Roadmap generated'));
export const getRoadmap = wrap(async (req, res) => ok(res, await buildRoadmapView(req.user)));
export const toggle = wrap(async (req, res) => ok(res, await toggleItem(req.user, req.params.id), 'Progress updated'));
export const quiz = wrap(async (req, res) => ok(res, await submitQuiz(req.user, req.params.id, req.body?.answers)));
export const verify = wrap(async (req, res) => {
  const url = typeof req.body?.githubRepoUrl === 'string' ? req.body.githubRepoUrl : '';
  if (url.length > 300) throw ApiError.badRequest('Repository URL is too long.');
  ok(res, await verifyPhase(req.user, req.params.id, url), 'Phase verified');
});
