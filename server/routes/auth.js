import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { register, login, logout, me, demoLogin, authConfig } from '../controllers/authController.js';
import { validate } from '../middleware/validate.js';
import { requireAuth } from '../middleware/auth.js';
import { validateRegister, validateLogin } from '../utils/validators.js';
import { env } from '../config/env.js';

const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: env.isTest ? 10000 : 30,
  standardHeaders: true, legacyHeaders: false,
  message: { success: false, message: 'Too many attempts. Please try again later.', errors: [] }
});

const router = Router();
router.post('/register', limiter, validate(validateRegister), register);
router.post('/login', limiter, validate(validateLogin), login);
router.post('/demo', limiter, demoLogin);
router.post('/logout', logout);
router.get('/config', authConfig);
router.get('/me', requireAuth, me);

export default router;
