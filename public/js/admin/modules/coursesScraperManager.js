import { h, icon, clear, refreshIcons, skeleton, errorState } from '../../shared/dom.js';
import { api } from '../../shared/api.js';
import { toastSuccess, toastError } from '../../shared/toast.js';
import { confirmDialog } from '../../shared/modal.js';
import { formModal, table, pager, searchBox, filterSelect, iconBtn, guard, when, statusBadge } from '../kit.js';

const PLATFORMS = [['UDEMY', 'Udemy'], ['COURSERA', 'Coursera'], ['OFFICIAL_DOCS', 'Official docs'], ['PRACTICE_SITE', 'Practice site']];
const SRC = { LIVE: 'badge-read', FALLBACK: 'badge-skim', MANUAL: 'badge-brand' };
const FIELDS = [
  { name: 'platform', label: 'Platform', type: 'select', options: PLATFORMS }, { name: 'title', label: 'Title', required: true }, { name: 'instructorOrPartner', label: 'Instructor / partner' },
  { name: 'courseUrl', label: 'Course URL', type: 'url', required: true }, { name: 'difficulty', label: 'Difficulty', type: 'select', options: [['ALL_LEVELS', 'All levels'], ['BEGINNER', 'Beginner'], ['INTERMEDIATE', 'Intermediate'], ['ADVANCED', 'Advanced']] },
  { name: 'isFree', label: 'Free', type: 'checkbox' }, { name: 'priceLabel', label: 'Price label' },
  { name: 'rating', label: 'Rating (0-5, only if verified)', type: 'number', min: 0, max: 5, step: 0.1 }, { name: 'reviewCount', label: 'Review count', type: 'number', min: 0, step: 1 }, { name: 'durationHours', label: 'Duration (hours)', type: 'number', min: 0 },
  { name: 'matchedSkillTags', label: 'Skill tags', type: 'tags', hint: 'Canonical skill slugs, comma-separated (e.g. nodejs, mongodb).' }, { name: 'isFeatured', label: 'Featured', type: 'checkbox' }
];

export async function render(root, { params }) {
  const { data: sk } = await api.get('/api/admin/skills', { limit: 200 });
  const skills = sk.skills;
  const chosen = new Set();
  let platform = 'ALL';
  const cat = { q: '', platform: '', difficulty: '', free: '', page: 1 };
  const results = h('div', { 'aria-live': 'polite' });
  const catalog = h('div', { 'aria-live': 'polite' });
  const history = h('div', {});
  const chipBox = h('div', { class: 'row', style: '--gap:6px;margin-top:8px' });
  const kwErr = h('p', { class: 'field-error', role: 'alert' });
  const kw = h('input', { class: 'input', id: 'kw', list: 'skill-names', placeholder: 'Type a skill and press Enter (e.g. Node.js)', onKeyDown: (e) => { if (e.key === 'Enter') { e.preventDefault(); addKw(); } } });
  const runBtn = h('button', { class: 'btn btn-primary', type: 'button', onClick: () => run(false) }, icon('refresh-cw'), 'Sync selected skills');
  const allBtn = h('button', { class: 'btn btn-secondary', type: 'button', onClick: () => run(true) }, 'Sync All Active Skills');
  const panel = h('section', { class: 'card', id: 'sync-panel', tabindex: '-1' });

  function drawChips() {
    clear(chipBox);
    chosen.forEach((slug) => chipBox.append(h('span', { class: 'chip chip-btn' }, skills.find((s) => s.slug === slug)?.name || slug,
      h('button', { type: 'button', class: 'btn btn-ghost btn-sm', 'aria-label': `Remove ${slug}`, onClick: () => { chosen.delete(slug); drawChips(); } }, icon('x')))));
    refreshIcons();
  }
  function addKw() {
    kwErr.textContent = '';
    kw.value.split(',').map((x) => x.trim()).filter(Boolean).forEach((t) => {
      const s = skills.find((x) => x.slug === t.toLowerCase() || x.name.toLowerCase() === t.toLowerCase());
      if (s) chosen.add(s.slug); else kwErr.textContent = `"${t}" is not in the skills taxonomy. Add it under Skills Taxonomy first.`;
    });
    kw.value = ''; drawChips();
  }

  async function run(all) {
    if (kw.value.trim()) addKw();
    if (!all && !chosen.size) { if (!kwErr.textContent) kwErr.textContent = 'Add at least one skill, or use "Sync All Active Skills".'; return; }
    const label = { ALL: 'Udemy and Coursera', UDEMY: 'Udemy', COURSERA: 'Coursera' }[platform];
    if (!(await confirmDialog({ title: 'Run synchronization?', message: `Query ${label} for ${all ? 'all active skills' : [...chosen].join(', ')}. Requests are throttled, so this can take a minute. If a source is unavailable the cached catalog is used and the run is recorded as FALLBACK.`, confirmLabel: 'Start sync' }))) return;
    runBtn.disabled = allBtn.disabled = true;
    clear(results); results.append(h('div', { style: 'margin-top:14px' }, h('div', { class: 'indeterminate', role: 'progressbar', 'aria-label': 'Synchronizing' }), h('p', { class: 'muted small' }, `Synchronizing ${label}...`)));
    try {
      const { data } = await api.post('/api/admin/courses/sync', { platform, skills: all ? [] : [...chosen] });
      clear(results);
      results.append(h('div', { class: 'stack', style: 'margin-top:14px' },
        h('p', { class: 'small' }, `Skills queried: ${data.skills.join(', ')}`),
        data.results.map((r) => h('div', { class: 'card', style: 'padding:14px' },
          h('div', { class: 'row between' }, h('strong', {}, r.platform), statusBadge(r.status)),
          h('p', { class: 'small', style: 'margin:6px 0 0' }, `Inserted ${r.inserted} \u00B7 updated ${r.updated} \u00B7 failed ${r.failed}`),
          r.usedFallback ? h('p', { class: 'hint' }, 'Live source unavailable - cached catalog entries were imported instead. Nothing was fetched live.') : null,
          r.errors.length ? h('details', { class: 'err' }, h('summary', {}, `${r.errors.length} error detail(s)`), h('pre', {}, r.errors.join('\n'))) : null))));
      toastSuccess('Synchronization finished.');
    } catch (e) { clear(results); results.append(h('div', { class: 'alert alert-error', role: 'alert' }, e.message)); toastError(e.message); }
    runBtn.disabled = allBtn.disabled = false;
    loadCatalog(); loadHistory(); refreshIcons();
  }

  const edit = (c) => formModal({ title: c ? 'Edit course' : 'Add course manually', fields: FIELDS, values: c || { platform: 'UDEMY', difficulty: 'ALL_LEVELS', matchedSkillTags: [] },
    onSubmit: async (v) => { if (c) await api.patch(`/api/admin/courses/${c._id}`, v); else await api.post('/api/admin/courses', v); toastSuccess('Course saved.'); loadCatalog(); } });

  async function loadCatalog() {
    clear(catalog); catalog.append(skeleton(4, 24));
    try {
      const { data } = await api.get('/api/admin/courses', { ...cat, limit: 10 });
      clear(catalog);
      catalog.append(table([
        { label: 'Course', render: (c) => h('div', { class: 'title-cell' }, h('strong', {}, c.title), h('span', {}, c.instructorOrPartner || '')) },
        { label: 'Platform', render: (c) => c.platform.replace('_', ' ').toLowerCase() }, { label: 'Level', render: (c) => c.difficulty.replace('_', ' ').toLowerCase() },
        { label: 'Price', render: (c) => (c.isFree ? 'Free' : c.priceLabel || '-') },
        { label: 'Source', render: (c) => h('span', { class: `badge ${SRC[c.dataSource] || ''}` }, c.dataSource) },
        { label: 'Tags', render: (c) => (c.matchedSkillTags || []).join(', ') || '-' },
        { label: 'Featured', render: (c) => h('input', { type: 'checkbox', checked: c.isFeatured, 'aria-label': `Feature ${c.title}`, onChange: (e) => guard(async () => { await api.patch(`/api/admin/courses/${c._id}`, { isFeatured: e.target.checked }); }) }) },
        { label: 'Actions', cls: 'actions', render: (c) => h('div', {}, iconBtn('pencil', 'Edit', () => edit(c)),
          iconBtn('trash-2', 'Delete', async () => { if (await confirmDialog({ title: 'Delete course?', message: `"${c.title}" will be removed from the catalog.`, confirmLabel: 'Delete', danger: true })) guard(async () => { await api.del(`/api/admin/courses/${c._id}`); toastSuccess('Course deleted.'); loadCatalog(); }); })) }
      ], data.courses, { empty: 'No courses match. Run a synchronization to import the cached catalog.' }), pager(data.pagination, (p) => { cat.page = p; loadCatalog(); }));
    } catch (e) { clear(catalog); catalog.append(errorState(e.message, loadCatalog)); }
    refreshIcons();
  }
  async function loadHistory() {
    try {
      const { data } = await api.get('/api/admin/sync-history', { limit: 8 });
      clear(history);
      history.append(table([{ label: 'Platform', render: (r) => r.platform }, { label: 'Status', render: (r) => statusBadge(r.status) }, { label: 'Started', render: (r) => when(r.startedAt) },
        { label: 'Skills', render: (r) => (r.queriedSkills || []).join(', ') || '-' }, { label: 'Ins / upd / fail', render: (r) => `${r.insertedCount} / ${r.updatedCount} / ${r.failedCount}` },
        { label: 'Details', render: (r) => (r.errorSummary ? h('details', { class: 'err' }, h('summary', {}, 'Errors'), h('pre', {}, r.errorSummary)) : '-') }], data.history, { empty: 'No synchronizations yet.' }));
    } catch (e) { clear(history); history.append(errorState(e.message, loadHistory)); }
  }

  panel.append(h('h3', {}, 'Course synchronization'),
    h('p', { class: 'muted small' }, 'Udemy needs approved API credentials (UDEMY_CLIENT_ID / UDEMY_CLIENT_SECRET). Without them, or if a source is blocked, the cached catalog is used and the run is recorded as FALLBACK. Nothing is scraped from websites.'),
    h('div', { class: 'field', style: 'max-width:560px' }, h('label', { for: 'kw' }, 'Skill keywords'), kw, kwErr, chipBox),
    h('datalist', { id: 'skill-names' }, skills.map((s) => h('option', { value: s.name }))),
    h('div', { class: 'field', style: 'max-width:320px' }, h('label', { for: 'plat' }, 'Platform'),
      h('select', { class: 'select', id: 'plat', onChange: (e) => { platform = e.target.value; } }, [['ALL', 'Both platforms'], ['UDEMY', 'Udemy only'], ['COURSERA', 'Coursera only']].map(([v, l]) => h('option', { value: v }, l)))),
    h('div', { class: 'row' }, runBtn, allBtn), results);

  root.append(panel,
    h('div', { class: 'section-title' }, h('h2', {}, 'Course catalog'), h('button', { class: 'btn btn-secondary btn-sm', type: 'button', onClick: () => edit(null) }, icon('plus'), 'Add course')),
    h('div', { class: 'toolbar' }, searchBox('Search title or instructor', (v) => { cat.q = v; cat.page = 1; loadCatalog(); }),
      filterSelect('Platform', [['', 'All'], ...PLATFORMS], (v) => { cat.platform = v; cat.page = 1; loadCatalog(); }),
      filterSelect('Difficulty', [['', 'Any'], ['BEGINNER', 'Beginner'], ['INTERMEDIATE', 'Intermediate'], ['ADVANCED', 'Advanced']], (v) => { cat.difficulty = v; cat.page = 1; loadCatalog(); }),
      filterSelect('Price', [['', 'Any'], ['true', 'Free only']], (v) => { cat.free = v; cat.page = 1; loadCatalog(); })),
    catalog, h('div', { class: 'section-title' }, h('h2', {}, 'Synchronization history')), history);
  await Promise.all([loadCatalog(), loadHistory()]);
  if (params?.focusSync) { panel.scrollIntoView({ block: 'start' }); panel.focus({ preventScroll: true }); }
}
