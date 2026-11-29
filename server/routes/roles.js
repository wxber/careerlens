import { Router } from 'express';
import { Role } from '../models/Role.js';
import { RoadmapPhase } from '../models/RoadmapPhase.js';
import { RoadmapItem } from '../models/RoadmapItem.js';
import { ApiError, ok } from '../utils/ApiError.js';

const router = Router();
const wrap = (fn) => async (req, res, next) => { try { await fn(req, res); } catch (e) { next(e); } };
const REGION_KEY = { 'North America': 'northAmerica', Europe: 'europe', MENA: 'mena', Remote: 'remote', Global: 'global', 'South Asia': 'southAsia' };

router.get('/', wrap(async (req, res) => {
  const filter = { isPublished: true };
  if (typeof req.query.category === 'string') filter.category = req.query.category;
  const roles = await Role.find(filter).select('-__v').sort('title').lean();
  ok(res, { roles });
}));

router.get('/:slug', wrap(async (req, res) => {
  const role = await Role.findOne({ slug: String(req.params.slug).toLowerCase(), isPublished: true }).lean();
  if (!role) throw ApiError.notFound('Role not found.');
  ok(res, { role });
}));

// Real data for the landing-page preview card (phase 2 task titles of a published role)
router.get('/:slug/preview', wrap(async (req, res) => {
  const role = await Role.findOne({ slug: String(req.params.slug).toLowerCase(), isPublished: true }).lean();
  if (!role) throw ApiError.notFound('Role not found.');
  const phases = await RoadmapPhase.find({ roleId: role._id }).sort('phaseNumber').lean();
  const phase = phases.find((p) => p.phaseNumber === 2) || phases[0];
  const items = phase ? await RoadmapItem.find({ phaseId: phase._id }).sort('orderIndex').select('title itemType estimatedHours').lean() : [];
  ok(res, { role: { slug: role.slug, title: role.title }, phase: phase ? { phaseNumber: phase.phaseNumber, title: phase.title } : null,
    totalPhases: phases.length, items, source: role.sources?.[0] || null });
}));

router.get('/:slug/analytics', wrap(async (req, res) => {
  const role = await Role.findOne({ slug: String(req.params.slug).toLowerCase(), isPublished: true }).lean();
  if (!role) throw ApiError.notFound('Role not found.');
  const region = typeof req.query.region === 'string' ? req.query.region : 'Global';
  const [phases, items] = await Promise.all([
    RoadmapPhase.find({ roleId: role._id }).sort('phaseNumber').lean(),
    RoadmapItem.find({ roleId: role._id }).lean()
  ]);
  const key = REGION_KEY[region] || 'global';
  const sal = role.salaryRanges?.[key];
  const hasSalary = Number.isFinite(sal?.min) && Number.isFinite(sal?.max);
  const demand = role.regionalDemand || {};
  ok(res, {
    role: { slug: role.slug, title: role.title },
    region,
    kpis: {
      demandLevel: role.demandLevel,
      outlook5Yr: role.outlook5Yr,
      entryLevelNote: role.entryLevelNote,
      // null when no sourced figure exists - never invented
      salary: hasSalary ? { min: sal.min, max: sal.max, currency: sal.currency } : null,
      regionDemandIndex: demand[key] ?? null
    },
    regionalDemand: Object.entries(demand).filter(([, v]) => Number.isFinite(v)).map(([k, v]) => ({ region: k, value: v })).sort((a, b) => b.value - a.value),
    roadmap: {
      phases: phases.length, tasks: items.length,
      totalHours: Math.round(items.reduce((s, i) => s + i.estimatedHours, 0) * 10) / 10,
      projects: items.filter((i) => i.itemType === 'BUILD').length
    },
    dataDisclosure: role.dataDisclosure || '',
    sources: role.sources || []
  });
}));

export default router;
