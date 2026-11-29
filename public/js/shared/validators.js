// Client-side mirrors of the server rules (the server always re-validates).
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function validateRegister(v) {
  const e = {};
  if (!v.fullName || v.fullName.trim().length < 2) e.fullName = 'Enter your full name (at least 2 characters).';
  if (!EMAIL_RE.test((v.email || '').trim())) e.email = 'Enter a valid email address.';
  if (!v.password || v.password.length < 8) e.password = 'Password must be at least 8 characters.';
  if (v.confirmPassword !== v.password) e.confirmPassword = 'Passwords do not match.';
  const hours = Number(v.weeklyStudyHours);
  if (!Number.isFinite(hours) || hours < 1 || hours > 80) e.weeklyStudyHours = 'Choose between 1 and 80 hours.';
  return e;
}

export function validateLogin(v) {
  const e = {};
  if (!EMAIL_RE.test((v.email || '').trim())) e.email = 'Enter a valid email address.';
  if (!v.password) e.password = 'Enter your password.';
  return e;
}
