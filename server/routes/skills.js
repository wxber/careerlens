import { Router } from 'express';
import { Skill } from '../models/Skill.js';
import { ok } from '../utils/ApiError.js';

const router = Router();
router.get('/', async (_req, res, next) => {
  try { ok(res, { skills: await Skill.find().select('slug name category').sort('category name').lean() }); } catch (e) { next(e); }
});
export default router;
