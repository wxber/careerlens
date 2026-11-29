import { h, icon, clear, refreshIcons, skeleton, errorState } from '../../shared/dom.js';
import { api } from '../../shared/api.js';
import { openModal } from '../../shared/modal.js';
import { state } from '../state.js';

const REGIONS = ['Global', 'MENA', 'North America', 'Europe', 'South Asia', 'Remote'];
const REGION_LABEL = { northAmerica: 'North America', europe: 'Europe', mena: 'MENA', southAsia: 'South Asia', remote: 'Remote' };
const REGION_KEY = { 'North America': 'northAmerica', Europe: 'europe', MENA: 'mena', 'South Asia': 'southAsia', Remote: 'remote' };
const pretty = (s) => (s || '').toLowerCase().replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());

export async function render(root, { query, navigate }) {
  document.title = 'Career roles | CareerLens';
  const roles = (await api.get('/api/roles')).data.roles;
  let slug = query.get('role') && roles.some((r) => r.slug === query.get('role')) ? query.get('role') : roles[0]?.slug;
  let region = REGIONS.includes(query.get('region')) ? query.get('region') : 'Global';

  const body = h('div', { 'aria-live': 'polite' });
  const roleSelect = h('select', { class: 'select', id: 'role-select', onChange: (e) => { slug = e.target.value; load(); } },
    roles.map((r) => h('option', { value: r.slug, selected: r.slug === slug }, r.title)));
  const regionSelect = h('select', { class: 'select', id: 'region-select', onChange: (e) => { region = e.target.value; load(); } },
    REGIONS.map((r) => h('option', { value: r, selected: r === region }, r)));

  async function load() {
    history.replaceState({}, '', `/roles?role=${encodeURIComponent(slug)}&region=${encodeURIComponent(region)}`);
    clear(body); body.append(skeleton(5, 24));
    try {
      const { data } = await api.get(`/api/roles/${slug}/analytics`, { region });
      const role = roles.find((r) => r.slug === slug);
      clear(body);
      body.append(draw(role, data));
      refreshIcons();
    } catch (err) { clear(body); body.append(errorState(err.message, load)); }
  }

  function draw(role, a) {
    const k = a.kpis;
    const sal = k.salary ? `${k.salary.currency} ${k.salary.min.toLocaleString()} - ${k.salary.max.toLocaleString()}` : 'Not yet sourced';
    const activeKey = REGION_KEY[region];
    return h('div', {},
      h('p', { class: 'lead' }, role.summary),
      h('div', { class: 'kpi-grid' },
        h('div', { class: 'card kpi' }, h('p', { class: 'kpi-label' }, 'Demand'), h('p', { class: 'kpi-value' }, pretty(k.demandLevel)), h('p', { class: 'kpi-note' }, k.regionDemandIndex != null ? `${region} index: ${k.regionDemandIndex}/100` : 'Regional index not available')),
        h('div', { class: 'card kpi' }, h('p', { class: 'kpi-label' }, '5-year outlook'), h('p', { class: 'kpi-note', style: 'margin:0;color:var(--text-primary)' }, k.outlook5Yr || 'No outlook recorded.')),
        h('div', { class: 'card kpi' }, h('p', { class: 'kpi-label' }, `Salary range (${region})`), h('p', { class: 'kpi-value' }, sal), h('p', { class: 'kpi-note' }, k.salary ? 'Per administrator-provided source' : 'No verified figure on file - see sources')),
        h('div', { class: 'card kpi' }, h('p', { class: 'kpi-label' }, 'Entry-level difficulty'), h('p', { class: 'kpi-note', style: 'margin:0;color:var(--text-primary)' }, k.entryLevelNote || 'No note recorded.'))),
      h('div', { class: 'two-col' },
        h('div', { class: 'card' }, h('h3', {}, 'Regional demand index'),
          a.regionalDemand.length ? h('div', { class: 'bars', role: 'list' }, a.regionalDemand.map((d) =>
            h('div', { class: 'bar-row', role: 'listitem' },
              h('span', { style: d.region === activeKey ? 'font-weight:700' : '' }, REGION_LABEL[d.region] || d.region),
              h('div', { class: 'progress', role: 'progressbar', 'aria-valuenow': String(d.value), 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-label': `${REGION_LABEL[d.region]} demand` }, h('span', { style: `width:${d.value}%` })),
              h('strong', {}, String(d.value)))))
            : h('p', { class: 'muted' }, 'No regional data recorded.'),
          a.dataDisclosure ? h('p', { class: 'disclosure' }, a.dataDisclosure) : null),
        h('div', { class: 'card' }, h('h3', {}, 'What the job involves'), h('p', {}, role.jobDescriptionSummary || 'No description recorded.'),
          h('h3', { style: 'margin-top:16px' }, 'Core technologies'),
          h('div', { class: 'tag-list' }, (role.coreTechTags || []).map((t) => h('span', { class: 'chip' }, t))),
          h('p', { class: 'muted small', style: 'margin-top:16px' }, `Roadmap: ${a.roadmap.phases} phases, ${a.roadmap.tasks} tasks, about ${a.roadmap.totalHours} hours, ${a.roadmap.projects} projects.`))),
      h('div', { class: 'row', style: 'margin-top:24px' },
        h('button', { class: 'btn btn-primary btn-lg', type: 'button', onClick: () => navigate(state.user ? `/onboarding?role=${slug}` : `/signup?role=${slug}`) }, 'Generate my roadmap', icon('wand-sparkles')),
        h('button', { class: 'btn btn-secondary btn-lg', type: 'button', onClick: () => openModal({
          title: `Sources: ${role.title}`,
          content: h('div', { class: 'stack' },
            a.sources.length ? h('ul', { class: 'gap-list' }, a.sources.map((s) => h('li', {}, h('a', { href: s.url, target: '_blank', rel: 'noopener noreferrer' }, s.name), icon('external-link')))) : h('p', { class: 'muted' }, 'No sources recorded for this role.'),
            a.dataDisclosure ? h('p', { class: 'disclosure' }, a.dataDisclosure) : null),
          actions: [{ label: 'Close', variant: 'primary' }]
        }) }, icon('book-open'), 'View sources')));
  }

  root.append(h('div', { class: 'container page' },
    h('div', { class: 'page-head' }, h('span', { class: 'eyebrow' }, 'Careers'), h('h1', {}, 'Career roles and market intelligence'),
      h('p', {}, 'Compare roles using data stored in CareerLens. Where no verified figure exists, we say so instead of guessing.')),
    roles.length ? [h('div', { class: 'roles-toolbar' },
      h('div', { class: 'field' }, h('label', { for: 'role-select' }, 'Role'), roleSelect),
      h('div', { class: 'field' }, h('label', { for: 'region-select' }, 'Region'), regionSelect)), body]
      : h('div', { class: 'card' }, h('p', { class: 'muted' }, 'No published roles yet. An administrator can publish roles, or run npm run seed.'))));
  if (roles.length) await load();
  refreshIcons();
}
