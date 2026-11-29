import { User } from '../models/User.js';
import { Role } from '../models/Role.js';
import { UserProgress } from '../models/UserProgress.js';
import { hashPassword, comparePassword } from '../utils/password.js';
import { setAuthCookie, clearAuthCookie } from '../utils/jwt.js';
import { ApiError, ok } from '../utils/ApiError.js';
import { env } from '../config/env.js';

const publicUser = async (user) => {
  const doc = await User.findById(user._id).populate('targetRoleId', 'slug title category').populate('skills.skillId', 'slug name category').lean();
  delete doc.passwordHash;
  delete doc.__v;
  return doc;
};

export async function register(req, res, next) {
  try {
    const v = req.valid;
    if (await User.exists({ email: v.email })) throw ApiError.conflict('This email is already registered.');

    let targetRoleId = null;
    if (v.targetRoleSlug) {
      const role = await Role.findOne({ slug: v.targetRoleSlug, isPublished: true }).select('_id');
      if (!role) throw ApiError.badRequest('Selected career role does not exist.', [{ field: 'targetRoleSlug', message: 'Unknown role.' }]);
      targetRoleId = role._id;
    }

    const user = await User.create({
      fullName: v.fullName, email: v.email, passwordHash: await hashPassword(v.password),
      role: 'USER', // never taken from the request body
      region: v.region, weeklyStudyHours: v.weeklyStudyHours, targetRoleId, timezone: v.timezone || 'UTC'
    });
    await UserProgress.create({ userId: user._id, roleId: targetRoleId });
    // NOTE: initial calendar generation is wired in once roadmapGenerator/calendarScheduler exist (stage 2).

    setAuthCookie(res, user, false);
    ok(res, { user: await publicUser(user), next: targetRoleId ? '/roadmap' : '/onboarding' }, 'Account created', 201);
  } catch (e) { next(e); }
}

export async function login(req, res, next) {
  try {
    const { email, password, remember } = req.valid;
    const user = await User.findOne({ email }).select('+passwordHash');
    // identical message for unknown email / wrong password -> no account enumeration
    if (!user || !(await comparePassword(password, user.passwordHash))) throw ApiError.unauthorized('Invalid email or password.');
    if (!user.isActive) throw ApiError.forbidden('This account has been suspended.');
    setAuthCookie(res, user, remember);
    ok(res, { user: await publicUser(user) }, 'Logged in');
  } catch (e) { next(e); }
}

// Local-development shortcut only (disabled in production and via DEMO_LOGIN_ENABLED=false)
export async function demoLogin(req, res, next) {
  try {
    if (!env.demoLoginEnabled) throw ApiError.notFound();
    const email = req.body?.type === 'admin' ? 'admin@careerlens.app' : 'demo@careerlens.app';
    const user = await User.findOne({ email });
    if (!user) throw ApiError.notFound('Demo accounts not found. Run "npm run seed" first.');
    if (!user.isActive) throw ApiError.forbidden('This account has been suspended.');
    setAuthCookie(res, user, false);
    ok(res, { user: await publicUser(user) }, 'Logged in as demo account');
  } catch (e) { next(e); }
}

export function logout(_req, res) {
  clearAuthCookie(res);
  ok(res, {}, 'Logged out');
}

export async function me(req, res, next) {
  try { ok(res, { user: await publicUser(req.user) }); } catch (e) { next(e); }
}

export const authConfig = (_req, res) => ok(res, { demoLoginEnabled: env.demoLoginEnabled });
