import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { list, create, update, remove, rebalance } from '../controllers/calendarController.js';

const router = Router();
router.use(requireAuth);
router.get('/events', list);
router.post('/events', create);
router.patch('/events/:id', update);
router.delete('/events/:id', remove);
router.post('/rebalance', rebalance);
export default router;
