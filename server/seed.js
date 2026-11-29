import mongoose from 'mongoose';
import { fileURLToPath } from 'node:url';
import { connectDB } from './config/db.js';
import { env } from './config/env.js';
import { User } from './models/User.js';
import { Role } from './models/Role.js';
import { Skill } from './models/Skill.js';
import { RoadmapPhase } from './models/RoadmapPhase.js';
import { RoadmapItem } from './models/RoadmapItem.js';
import { UserProgress } from './models/UserProgress.js';
import { Article } from './models/Article.js';
import { Course } from './models/Course.js';
import { SKILLS } from './seedData/skills.js';
import { ROLES } from './seedData/roles.js';
import { ARTICLES } from './seedData/articles.js';
import { hashPassword } from './utils/password.js';
import { scheduleForUser } from './services/calendarScheduler.js';
import { importFallback } from './services/courseSync/syncManager.js';

const upsert = (Model, filter, set, setOnInsert = {}) =>
  Model.findOneAndUpdate(filter, { $set: set, $setOnInsert: setOnInsert }, { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true });

export async function runSeed({ log = console.log } = {}) {
  // Skills
  const skillIds = {};
  for (const [slug, [name, category]] of Object.entries(SKILLS)) {
    skillIds[slug] = (await upsert(Skill, { slug }, { name, category }))._id;
  }

  // Roles, phases, items
  const roleDocs = {};
  const itemIdsByRole = {};
  for (const r of ROLES) {
    const { phases, ...roleFields } = r;
    const role = await upsert(Role, { slug: r.slug }, { ...roleFields, isPublished: true });
    roleDocs[r.slug] = role;
    itemIdsByRole[r.slug] = [];
    for (const [pi, p] of phases.entries()) {
      const phase = await upsert(RoadmapPhase, { roleId: role._id, phaseNumber: pi + 1 },
        { title: p.title, description: p.description, requiresGithubRepo: p.requiresGithubRepo, unlockThresholdPct: 80 });
      for (const [ii, it] of p.items.entries()) {
        const item = await upsert(RoadmapItem, { roleId: role._id, phaseId: phase._id, title: it.title }, {
          skillId: skillIds[it.skill], itemType: it.itemType,
          primaryResourceName: it.resourceName || '', primaryResourceUrl: it.url || '',
          estimatedHours: it.hours, orderIndex: ii,
          quizQuestions: it.quizQuestions || [], projectBrief: it.projectBrief || ''
        });
        itemIdsByRole[r.slug].push({ id: item._id, phaseNumber: pi + 1, orderIndex: ii });
      }
    }
  }

  // Articles
  for (const a of ARTICLES) await upsert(Article, { sourceUrl: a.sourceUrl }, a);

  // Courses: cached fallback catalog (inserted only if missing; never overwrites live/manual records)
  const fb = await importFallback();

  // Accounts (passwords are only set on first creation, so re-seeding never resets a changed password)
  await upsert(User, { email: 'admin@careerlens.app' }, { fullName: 'CareerLens Admin', role: 'ADMIN', isActive: true },
    { passwordHash: await hashPassword(process.env.ADMIN_PASSWORD || 'Admin1234!') });

  let demoInfo = 'skipped (production)';
  if (!env.isProd || process.env.SEED_DEMO === 'true') {
    const roleDoc = roleDocs['backend-nodejs-developer'];
    const demo = await upsert(User, { email: 'demo@careerlens.app' }, {
      fullName: 'Amr Mohamed', role: 'USER', isActive: true, targetRoleId: roleDoc._id, region: 'MENA', weeklyStudyHours: 10, timezone: 'Africa/Cairo',
      skills: [
        { skillId: skillIds.javascript, proficiency: 'INTERMEDIATE' }, { skillId: skillIds.git, proficiency: 'INTERMEDIATE' },
        { skillId: skillIds['rest-api'], proficiency: 'BEGINNER' }, { skillId: skillIds.nodejs, proficiency: 'BEGINNER' },
        { skillId: skillIds.mongodb, proficiency: 'BEGINNER' }
      ]
    }, { passwordHash: await hashPassword('Demo1234!') });

    // Phase 1 fully complete (+ passed gate); Phase 2: first 4 of 6 tasks = 67%
    const ids = itemIdsByRole['backend-nodejs-developer'];
    const completed = [
      ...ids.filter((i) => i.phaseNumber === 1),
      ...ids.filter((i) => i.phaseNumber === 2).sort((a, b) => a.orderIndex - b.orderIndex).slice(0, 4)
    ].map((i) => i.id);
    const phases = await RoadmapPhase.find({ roleId: roleDoc._id }).sort('phaseNumber');
    await UserProgress.findOneAndUpdate({ userId: demo._id }, {
      roleId: roleDoc._id, completedItemIds: completed,
      phaseGates: phases.map((p, idx) => ({ phaseId: p._id, githubRepoUrl: '', isUnlocked: idx <= 1, isPassed: idx === 0, passedAt: idx === 0 ? new Date() : null }))
    }, { upsert: true, new: true, setDefaultsOnInsert: true });

    const saved = await Article.find({ isPublished: true, targetRoleSlug: 'backend-nodejs-developer' }).select('_id');
    await User.updateOne({ _id: demo._id }, { $set: { savedArticles: saved.slice(0, 2).map((a) => a._id) } });
    const sched = await scheduleForUser(await User.findById(demo._id));
    demoInfo = `demo user ready (calendar events created: ${sched.created})`;
  }

  const counts = {
    skills: await Skill.countDocuments(), courses: await Course.countDocuments(), roles: await Role.countDocuments(), phases: await RoadmapPhase.countDocuments(),
    items: await RoadmapItem.countDocuments(), articles: await Article.countDocuments()
  };
  log('[seed] done', counts, '| demo:', demoInfo, `| fallback courses inserted this run: ${fb.inserted}`);
  return counts;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try { await connectDB(); await runSeed(); }
  catch (e) { console.error('[seed] failed:', e.message); process.exitCode = 1; }
  finally { await mongoose.disconnect(); }
}
