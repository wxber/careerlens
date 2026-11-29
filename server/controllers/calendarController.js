import mongoose from 'mongoose';
import { CalendarEvent } from '../models/CalendarEvent.js';
import { RoadmapItem } from '../models/RoadmapItem.js';
import { scheduleForUser } from '../services/calendarScheduler.js';
import { ApiError, ok } from '../utils/ApiError.js';

const wrap = (fn) => async (req, res, next) => { try { await fn(req, res); } catch (e) { next(e); } };
const STATUSES = ['SCHEDULED', 'COMPLETED', 'SKIPPED'];

function parseDate(v, field = 'scheduledDate') {
  const d = new Date(v);
  if (!v || Number.isNaN(d.getTime())) throw ApiError.badRequest(`Invalid ${field}.`, [{ field, message: `Invalid ${field}.` }]);
  return d;
}
function parseDuration(v) {
  const n = Number(v);
  if (!Number.isInteger(n) || n < 5 || n > 720) throw ApiError.badRequest('Duration must be 5-720 minutes.', [{ field: 'durationMinutes', message: 'Duration must be 5-720 minutes.' }]);
  return n;
}
// Always scoped by userId: another user's event looks exactly like a missing one (404)
async function findOwned(req) {
  if (!mongoose.isValidObjectId(req.params.id)) throw ApiError.notFound('Event not found.');
  const ev = await CalendarEvent.findOne({ _id: req.params.id, userId: req.user._id });
  if (!ev) throw ApiError.notFound('Event not found.');
  return ev;
}

export const list = wrap(async (req, res) => {
  const now = new Date();
  const from = req.query.from ? parseDate(req.query.from, 'from') : new Date(now.getFullYear(), now.getMonth(), 1);
  const to = req.query.to ? parseDate(req.query.to, 'to') : new Date(now.getFullYear(), now.getMonth() + 2, 1);
  if (to - from > 190 * 86400000) throw ApiError.badRequest('Date range too large (max ~6 months).');
  const events = await CalendarEvent.find({ userId: req.user._id, scheduledDate: { $gte: from, $lt: to } }).sort('scheduledDate').limit(1000).lean();
  ok(res, { events, timezone: req.user.timezone, weeklyStudyHours: req.user.weeklyStudyHours });
});

export const create = wrap(async (req, res) => {
  const b = req.body || {};
  const title = typeof b.title === 'string' ? b.title.trim() : '';
  let roadmapItemId = null;
  if (b.roadmapItemId) {
    const item = mongoose.isValidObjectId(b.roadmapItemId) ? await RoadmapItem.findById(b.roadmapItemId).lean() : null;
    if (!item || String(item.roleId) !== String(req.user.targetRoleId)) throw ApiError.notFound('Roadmap item not found.');
    roadmapItemId = item._id;
  }
  if (!roadmapItemId && !title) throw ApiError.badRequest('Title is required.', [{ field: 'title', message: 'Title is required.' }]);
  const item = roadmapItemId ? await RoadmapItem.findById(roadmapItemId).lean() : null;
  const ev = await CalendarEvent.create({
    userId: req.user._id, roadmapItemId,
    title: (title || item.title).slice(0, 200),
    notes: typeof b.notes === 'string' ? b.notes.slice(0, 2000) : '',
    scheduledDate: parseDate(b.scheduledDate),
    durationMinutes: b.durationMinutes === undefined ? (item ? Math.min(120, Math.round(item.estimatedHours * 60)) : 60) : parseDuration(b.durationMinutes),
    isCustom: !roadmapItemId,
    isPinned: true // user-created -> protected from automatic rebalancing
  });
  ok(res, { event: ev }, 'Event created', 201);
});

export const update = wrap(async (req, res) => {
  const ev = await findOwned(req);
  const b = req.body || {};
  if (b.status !== undefined) {
    if (!STATUSES.includes(b.status)) throw ApiError.badRequest('Invalid status.');
    ev.status = b.status;
  }
  if (b.notes !== undefined) ev.notes = String(b.notes).slice(0, 2000);
  if (b.title !== undefined) {
    if (!ev.isCustom) throw ApiError.badRequest('Only custom events can be renamed.');
    const t = String(b.title).trim();
    if (!t) throw ApiError.badRequest('Title is required.');
    ev.title = t.slice(0, 200);
  }
  if (b.scheduledDate !== undefined) { ev.scheduledDate = parseDate(b.scheduledDate); ev.isPinned = true; }
  if (b.durationMinutes !== undefined) { ev.durationMinutes = parseDuration(b.durationMinutes); ev.isPinned = true; }
  await ev.save();
  ok(res, { event: ev }, 'Event updated');
});

export const remove = wrap(async (req, res) => {
  const ev = await findOwned(req);
  if (!ev.isCustom) throw ApiError.badRequest('Roadmap events cannot be deleted. Mark them as skipped instead.');
  await ev.deleteOne();
  ok(res, {}, 'Event deleted');
});

export const rebalance = wrap(async (req, res) => ok(res, await scheduleForUser(req.user), 'Schedule rebalanced'));
