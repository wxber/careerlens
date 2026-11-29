import mongoose from 'mongoose';
import { User } from '../models/User.js';
import { Role } from '../models/Role.js';
import { Skill } from '../models/Skill.js';
import { RoadmapPhase } from '../models/RoadmapPhase.js';
import { RoadmapItem } from '../models/RoadmapItem.js';
import { UserProgress } from '../models/UserProgress.js';
import { CalendarEvent } from '../models/CalendarEvent.js';
import { Course } from '../models/Course.js';
import { Article } from '../models/Article.js';
import { SyncHistory } from '../models/SyncHistory.js';
import { ApiError, ok } from '../utils/ApiError.js';
import { parsePagination, pageMeta } from '../utils/pagination.js';
import { validateRole, validateSkill, validatePhase, validateItem, checkItemShape, validateCourse, validateArticle, slugify } from '../utils/adminValidators.js';
import { syncCourses } from '../services/courseSync/syncManager.js';

export const wrap = (fn) => async (req, res, next) => { try { await fn(req, res); } catch (e) { next(e); } };
const esc = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const text = (v) => (typeof v === 'string' ? v.trim() : '');
const oid = (id, what = 'id') => { if (!mongoose.isValidObjectId(id)) throw ApiError.badRequest(`Invalid ${what}.`); return id; };
function valid({ errors, value }) { if (errors.length) throw ApiError.badRequest(errors[0].message, errors); return value; }
async function mustFind(Model, id, what) { const d = await Model.findById(oid(id)); if (!d) throw ApiError.notFound(`${what} not found.`); return d; }

// ---------- dashboard ----------
export const dashboard = wrap(async (_req, res) => {
  const [users, roles, courses, articles, recentUsers, recentSync, platformCounts] = await Promise.all([
    User.countDocuments(), Role.countDocuments({ isPublished: true }), Course.countDocuments(), Article.countDocuments({ isPublished: true }),
    User.find().sort('-createdAt').limit(5).select('fullName email role createdAt').lean(),
    SyncHistory.find().sort('-startedAt').limit(5).lean(),
    Course.aggregate([{ $group: { _id: '$platform', count: { $sum: 1 } } }, { $sort: { _id: 1 } }])
  ]);
  ok(res, { kpis: { users, publishedRoles: roles, courses, publishedArticles: articles }, recentUsers, recentSync, platformCounts: platformCounts.map((p) => ({ platform: p._id, count: p.count })) });
});

// ---------- roles ----------
export const listRoles = wrap(async (req, res) => {
  const pg = parsePagination(req.query, { defaultLimit: 15 });
  const f = {};
  if (text(req.query.q)) f.$or = [{ title: new RegExp(esc(text(req.query.q)), 'i') }, { slug: new RegExp(esc(text(req.query.q)), 'i') }];
  if (req.query.published === 'true' || req.query.published === 'false') f.isPublished = req.query.published === 'true';
  const [roles, total] = await Promise.all([Role.find(f).sort('title').skip(pg.skip).limit(pg.limit).lean(), Role.countDocuments(f)]);
  ok(res, { roles, pagination: pageMeta(total, pg) });
});
export const createRole = wrap(async (req, res) => ok(res, { role: await Role.create(valid(validateRole(req.body))) }, 'Role created', 201));
export const updateRole = wrap(async (req, res) => {
  const role = await mustFind(Role, req.params.id, 'Role');
  const v = valid(validateRole(req.body, { partial: true }));
  const oldSlug = role.slug;
  role.set(v); await role.save();
  if (v.slug && v.slug !== oldSlug) await Article.updateMany({ targetRoleSlug: oldSlug }, { targetRoleSlug: v.slug });
  ok(res, { role }, 'Role updated');
});
export const deleteRole = wrap(async (req, res) => {
  const role = await mustFind(Role, req.params.id, 'Role');
  const used = await User.countDocuments({ targetRoleId: role._id });
  if (used) throw ApiError.conflict(`${used} user(s) have chosen this role. Unpublish it instead of deleting it.`);
  const itemIds = await RoadmapItem.find({ roleId: role._id }).distinct('_id');
  await CalendarEvent.deleteMany({ roadmapItemId: { $in: itemIds } });
  await RoadmapItem.deleteMany({ roleId: role._id });
  await RoadmapPhase.deleteMany({ roleId: role._id });
  await UserProgress.updateMany({ roleId: role._id }, { roleId: null, completedItemIds: [], phaseGates: [] });
  await role.deleteOne();
  ok(res, {}, 'Role deleted');
});

// ---------- skills ----------
export const listSkills = wrap(async (req, res) => {
  const pg = parsePagination(req.query, { defaultLimit: 25, maxLimit: 200 });
  const f = {};
  if (text(req.query.q)) f.$or = [{ name: new RegExp(esc(text(req.query.q)), 'i') }, { slug: new RegExp(esc(text(req.query.q)), 'i') }];
  if (text(req.query.category)) f.category = text(req.query.category);
  const [skills, total] = await Promise.all([Skill.find(f).sort('category name').skip(pg.skip).limit(pg.limit).lean(), Skill.countDocuments(f)]);
  ok(res, { skills, pagination: pageMeta(total, pg) });
});
export const createSkill = wrap(async (req, res) => ok(res, { skill: await Skill.create(valid(validateSkill(req.body))) }, 'Skill created', 201));
export const updateSkill = wrap(async (req, res) => {
  const skill = await mustFind(Skill, req.params.id, 'Skill');
  const v = valid(validateSkill(req.body, { partial: true }));
  const oldSlug = skill.slug;
  skill.set(v); await skill.save();
  if (v.slug && v.slug !== oldSlug) { // keep course tags consistent with the canonical slug
    await Course.updateMany({ matchedSkillTags: oldSlug }, { $addToSet: { matchedSkillTags: v.slug } });
    await Course.updateMany({ matchedSkillTags: oldSlug }, { $pull: { matchedSkillTags: oldSlug } });
  }
  ok(res, { skill }, 'Skill updated');
});
export const deleteSkill = wrap(async (req, res) => {
  const skill = await mustFind(Skill, req.params.id, 'Skill');
  const [items, users] = await Promise.all([RoadmapItem.countDocuments({ skillId: skill._id }), User.countDocuments({ 'skills.skillId': skill._id })]);
  if ((items || users) && req.query.force !== 'true')
    throw new ApiError(409, `This skill is used by ${items} roadmap task(s) and ${users} user profile(s). Confirm to remove it from them.`, [{ code: 'IN_USE', items, users }]);
  if (items) await RoadmapItem.updateMany({ skillId: skill._id }, { skillId: null });
  if (users) await User.updateMany({ 'skills.skillId': skill._id }, { $pull: { skills: { skillId: skill._id } } });
  await Course.updateMany({ matchedSkillTags: skill.slug }, { $pull: { matchedSkillTags: skill.slug } });
  await skill.deleteOne();
  ok(res, { detachedItems: items, detachedUsers: users }, 'Skill deleted');
});

// ---------- roadmap builder ----------
export const getRoadmap = wrap(async (req, res) => {
  const role = await mustFind(Role, req.params.roleId, 'Role');
  const [phases, items] = await Promise.all([RoadmapPhase.find({ roleId: role._id }).sort('phaseNumber').lean(), RoadmapItem.find({ roleId: role._id }).populate('skillId', 'slug name').sort('orderIndex').lean()]);
  ok(res, { role: { _id: role._id, title: role.title, slug: role.slug }, phases: phases.map((p) => ({ ...p, items: items.filter((i) => String(i.phaseId) === String(p._id)) })) });
});
export const createPhase = wrap(async (req, res) => {
  const role = await mustFind(Role, req.body?.roleId, 'Role');
  const n = Number(req.body?.phaseNumber);
  if (!Number.isInteger(n) || n < 1 || n > 4) throw ApiError.badRequest('Phase number must be 1-4.');
  ok(res, { phase: await RoadmapPhase.create({ ...valid(validatePhase(req.body)), roleId: role._id, phaseNumber: n }) }, 'Phase created', 201);
});
export const updatePhase = wrap(async (req, res) => {
  const phase = await mustFind(RoadmapPhase, req.params.id, 'Phase');
  phase.set(valid(validatePhase(req.body, { partial: true }))); await phase.save();
  ok(res, { phase }, 'Phase updated');
});
async function checkSkill(skillId) { if (skillId && !(await Skill.exists({ _id: skillId }))) throw ApiError.badRequest('Selected skill does not exist.', [{ field: 'skillId', message: 'Selected skill does not exist.' }]); }
export const createItem = wrap(async (req, res) => {
  const phase = await mustFind(RoadmapPhase, req.body?.phaseId, 'Phase');
  const v = valid(validateItem(req.body));
  const errs = checkItemShape(v); if (errs.length) throw ApiError.badRequest(errs[0].message, errs);
  await checkSkill(v.skillId);
  if (v.orderIndex === undefined) v.orderIndex = await RoadmapItem.countDocuments({ phaseId: phase._id });
  ok(res, { item: await RoadmapItem.create({ ...v, phaseId: phase._id, roleId: phase.roleId }) }, 'Task created', 201); // roleId always derived from the phase
});
export const updateItem = wrap(async (req, res) => {
  const item = await mustFind(RoadmapItem, req.params.id, 'Task');
  const v = valid(validateItem(req.body, { partial: true }));
  item.set(v);
  const errs = checkItemShape(item); if (errs.length) throw ApiError.badRequest(errs[0].message, errs);
  await checkSkill(v.skillId);
  await item.save();
  ok(res, { item }, 'Task updated');
});
export const deleteItem = wrap(async (req, res) => {
  const item = await mustFind(RoadmapItem, req.params.id, 'Task');
  // protect user data: drop the task from every user's progress and remove its automatic calendar blocks
  await UserProgress.updateMany({ completedItemIds: item._id }, { $pull: { completedItemIds: item._id } });
  await CalendarEvent.deleteMany({ roadmapItemId: item._id });
  await item.deleteOne();
  ok(res, {}, 'Task deleted');
});
export const reorderItems = wrap(async (req, res) => {
  const phase = await mustFind(RoadmapPhase, req.params.id, 'Phase');
  const ids = Array.isArray(req.body?.orderedIds) ? req.body.orderedIds.map(String) : [];
  const current = (await RoadmapItem.find({ phaseId: phase._id }).select('_id').lean()).map((i) => String(i._id));
  if (ids.length !== current.length || new Set(ids).size !== ids.length || !ids.every((i) => current.includes(i))) throw ApiError.badRequest('orderedIds must list every task of this phase exactly once.');
  await RoadmapItem.bulkWrite(ids.map((id, idx) => ({ updateOne: { filter: { _id: id }, update: { orderIndex: idx } } })));
  ok(res, {}, 'Order saved');
});

// ---------- courses ----------
export const listCourses = wrap(async (req, res) => {
  const pg = parsePagination(req.query, { defaultLimit: 15 });
  const q = req.query, f = {};
  if (text(q.q)) f.$or = [{ title: new RegExp(esc(text(q.q)), 'i') }, { instructorOrPartner: new RegExp(esc(text(q.q)), 'i') }];
  if (text(q.platform)) f.platform = text(q.platform).toUpperCase();
  if (text(q.difficulty)) f.difficulty = text(q.difficulty).toUpperCase();
  if (q.free === 'true') f.isFree = true;
  if (q.featured === 'true') f.isFeatured = true;
  const [courses, total] = await Promise.all([Course.find(f).sort('-updatedAt').skip(pg.skip).limit(pg.limit).lean(), Course.countDocuments(f)]);
  ok(res, { courses, pagination: pageMeta(total, pg) });
});
export const createCourse = wrap(async (req, res) => ok(res, { course: await Course.create({ ...valid(validateCourse(req.body)), dataSource: 'MANUAL' }) }, 'Course created', 201));
export const updateCourse = wrap(async (req, res) => {
  const course = await mustFind(Course, req.params.id, 'Course');
  const v = valid(validateCourse(req.body, { partial: true }));
  course.set(v);
  if (Object.keys(v).some((k) => k !== 'isFeatured')) course.dataSource = 'MANUAL'; // manual edits are protected from sync overwrites
  await course.save();
  ok(res, { course }, 'Course updated');
});
export const deleteCourse = wrap(async (req, res) => { await (await mustFind(Course, req.params.id, 'Course')).deleteOne(); ok(res, {}, 'Course deleted'); });
export const runSync = wrap(async (req, res) => {
  const platform = text(req.body?.platform).toUpperCase() || 'ALL';
  const skillSlugs = Array.isArray(req.body?.skills) ? req.body.skills.filter((s) => typeof s === 'string').slice(0, 30) : undefined;
  ok(res, await syncCourses({ platform, skillSlugs }), 'Synchronization finished');
});
export const syncHistory = wrap(async (req, res) => {
  const pg = parsePagination(req.query, { defaultLimit: 10 });
  const [history, total] = await Promise.all([SyncHistory.find().sort('-startedAt').skip(pg.skip).limit(pg.limit).lean(), SyncHistory.countDocuments()]);
  ok(res, { history, pagination: pageMeta(total, pg) });
});

// ---------- articles ----------
export const listArticles = wrap(async (req, res) => {
  const pg = parsePagination(req.query, { defaultLimit: 15 });
  const f = {};
  if (text(req.query.q)) f.title = new RegExp(esc(text(req.query.q)), 'i');
  if (['READ', 'SKIM', 'SKIP'].includes(text(req.query.verdict).toUpperCase())) f.verdict = text(req.query.verdict).toUpperCase();
  if (req.query.published === 'true' || req.query.published === 'false') f.isPublished = req.query.published === 'true';
  const [articles, total] = await Promise.all([Article.find(f).sort('-createdAt').skip(pg.skip).limit(pg.limit).lean(), Article.countDocuments(f)]);
  ok(res, { articles, pagination: pageMeta(total, pg) });
});
export const createArticle = wrap(async (req, res) => ok(res, { article: await Article.create(valid(validateArticle(req.body))) }, 'Article created', 201));
export const updateArticle = wrap(async (req, res) => {
  const a = await mustFind(Article, req.params.id, 'Article');
  a.set(valid(validateArticle(req.body, { partial: true }))); await a.save();
  ok(res, { article: a }, 'Article updated');
});
export const deleteArticle = wrap(async (req, res) => {
  const a = await mustFind(Article, req.params.id, 'Article');
  await User.updateMany({ savedArticles: a._id }, { $pull: { savedArticles: a._id } });
  await a.deleteOne();
  ok(res, {}, 'Article deleted');
});

// ---------- users ----------
export const listUsers = wrap(async (req, res) => {
  const pg = parsePagination(req.query, { defaultLimit: 15 });
  const f = {};
  if (text(req.query.q)) f.$or = [{ fullName: new RegExp(esc(text(req.query.q)), 'i') }, { email: new RegExp(esc(text(req.query.q)), 'i') }];
  if (['USER', 'ADMIN'].includes(req.query.role)) f.role = req.query.role;
  if (req.query.status === 'active') f.isActive = true; else if (req.query.status === 'suspended') f.isActive = false;
  const [users, total] = await Promise.all([User.find(f).populate('targetRoleId', 'title slug').sort('-createdAt').skip(pg.skip).limit(pg.limit).lean(), User.countDocuments(f)]);
  const progress = await UserProgress.find({ userId: { $in: users.map((u) => u._id) } }).select('userId completedItemIds').lean();
  const roleIds = [...new Set(users.map((u) => u.targetRoleId?._id).filter(Boolean).map(String))].map((id) => new mongoose.Types.ObjectId(id));
  const totals = roleIds.length ? await RoadmapItem.aggregate([{ $match: { roleId: { $in: roleIds } } }, { $group: { _id: '$roleId', n: { $sum: 1 } } }]) : [];
  const totalBy = new Map(totals.map((t) => [String(t._id), t.n]));
  const doneBy = new Map(progress.map((p) => [String(p.userId), p.completedItemIds.length]));
  ok(res, {
    users: users.map(({ passwordHash, __v, ...u }) => {
      const n = totalBy.get(String(u.targetRoleId?._id)) || 0;
      return { ...u, roadmapCompletionPct: n ? Math.min(100, Math.round(((doneBy.get(String(u._id)) || 0) / n) * 100)) : 0 };
    }),
    pagination: pageMeta(total, pg)
  });
});

async function otherActiveAdmins(target) { return User.countDocuments({ role: 'ADMIN', isActive: true, _id: { $ne: target._id } }); }

export const updateUser = wrap(async (req, res) => {
  const target = await mustFind(User, req.params.id, 'User');
  const b = req.body || {};
  const self = String(target._id) === String(req.user._id);
  if (b.role !== undefined && !['USER', 'ADMIN'].includes(b.role)) throw ApiError.badRequest('Role must be USER or ADMIN.');
  if (b.isActive !== undefined && typeof b.isActive !== 'boolean') throw ApiError.badRequest('isActive must be true or false.');
  const demoting = b.role === 'USER' && target.role === 'ADMIN';
  const suspending = b.isActive === false && target.isActive;
  if (self && (demoting || suspending)) throw ApiError.badRequest('You cannot demote or suspend your own account. Ask another administrator.');
  if (target.role === 'ADMIN' && (demoting || suspending) && (await otherActiveAdmins(target)) === 0)
    throw ApiError.conflict('This is the last active administrator and cannot be demoted or suspended.');
  if (b.role !== undefined) target.role = b.role;
  if (b.isActive !== undefined) target.isActive = b.isActive;
  await target.save();
  if (b.resetProgress === true) {
    await UserProgress.updateOne({ userId: target._id }, { completedItemIds: [], phaseGates: [] }, { upsert: true });
    await CalendarEvent.deleteMany({ userId: target._id, isCustom: false, status: 'SCHEDULED', isPinned: false });
  }
  ok(res, { user: target.toSafeJSON() }, 'User updated');
});

export const deleteUser = wrap(async (req, res) => {
  const target = await mustFind(User, req.params.id, 'User');
  if (String(target._id) === String(req.user._id)) throw ApiError.badRequest('You cannot delete your own account.');
  if (target.role === 'ADMIN' && target.isActive && (await otherActiveAdmins(target)) === 0) throw ApiError.conflict('This is the last active administrator and cannot be deleted.');
  await Promise.all([UserProgress.deleteMany({ userId: target._id }), CalendarEvent.deleteMany({ userId: target._id })]);
  await target.deleteOne();
  ok(res, {}, 'User deleted');
});
