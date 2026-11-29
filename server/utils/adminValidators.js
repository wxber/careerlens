// Declarative validation for administrator input. partial=true (PATCH) validates only the fields that were sent.
import { SKILL_CATEGORIES } from '../models/Skill.js';
import { ITEM_TYPES } from '../models/RoadmapItem.js';
import { PLATFORMS } from '../models/Course.js';

export const slugify = (s) => String(s || '').toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80);
const isUrl = (v) => { try { return ['http:', 'https:'].includes(new URL(v).protocol); } catch { return false; } };
const ok = (value) => ({ value });
const bad = (error) => ({ error });

const str = ({ min = 0, max = 500, label = 'Value' } = {}) => (v) => {
  if (typeof v !== 'string') return bad(`${label} must be text.`);
  const t = v.trim();
  return t.length < min || t.length > max ? bad(`${label} must be ${min ? `${min}-` : 'up to '}${max} characters.`) : ok(t);
};
const oneOf = (list, label) => (v) => (list.includes(v) ? ok(v) : bad(`${label} must be one of: ${list.join(', ')}.`));
const num = ({ min = -Infinity, max = Infinity, int = false, label = 'Number', nullable = false } = {}) => (v) => {
  if (nullable && (v === null || v === '')) return ok(null);
  const n = Number(v);
  if (!Number.isFinite(n) || n < min || n > max || (int && !Number.isInteger(n))) return bad(`${label} must be ${int ? 'a whole number ' : 'a number '}between ${min} and ${max}.`);
  return ok(n);
};
const bool = (v) => (typeof v === 'boolean' ? ok(v) : bad('Must be true or false.'));
const url = ({ optional = false, label = 'URL' } = {}) => (v) => (optional && (v === '' || v == null) ? ok('') : typeof v === 'string' && isUrl(v.trim()) && v.length <= 600 ? ok(v.trim()) : bad(`${label} must be a valid http(s) link.`));
const strList = ({ max = 30, itemMax = 80, lower = false, label = 'List' } = {}) => (v) => {
  if (!Array.isArray(v) || v.length > max) return bad(`${label} must be a list of up to ${max} items.`);
  const out = [];
  for (const x of v) { if (typeof x !== 'string' || x.trim().length > itemMax) return bad(`Each ${label.toLowerCase()} item must be text up to ${itemMax} characters.`); if (x.trim()) out.push(lower ? x.trim().toLowerCase() : x.trim()); }
  return ok([...new Set(out)]);
};

function run(spec, body = {}, { partial = false } = {}) {
  const errors = [], value = {};
  for (const [key, rule] of Object.entries(spec)) {
    if (body[key] === undefined) {
      if (!partial && rule.required) errors.push({ field: key, message: `${rule.label || key} is required.` });
      else if (!partial && rule.default !== undefined) value[key] = rule.default;
      continue;
    }
    const r = rule.parse(body[key]);
    if (r.error) errors.push({ field: key, message: r.error }); else value[key] = r.value;
  }
  return { errors, value };
}

const salaryEntry = (v) => {
  if (v == null || typeof v !== 'object') return ok({});
  const min = v.min === '' || v.min == null ? null : Number(v.min), max = v.max === '' || v.max == null ? null : Number(v.max);
  if (min === null && max === null) return ok({});
  if (!Number.isFinite(min) || !Number.isFinite(max) || min < 0 || max < min) return bad('Salary needs a minimum and a maximum (max >= min).');
  return ok({ min, max, currency: typeof v.currency === 'string' && v.currency.trim() ? v.currency.trim().toUpperCase().slice(0, 5) : 'USD' });
};
const SALARY_KEYS = ['global', 'mena', 'northAmerica', 'europe', 'remote'];
const DEMAND_KEYS = ['northAmerica', 'europe', 'mena', 'southAsia', 'remote'];

const ROLE = {
  slug: { label: 'Slug', parse: (v) => { const s = slugify(v); return s ? ok(s) : bad('Slug must contain letters or numbers.'); } },
  title: { required: true, label: 'Title', parse: str({ min: 2, max: 120, label: 'Title' }) },
  category: { required: true, label: 'Category', parse: str({ min: 1, max: 60, label: 'Category' }) },
  summary: { default: '', parse: str({ max: 600, label: 'Summary' }) },
  demandLevel: { default: 'MEDIUM', parse: oneOf(['LOW', 'MEDIUM', 'HIGH', 'VERY_HIGH'], 'Demand level') },
  outlook5Yr: { default: '', parse: str({ max: 500, label: 'Outlook' }) },
  entryLevelNote: { default: '', parse: str({ max: 500, label: 'Entry-level note' }) },
  jobDescriptionSummary: { default: '', parse: str({ max: 3000, label: 'Job description' }) },
  dataDisclosure: { default: '', parse: str({ max: 600, label: 'Data disclosure' }) },
  coreTechTags: { default: [], parse: strList({ label: 'Tag' }) },
  isPublished: { default: false, parse: bool },
  sources: { default: [], parse: (v) => {
    if (!Array.isArray(v) || v.length > 20) return bad('Sources must be a list of up to 20 items.');
    const out = [];
    for (const s of v) {
      if (!s || (!s.name && !s.url)) continue;
      if (typeof s.name !== 'string' || !s.name.trim() || !isUrl(s.url)) return bad('Each source needs a name and a valid http(s) link.');
      out.push({ name: s.name.trim().slice(0, 120), url: s.url.trim() });
    }
    return ok(out);
  } },
  salaryRanges: { default: {}, parse: (v) => {
    if (v == null || typeof v !== 'object') return ok({});
    const out = {};
    for (const k of SALARY_KEYS) { const r = salaryEntry(v[k]); if (r.error) return bad(`${k}: ${r.error}`); if (r.value.min !== undefined) out[k] = r.value; }
    return ok(out);
  } },
  regionalDemand: { default: {}, parse: (v) => {
    if (v == null || typeof v !== 'object') return ok({});
    const out = {};
    for (const k of DEMAND_KEYS) { if (v[k] === '' || v[k] == null) continue; const r = num({ min: 0, max: 100, label: `Demand (${k})` })(v[k]); if (r.error) return r; out[k] = r.value; }
    return ok(out);
  } }
};
export const validateRole = (b, o) => { const r = run(ROLE, b, o); if (!o?.partial && !r.value.slug && r.value.title) r.value.slug = slugify(r.value.title); return r; };

const SKILL = {
  slug: { label: 'Slug', parse: (v) => { const s = slugify(v); return s ? ok(s) : bad('Slug must contain letters or numbers.'); } },
  name: { required: true, label: 'Name', parse: str({ min: 1, max: 80, label: 'Name' }) },
  category: { required: true, label: 'Category', parse: oneOf(SKILL_CATEGORIES, 'Category') }
};
export const validateSkill = (b, o) => { const r = run(SKILL, b, o); if (!o?.partial && !r.value.slug && r.value.name) r.value.slug = slugify(r.value.name); return r; };

const PHASE = {
  title: { required: true, label: 'Title', parse: str({ min: 2, max: 120, label: 'Title' }) },
  description: { default: '', parse: str({ max: 800, label: 'Description' }) },
  unlockThresholdPct: { default: 80, parse: num({ min: 0, max: 100, int: true, label: 'Unlock threshold' }) },
  requiresGithubRepo: { default: false, parse: bool }
};
export const validatePhase = (b, o) => run(PHASE, b, o);

const quiz = (v) => {
  if (!Array.isArray(v) || v.length > 20) return bad('Quiz must be a list of up to 20 questions.');
  const out = [];
  for (const q of v) {
    const options = Array.isArray(q?.options) ? q.options.map((x) => String(x).trim()).filter(Boolean) : [];
    if (typeof q?.question !== 'string' || !q.question.trim()) return bad('Every quiz question needs text.');
    if (options.length < 2 || options.length > 6) return bad('Every question needs 2-6 options.');
    const ci = Number(q.correctIndex);
    if (!Number.isInteger(ci) || ci < 0 || ci >= options.length) return bad('Every question needs a valid correct answer.');
    out.push({ question: q.question.trim().slice(0, 400), options: options.map((o) => o.slice(0, 200)), correctIndex: ci });
  }
  return ok(out);
};
const ITEM = {
  title: { required: true, label: 'Title', parse: str({ min: 2, max: 160, label: 'Title' }) },
  itemType: { default: 'LEARN', parse: oneOf(ITEM_TYPES, 'Item type') },
  primaryResourceName: { default: '', parse: str({ max: 160, label: 'Resource name' }) },
  primaryResourceUrl: { default: '', parse: url({ optional: true, label: 'Resource URL' }) },
  estimatedHours: { default: 2, parse: num({ min: 0.25, max: 200, label: 'Estimated hours' }) },
  orderIndex: { parse: num({ min: 0, max: 1000, int: true, label: 'Order' }) },
  quizQuestions: { default: [], parse: quiz },
  projectBrief: { default: '', parse: str({ max: 3000, label: 'Project brief' }) },
  skillId: { default: null, parse: (v) => (v === null || v === '' ? ok(null) : typeof v === 'string' && /^[a-f0-9]{24}$/i.test(v) ? ok(v) : bad('Invalid skill.')) }
};
// type-specific rules apply to the effective (merged) item
export function validateItem(b, o) {
  const r = run(ITEM, b, o);
  return r;
}
export function checkItemShape(item) {
  const errors = [];
  if (item.itemType === 'CHECK' && !(item.quizQuestions?.length)) errors.push({ field: 'quizQuestions', message: 'A CHECK task needs at least one quiz question.' });
  if (item.itemType === 'BUILD' && !(item.projectBrief || '').trim()) errors.push({ field: 'projectBrief', message: 'A BUILD task needs a project brief.' });
  return errors;
}

const COURSE = {
  platform: { required: true, label: 'Platform', parse: oneOf(PLATFORMS, 'Platform') },
  title: { required: true, label: 'Title', parse: str({ min: 2, max: 200, label: 'Title' }) },
  instructorOrPartner: { default: '', parse: str({ max: 160, label: 'Instructor / partner' }) },
  courseUrl: { required: true, label: 'Course URL', parse: url({ label: 'Course URL' }) },
  rating: { parse: num({ min: 0, max: 5, nullable: true, label: 'Rating' }) },
  reviewCount: { parse: num({ min: 0, int: true, nullable: true, label: 'Review count' }) },
  difficulty: { default: 'ALL_LEVELS', parse: oneOf(['BEGINNER', 'INTERMEDIATE', 'ADVANCED', 'ALL_LEVELS'], 'Difficulty') },
  isFree: { default: false, parse: bool },
  priceLabel: { default: '', parse: str({ max: 60, label: 'Price label' }) },
  durationHours: { parse: num({ min: 0, max: 2000, nullable: true, label: 'Duration' }) },
  matchedSkillTags: { default: [], parse: strList({ lower: true, label: 'Skill tag' }) },
  isFeatured: { default: false, parse: bool }
};
export const validateCourse = (b, o) => run(COURSE, b, o);

const ARTICLE = {
  title: { required: true, label: 'Title', parse: str({ min: 2, max: 200, label: 'Title' }) },
  summary: { default: '', parse: str({ max: 1500, label: 'Summary' }) },
  keyTakeaways: { default: [], parse: strList({ max: 10, itemMax: 300, label: 'Takeaway' }) },
  verdict: { required: true, label: 'Verdict', parse: oneOf(['READ', 'SKIM', 'SKIP'], 'Verdict') },
  verdictReason: { default: '', parse: str({ max: 600, label: 'Relevance explanation' }) },
  targetRoleSlug: { default: '', parse: (v) => (v === '' ? ok('') : ok(slugify(v))) },
  sourceName: { default: '', parse: str({ max: 120, label: 'Source name' }) },
  sourceUrl: { required: true, label: 'Source URL', parse: url({ label: 'Source URL' }) },
  readTimeMinutes: { default: 5, parse: num({ min: 1, max: 600, int: true, label: 'Reading time' }) },
  isPublished: { default: false, parse: bool }
};
export const validateArticle = (b, o) => run(ARTICLE, b, o);
