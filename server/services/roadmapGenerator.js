import axios from 'axios';
import { Role } from '../models/Role.js';
import { Skill } from '../models/Skill.js';
import { RoadmapPhase } from '../models/RoadmapPhase.js';
import { RoadmapItem } from '../models/RoadmapItem.js';
import { UserProgress } from '../models/UserProgress.js';
import { CalendarEvent } from '../models/CalendarEvent.js';
import { User } from '../models/User.js';
import { ApiError } from '../utils/ApiError.js';
import { scheduleForUser } from './calendarScheduler.js';
import { getRecommendations } from './recommendations.js';

export const RANK = { NONE: 0, BEGINNER: 1, INTERMEDIATE: 2, ADVANCED: 3 };
export const QUIZ_PASS_PCT = 70;
const GITHUB_RE = /^https:\/\/github\.com\/([A-Za-z0-9](?:[A-Za-z0-9-]{0,38}))\/([A-Za-z0-9._-]{1,100})\/?$/;

// ---------- pure logic (unit tested) ----------
export function gradeQuiz(questions, answers) {
  if (!Array.isArray(answers) || answers.length !== questions.length || answers.some((a) => !Number.isInteger(a)))
    throw ApiError.badRequest('Answer every question.');
  const results = questions.map((q, i) => answers[i] === q.correctIndex);
  const score = results.filter(Boolean).length;
  const percent = questions.length ? Math.round((score / questions.length) * 100) : 0;
  return { score, total: questions.length, percent, passed: percent >= QUIZ_PASS_PCT, results };
}

export function evaluatePhase({ items, completed, thresholdPct }) {
  const total = items.length;
  const done = items.filter((i) => completed.has(String(i._id))).length;
  const pct = total ? Math.round((done / total) * 100) : 0;
  const checks = items.filter((i) => i.itemType === 'CHECK');
  const checksPassed = checks.every((i) => completed.has(String(i._id)));
  return { total, done, pct, checksPassed, meetsThreshold: pct >= thresholdPct, eligible: pct >= thresholdPct && checksPassed };
}

export function parseGithubRepo(url) {
  const m = GITHUB_RE.exec((url || '').trim());
  return m ? { owner: m[1], repo: m[2].replace(/\.git$/, '') } : null;
}

// Verifies the repo exists and is public through GitHub's documented REST API
export async function checkGithubRepoPublic(url) {
  const parsed = parseGithubRepo(url);
  if (!parsed) throw ApiError.badRequest('Enter a valid GitHub repository URL (https://github.com/owner/repo).');
  try {
    const { data } = await axios.get(`https://api.github.com/repos/${parsed.owner}/${parsed.repo}`, {
      timeout: 6000, headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'CareerLens' }
    });
    if (data.private) throw ApiError.badRequest('This repository is private. Make it public to verify.');
    return true;
  } catch (err) {
    if (err instanceof ApiError) throw err;
    if (err.response?.status === 404) throw ApiError.badRequest('Repository not found or not public.');
    throw new ApiError(503, 'Could not reach GitHub to verify the repository. Try again later.');
  }
}

// ---------- data loading ----------
async function structureFor(roleId) {
  const [phases, items] = await Promise.all([
    RoadmapPhase.find({ roleId }).sort('phaseNumber').lean(),
    RoadmapItem.find({ roleId }).populate('skillId', 'slug name category').sort('orderIndex').lean()
  ]);
  return { phases, items };
}

async function ensureProgress(user) {
  let progress = await UserProgress.findOne({ userId: user._id });
  if (!progress) progress = await UserProgress.create({ userId: user._id, roleId: user.targetRoleId });
  return progress;
}

// Keep gates consistent: phase N is unlocked only when phase N-1 is passed; a passed phase that no
// longer meets its conditions (e.g. a task was un-checked) is revoked.
function syncGates(progress, phases, items) {
  const completed = new Set(progress.completedItemIds.map(String));
  const byId = new Map(progress.phaseGates.map((g) => [String(g.phaseId), g]));
  const gates = [];
  let prevPassed = true;
  for (const phase of phases) {
    const old = byId.get(String(phase._id));
    const gate = {
      phaseId: phase._id, githubRepoUrl: old?.githubRepoUrl || '',
      isUnlocked: prevPassed, isPassed: !!old?.isPassed, passedAt: old?.passedAt || null
    };
    const ev = evaluatePhase({ items: items.filter((i) => String(i.phaseId) === String(phase._id)), completed, thresholdPct: phase.unlockThresholdPct });
    if (gate.isPassed && (!gate.isUnlocked || !ev.eligible)) { gate.isPassed = false; gate.passedAt = null; }
    gates.push(gate);
    prevPassed = gate.isPassed;
  }
  progress.phaseGates = gates;
}

export async function buildRoadmapView(user, { withGaps = true } = {}) {
  if (!user.targetRoleId) return { role: null, phases: [], totalProgress: { items: 0, done: 0, percent: 0, hoursRemaining: 0 }, gaps: [] };
  const [role, { phases, items }, progress] = await Promise.all([
    Role.findById(user.targetRoleId).lean(), structureFor(user.targetRoleId), ensureProgress(user)
  ]);
  const completed = new Set(progress.completedItemIds.map(String));
  const gateById = new Map(progress.phaseGates.map((g) => [String(g.phaseId), g]));

  const phaseViews = phases.map((p) => {
    const pItems = items.filter((i) => String(i.phaseId) === String(p._id));
    const ev = evaluatePhase({ items: pItems, completed, thresholdPct: p.unlockThresholdPct });
    const gate = gateById.get(String(p._id)) || { isUnlocked: p.phaseNumber === 1, isPassed: false, githubRepoUrl: '' };
    return {
      id: p._id, phaseNumber: p.phaseNumber, title: p.title, description: p.description,
      unlockThresholdPct: p.unlockThresholdPct, requiresGithubRepo: p.requiresGithubRepo,
      progress: { done: ev.done, total: ev.total, percent: ev.pct, checksPassed: ev.checksPassed, eligibleToPass: ev.eligible },
      gate: { isUnlocked: gate.isUnlocked, isPassed: gate.isPassed, githubRepoUrl: gate.githubRepoUrl || '', passedAt: gate.passedAt || null },
      items: pItems.map((i) => ({
        id: i._id, title: i.title, itemType: i.itemType, skill: i.skillId || null,
        primaryResourceName: i.primaryResourceName, primaryResourceUrl: i.primaryResourceUrl,
        estimatedHours: i.estimatedHours, orderIndex: i.orderIndex, projectBrief: i.projectBrief,
        quizQuestionCount: i.quizQuestions?.length || 0,
        // correct answers are NEVER sent to the client
        quizQuestions: (i.quizQuestions || []).map((q) => ({ question: q.question, options: q.options })),
        completed: completed.has(String(i._id))
      }))
    };
  });

  const done = items.filter((i) => completed.has(String(i._id))).length;
  const hoursRemaining = Math.round(items.filter((i) => !completed.has(String(i._id))).reduce((s, i) => s + i.estimatedHours, 0) * 10) / 10;
  const view = {
    role: { id: role._id, slug: role.slug, title: role.title },
    phases: phaseViews,
    totalProgress: { items: items.length, done, percent: items.length ? Math.round((done / items.length) * 100) : 0, hoursRemaining }
  };

  if (withGaps) {
    const prof = new Map(user.skills.map((s) => [String(s.skillId), s.proficiency]));
    const bySkill = new Map();
    for (const i of items) {
      if (!i.skillId) continue;
      const k = String(i.skillId._id);
      const e = bySkill.get(k) || { skill: i.skillId, remainingItems: 0, remainingHours: 0, total: 0 };
      e.total++;
      if (!completed.has(String(i._id))) { e.remainingItems++; e.remainingHours += i.estimatedHours; }
      bySkill.set(k, e);
    }
    view.gaps = [...bySkill.values()]
      .map((e) => ({ ...e, level: prof.get(String(e.skill._id)) || 'NONE', remainingHours: Math.round(e.remainingHours * 10) / 10 }))
      .filter((e) => RANK[e.level] < RANK.INTERMEDIATE && e.remainingItems > 0)
      .sort((a, b) => b.remainingHours - a.remainingHours);
  }
  return view;
}

// ---------- operations ----------
export async function generateRoadmap(user, input) {
  const role = await Role.findOne({ slug: input.roleSlug, isPublished: true });
  if (!role) throw ApiError.notFound('Career role not found.');

  const slugs = [...new Set(input.skills.map((s) => s.skillSlug))];
  const skillDocs = await Skill.find({ slug: { $in: slugs } }).lean();
  const unknown = slugs.filter((s) => !skillDocs.some((d) => d.slug === s));
  if (unknown.length) throw ApiError.badRequest(`Unknown skills: ${unknown.join(', ')}`);
  const idBySlug = new Map(skillDocs.map((d) => [d.slug, d._id]));

  user.targetRoleId = role._id;
  user.region = input.region;
  user.weeklyStudyHours = input.weeklyStudyHours;
  if (input.timezone) user.timezone = input.timezone;
  user.skills = input.skills.map((s) => ({ skillId: idBySlug.get(s.skillSlug), proficiency: s.proficiency }));
  await user.save();

  const { phases, items } = await structureFor(role._id);
  const progress = await ensureProgress(user);
  const changedRole = String(progress.roleId || '') !== String(role._id);
  if (changedRole) { progress.roleId = role._id; progress.completedItemIds = []; progress.phaseGates = []; }

  // Known skills (Intermediate+) auto-complete LEARN/PRACTICE tasks. CHECK and BUILD must always be demonstrated.
  const done = new Set(progress.completedItemIds.map(String));
  let autoCompleted = 0;
  for (const i of items) {
    const level = user.skills.find((s) => String(s.skillId) === String(i.skillId?._id))?.proficiency;
    if (level && RANK[level] >= RANK.INTERMEDIATE && ['LEARN', 'PRACTICE'].includes(i.itemType) && !done.has(String(i._id))) {
      done.add(String(i._id)); autoCompleted++;
    }
  }
  progress.completedItemIds = [...done];
  syncGates(progress, phases, items);
  await progress.save();

  const schedule = await scheduleForUser(user);
  const view = await buildRoadmapView(user);
  const recommendations = await getRecommendations({
    role, gaps: view.gaps, weeklyStudyHours: user.weeklyStudyHours, remainingHours: view.totalProgress.hoursRemaining
  });
  return { ...view, autoCompleted, schedule, recommendations, preservedProgress: !changedRole };
}

async function loadOwnedItem(user, itemId) {
  const item = await RoadmapItem.findById(itemId);
  if (!item || String(item.roleId) !== String(user.targetRoleId)) throw ApiError.notFound('Roadmap item not found.');
  return item;
}

async function requireUnlocked(progress, item) {
  const phases = await RoadmapPhase.find({ roleId: item.roleId }).sort('phaseNumber').lean();
  const items = await RoadmapItem.find({ roleId: item.roleId }).lean();
  syncGates(progress, phases, items);
  const gate = progress.phaseGates.find((g) => String(g.phaseId) === String(item.phaseId));
  if (!gate?.isUnlocked) throw ApiError.forbidden('Complete the previous phase to unlock this task.');
  return { phases, items };
}

async function setItemDone(user, progress, item, done) {
  const id = String(item._id);
  const set = new Set(progress.completedItemIds.map(String));
  done ? set.add(id) : set.delete(id);
  progress.completedItemIds = [...set];
  const phases = await RoadmapPhase.find({ roleId: item.roleId }).sort('phaseNumber').lean();
  const items = await RoadmapItem.find({ roleId: item.roleId }).lean();
  syncGates(progress, phases, items);
  await progress.save();
  // keep the calendar in sync
  if (done) await CalendarEvent.updateMany({ userId: user._id, roadmapItemId: item._id, status: 'SCHEDULED' }, { status: 'COMPLETED' });
  else await CalendarEvent.updateMany({ userId: user._id, roadmapItemId: item._id, status: 'COMPLETED', scheduledDate: { $gte: new Date() } }, { status: 'SCHEDULED' });
}

export async function toggleItem(user, itemId) {
  const item = await loadOwnedItem(user, itemId);
  const progress = await ensureProgress(user);
  await requireUnlocked(progress, item);
  const isDone = progress.completedItemIds.some((x) => String(x) === String(item._id));
  if (!isDone && item.itemType === 'CHECK') throw ApiError.badRequest('Pass the quiz to complete this check.');
  await setItemDone(user, progress, item, !isDone);
  const view = await buildRoadmapView(user, { withGaps: false });
  return { itemId: item._id, completed: !isDone, phases: view.phases.map(({ id, progress: p, gate }) => ({ id, progress: p, gate })), totalProgress: view.totalProgress };
}

export async function submitQuiz(user, itemId, answers) {
  const item = await loadOwnedItem(user, itemId);
  if (item.itemType !== 'CHECK' || !item.quizQuestions.length) throw ApiError.badRequest('This task has no quiz.');
  const progress = await ensureProgress(user);
  await requireUnlocked(progress, item);
  const grade = gradeQuiz(item.quizQuestions, answers);
  if (grade.passed) await setItemDone(user, progress, item, true);
  const view = await buildRoadmapView(user, { withGaps: false });
  return { ...grade, passMark: QUIZ_PASS_PCT, totalProgress: view.totalProgress };
}

export async function verifyPhase(user, phaseId, githubRepoUrl, deps = { checkRepo: checkGithubRepoPublic }) {
  const phase = await RoadmapPhase.findById(phaseId);
  if (!phase || String(phase.roleId) !== String(user.targetRoleId)) throw ApiError.notFound('Phase not found.');
  const progress = await ensureProgress(user);
  const items = await RoadmapItem.find({ roleId: phase.roleId }).lean();
  const phases = await RoadmapPhase.find({ roleId: phase.roleId }).sort('phaseNumber').lean();
  syncGates(progress, phases, items);
  const gate = progress.phaseGates.find((g) => String(g.phaseId) === String(phase._id));
  if (!gate.isUnlocked) throw ApiError.forbidden('This phase is still locked.');

  // every condition is re-checked on the server; nothing from the client is trusted
  const ev = evaluatePhase({ items: items.filter((i) => String(i.phaseId) === String(phase._id)), completed: new Set(progress.completedItemIds.map(String)), thresholdPct: phase.unlockThresholdPct });
  const problems = [];
  if (!ev.meetsThreshold) problems.push(`Complete at least ${phase.unlockThresholdPct}% of tasks (currently ${ev.pct}%).`);
  if (!ev.checksPassed) problems.push('Pass every knowledge check in this phase.');
  if (problems.length) throw ApiError.badRequest(problems[0], problems.map((message) => ({ message })));

  if (phase.requiresGithubRepo) {
    await deps.checkRepo(githubRepoUrl);
    gate.githubRepoUrl = githubRepoUrl.trim();
  }
  gate.isPassed = true; gate.passedAt = new Date();
  syncGates(progress, phases, items);
  progress.markModified('phaseGates');
  await progress.save();
  const view = await buildRoadmapView(user, { withGaps: false });
  return { phaseId: phase._id, passed: true, phases: view.phases.map(({ id, progress: p, gate: g }) => ({ id, progress: p, gate: g })), totalProgress: view.totalProgress };
}
