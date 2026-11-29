import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { adminOnly } from '../middleware/adminOnly.js';
import * as c from '../controllers/adminController.js';

const router = Router();
router.use(requireAuth, adminOnly); // every admin route: authenticated + role ADMIN (role is read from the database)

router.get('/dashboard', c.dashboard);

router.get('/roles', c.listRoles);
router.post('/roles', c.createRole);
router.patch('/roles/:id', c.updateRole);
router.delete('/roles/:id', c.deleteRole);

router.get('/skills', c.listSkills);
router.post('/skills', c.createSkill);
router.patch('/skills/:id', c.updateSkill);
router.delete('/skills/:id', c.deleteSkill);

router.get('/roadmaps/:roleId', c.getRoadmap);
router.post('/roadmaps/phases', c.createPhase);
router.patch('/roadmaps/phases/:id', c.updatePhase);
router.post('/roadmaps/phases/:id/reorder', c.reorderItems);
router.post('/roadmaps/items', c.createItem);
router.patch('/roadmaps/items/:id', c.updateItem);
router.delete('/roadmaps/items/:id', c.deleteItem);

router.get('/courses', c.listCourses);
router.post('/courses', c.createCourse);
router.post('/courses/sync', c.runSync);
router.patch('/courses/:id', c.updateCourse);
router.delete('/courses/:id', c.deleteCourse);

router.get('/articles', c.listArticles);
router.post('/articles', c.createArticle);
router.patch('/articles/:id', c.updateArticle);
router.delete('/articles/:id', c.deleteArticle);

router.get('/users', c.listUsers);
router.patch('/users/:id', c.updateUser);
router.delete('/users/:id', c.deleteUser);

router.get('/sync-history', c.syncHistory);
export default router;
