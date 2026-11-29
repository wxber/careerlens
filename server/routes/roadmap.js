import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { validateGenerate } from '../utils/validators.js';
import { generate, getRoadmap, toggle, quiz, verify } from '../controllers/roadmapController.js';

const router = Router();
router.use(requireAuth);
router.get('/', getRoadmap);
router.post('/generate', validate(validateGenerate), generate);
router.patch('/items/:id/toggle', toggle);
router.post('/items/:id/quiz', quiz);
router.post('/phases/:id/verify', verify);
export default router;
