import { CalendarEvent } from '../models/CalendarEvent.js';
import { RoadmapItem } from '../models/RoadmapItem.js';
import { RoadmapPhase } from '../models/RoadmapPhase.js';
import { UserProgress } from '../models/UserProgress.js';
import { localParts, zonedToUtc, dayKey, weekKey, addLocalDays } from '../utils/tz.js';

const START_HOUR = 18;       // default study slot start (user's local time)
const LAST_START_HOUR = 21;  // do not start a block later than this
const MAX_BLOCK = 120;       // minutes per calendar block
const MIN_BLOCK = 15;

// Study days (0=Sun) chosen from the weekly hour budget
export const studyDaysFor = (hours) => (hours <= 6 ? [1, 3, 6] : hours <= 12 ? [1, 2, 3, 4, 5] : [1, 2, 3, 4, 5, 6]);

/**
 * Pure planner. Places remaining roadmap work into study slots without exceeding the weekly budget
 * or the per-day cap, and without overlapping `existing` events (which are never modified).
 * items: [{ _id, title, estimatedHours }] in roadmap order
 * existing: [{ scheduledDate, durationMinutes }] events that already occupy time
 */
export function planSchedule({ items, existing = [], weeklyStudyHours = 10, timezone = 'UTC', from = new Date(), maxWeeks = 26, maxEvents = 150 }) {
  const weeklyBudget = Math.round(weeklyStudyHours * 60);
  const days = studyDaysFor(weeklyStudyHours);
  const dailyCap = Math.max(30, Math.ceil(weeklyBudget / days.length / 15) * 15);

  const dayUsed = new Map();   // dayKey -> { minutes, endMs }
  const weekUsed = new Map();  // weekKey -> minutes
  for (const e of existing) {
    const d = new Date(e.scheduledDate);
    const dk = dayKey(d, timezone), wk = weekKey(d, timezone);
    const cur = dayUsed.get(dk) || { minutes: 0, endMs: 0 };
    cur.minutes += e.durationMinutes;
    cur.endMs = Math.max(cur.endMs, d.getTime() + e.durationMinutes * 60000);
    dayUsed.set(dk, cur);
    weekUsed.set(wk, (weekUsed.get(wk) || 0) + e.durationMinutes);
  }

  const queue = items
    .map((it) => ({ item: it, remaining: Math.max(MIN_BLOCK, Math.round(it.estimatedHours * 60)) }))
    .filter((q) => q.remaining > 0);
  const out = [];
  const today = localParts(from, timezone);

  for (let offset = 0; offset < maxWeeks * 7 && queue.length && out.length < maxEvents; offset++) {
    const day = addLocalDays(today, offset);
    if (!days.includes(day.dow)) continue;
    const dk = `${day.y}-${String(day.m).padStart(2, '0')}-${String(day.d).padStart(2, '0')}`;
    const wk = weekKey(zonedToUtc(day.y, day.m, day.d, 12, 0, timezone), timezone);
    const used = dayUsed.get(dk) || { minutes: 0, endMs: 0 };
    let free = Math.min(dailyCap - used.minutes, weeklyBudget - (weekUsed.get(wk) || 0));
    let cursor = Math.max(zonedToUtc(day.y, day.m, day.d, START_HOUR, 0, timezone).getTime(), used.endMs);
    if (offset === 0) cursor = Math.max(cursor, Math.ceil(from.getTime() / 900000) * 900000);

    while (free >= MIN_BLOCK && queue.length && out.length < maxEvents) {
      if (localParts(new Date(cursor), timezone).h > LAST_START_HOUR) break;
      const q = queue[0];
      const take = Math.min(q.remaining, free, MAX_BLOCK);
      out.push({ roadmapItemId: q.item._id, baseTitle: q.item.title, scheduledDate: new Date(cursor), durationMinutes: take });
      q.remaining -= take; free -= take; cursor += take * 60000;
      used.minutes += take;
      weekUsed.set(wk, (weekUsed.get(wk) || 0) + take);
      if (q.remaining < MIN_BLOCK) queue.shift();
    }
    dayUsed.set(dk, { minutes: used.minutes, endMs: cursor });
  }

  // "(1/3)" part labels for items split across several blocks
  const counts = new Map();
  out.forEach((e) => counts.set(String(e.roadmapItemId), (counts.get(String(e.roadmapItemId)) || 0) + 1));
  const seen = new Map();
  return out.map(({ baseTitle, ...e }) => {
    const id = String(e.roadmapItemId), total = counts.get(id);
    const n = (seen.get(id) || 0) + 1; seen.set(id, n);
    return { ...e, title: total > 1 ? `${baseTitle} (${n}/${total})` : baseTitle };
  });
}

/**
 * Builds/refreshes the auto-generated part of a user's calendar.
 * Only SCHEDULED, non-pinned, non-custom roadmap events are replaced. Pinned (manually moved/added),
 * custom, completed and skipped events are never touched.
 */
export async function scheduleForUser(user) {
  if (!user.targetRoleId) return { created: 0, removed: 0 };
  const now = new Date();

  const removedRes = await CalendarEvent.deleteMany({
    userId: user._id, status: 'SCHEDULED', isPinned: false, isCustom: false, roadmapItemId: { $ne: null }
  });

  const [phases, items, progress] = await Promise.all([
    RoadmapPhase.find({ roleId: user.targetRoleId }).sort('phaseNumber').lean(),
    RoadmapItem.find({ roleId: user.targetRoleId }).lean(),
    UserProgress.findOne({ userId: user._id }).lean()
  ]);
  const phaseOrder = new Map(phases.map((p) => [String(p._id), p.phaseNumber]));
  const done = new Set((progress?.completedItemIds || []).map(String));
  const ordered = items
    .filter((i) => phaseOrder.has(String(i.phaseId)) && !done.has(String(i._id)))
    .sort((a, b) => phaseOrder.get(String(a.phaseId)) - phaseOrder.get(String(b.phaseId)) || a.orderIndex - b.orderIndex);

  const existing = await CalendarEvent.find({
    userId: user._id, status: { $ne: 'SKIPPED' }, scheduledDate: { $gte: new Date(now.getTime() - 8 * 86400000) }
  }).lean();
  const covered = new Set(existing.filter((e) => e.roadmapItemId).map((e) => String(e.roadmapItemId)));
  const todo = ordered.filter((i) => !covered.has(String(i._id)));

  const planned = planSchedule({
    items: todo, existing, weeklyStudyHours: user.weeklyStudyHours, timezone: user.timezone || 'UTC', from: now
  });
  if (planned.length) {
    await CalendarEvent.insertMany(planned.map((e) => ({ ...e, userId: user._id, isCustom: false, isPinned: false, status: 'SCHEDULED' })));
  }
  return { created: planned.length, removed: removedRes.deletedCount, keptManual: existing.filter((e) => e.isPinned || e.isCustom).length };
}
