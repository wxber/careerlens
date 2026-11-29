import { isValidTz } from './tz.js';
export const REGIONS = ['Global', 'MENA', 'North America', 'Europe', 'South Asia', 'Remote'];

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const str = (v) => (typeof v === 'string' ? v.trim() : '');

export function validateRegister(body = {}) {
  const errors = [];
  const fullName = str(body.fullName);
  const email = str(body.email).toLowerCase();
  const password = typeof body.password === 'string' ? body.password : '';
  const region = body.region ? str(body.region) : 'Global';
  const weeklyStudyHours = body.weeklyStudyHours === undefined ? 10 : Number(body.weeklyStudyHours);

  if (fullName.length < 2 || fullName.length > 80) errors.push({ field: 'fullName', message: 'Full name must be 2-80 characters.' });
  if (!EMAIL_RE.test(email)) errors.push({ field: 'email', message: 'Enter a valid email address.' });
  if (password.length < 8) errors.push({ field: 'password', message: 'Password must be at least 8 characters.' });
  if (password.length > 128) errors.push({ field: 'password', message: 'Password is too long.' });
  if (password !== body.confirmPassword) errors.push({ field: 'confirmPassword', message: 'Passwords do not match.' });
  if (!REGIONS.includes(region)) errors.push({ field: 'region', message: 'Unsupported region.' });
  if (!Number.isFinite(weeklyStudyHours) || weeklyStudyHours < 1 || weeklyStudyHours > 80)
    errors.push({ field: 'weeklyStudyHours', message: 'Weekly study hours must be between 1 and 80.' });

  return {
    errors,
    value: { fullName, email, password, region, weeklyStudyHours, targetRoleSlug: str(body.targetRoleSlug), timezone: isValidTz(str(body.timezone)) ? str(body.timezone) : '' }
  };
}

export function validateLogin(body = {}) {
  const email = str(body.email).toLowerCase();
  const password = typeof body.password === 'string' ? body.password : '';
  const errors = [];
  if (!EMAIL_RE.test(email)) errors.push({ field: 'email', message: 'Enter a valid email address.' });
  if (!password) errors.push({ field: 'password', message: 'Password is required.' });
  return { errors, value: { email, password, remember: body.remember === true } };
}

export const PROFICIENCIES = ['NONE', 'BEGINNER', 'INTERMEDIATE', 'ADVANCED'];

export function validateGenerate(body = {}) {
  const errors = [];
  const roleSlug = str(body.roleSlug);
  const region = body.region ? str(body.region) : 'Global';
  const weeklyStudyHours = body.weeklyStudyHours === undefined ? 10 : Number(body.weeklyStudyHours);
  const skills = Array.isArray(body.skills) ? body.skills : [];
  if (!roleSlug) errors.push({ field: 'roleSlug', message: 'Choose a target role.' });
  if (!REGIONS.includes(region)) errors.push({ field: 'region', message: 'Unsupported region.' });
  if (!Number.isFinite(weeklyStudyHours) || weeklyStudyHours < 1 || weeklyStudyHours > 80)
    errors.push({ field: 'weeklyStudyHours', message: 'Weekly study hours must be between 1 and 80.' });
  if (skills.length > 100) errors.push({ field: 'skills', message: 'Too many skills.' });
  const cleaned = [];
  for (const s of skills) {
    if (typeof s?.skillSlug !== 'string' || !PROFICIENCIES.includes(s?.proficiency)) {
      errors.push({ field: 'skills', message: 'Each skill needs a skillSlug and a valid proficiency.' });
      break;
    }
    cleaned.push({ skillSlug: s.skillSlug.trim().toLowerCase(), proficiency: s.proficiency });
  }
  return { errors, value: { roleSlug, region, weeklyStudyHours, skills: cleaned, timezone: isValidTz(str(body.timezone)) ? str(body.timezone) : '' } };
}
