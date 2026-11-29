import { h, icon, clear, refreshIcons, skeleton, errorState } from '../../shared/dom.js';
import { api } from '../../shared/api.js';
import { toastSuccess } from '../../shared/toast.js';
import { confirmDialog } from '../../shared/modal.js';
import { formModal, table, pager, searchBox, filterSelect, iconBtn, guard } from '../kit.js';

const REGIONS = [{ key: 'global', label: 'Global' }, { key: 'mena', label: 'MENA' }, { key: 'northAmerica', label: 'North America' }, { key: 'europe', label: 'Europe' }, { key: 'remote', label: 'Remote' }];
const DEMAND = [{ key: 'northAmerica', label: 'North America' }, { key: 'europe', label: 'Europe' }, { key: 'mena', label: 'MENA' }, { key: 'southAsia', label: 'South Asia' }, { key: 'remote', label: 'Remote' }];

const FIELDS = [
  { name: 'title', label: 'Title', required: true }, { name: 'slug', label: 'Slug', hint: 'Lowercase letters, numbers and dashes. Leave empty to generate from the title.' },
  { name: 'category', label: 'Category', required: true }, { name: 'summary', label: 'Summary', type: 'textarea' },
  { name: 'demandLevel', label: 'Demand level', type: 'select', options: [['LOW', 'Low'], ['MEDIUM', 'Medium'], ['HIGH', 'High'], ['VERY_HIGH', 'Very high']] },
  { name: 'outlook5Yr', label: 'Five-year outlook', type: 'textarea', rows: 2 }, { name: 'entryLevelNote', label: 'Entry-level note', type: 'textarea', rows: 2 },
  { name: 'salaryRanges', label: 'Salary ranges (annual)', type: 'group', entries: REGIONS, sub: [{ name: 'min', label: 'Min', type: 'number', min: 0 }, { name: 'max', label: 'Max', type: 'number', min: 0 }, { name: 'currency', label: 'Currency' }],
    hint: 'Only enter figures you can cite in Sources. Leave blank if unknown - users will see "not yet sourced".' },
  { name: 'regionalDemand', label: 'Regional demand index (0-100)', type: 'group', scalar: true, entries: DEMAND, hint: 'Editorial relative index, not a statistic. Explain this in the data disclosure.' },
  { name: 'jobDescriptionSummary', label: 'Job description', type: 'textarea', rows: 4 }, { name: 'coreTechTags', label: 'Core technology tags', type: 'tags', hint: 'Comma-separated.' },
  { name: 'sources', label: 'Sources', type: 'list', addLabel: 'Add source', sub: [{ name: 'name', label: 'Name' }, { name: 'url', label: 'URL', type: 'url' }] },
  { name: 'dataDisclosure', label: 'Data disclosure', type: 'textarea', rows: 2 }, { name: 'isPublished', label: 'Published (visible to users)', type: 'checkbox' }
];

export async function render(root, { params }) {
  const state = { q: '', published: '', page: 1 };
  const list = h('div', { 'aria-live': 'polite' });

  function edit(role) {
    formModal({ title: role ? `Edit role: ${role.title}` : 'Create role', fields: FIELDS, values: role || { demandLevel: 'MEDIUM', isPublished: false, salaryRanges: {}, regionalDemand: {}, sources: [], coreTechTags: [] },
      onSubmit: async (v) => { if (role) await api.patch(`/api/admin/roles/${role._id}`, v); else await api.post('/api/admin/roles', v); toastSuccess(role ? 'Role updated.' : 'Role created.'); load(); } });
  }

  async function load() {
    clear(list); list.append(skeleton(5, 24));
    try {
      const { data } = await api.get('/api/admin/roles', { q: state.q, published: state.published, page: state.page, limit: 15 });
      clear(list);
      list.append(table([
        { label: 'Role', render: (r) => h('div', { class: 'title-cell' }, h('strong', {}, r.title), h('span', {}, r.slug)) },
        { label: 'Category', render: (r) => r.category }, { label: 'Demand', render: (r) => r.demandLevel.replace('_', ' ').toLowerCase() },
        { label: 'Status', render: (r) => h('span', { class: `badge ${r.isPublished ? 'badge-read' : ''}` }, r.isPublished ? 'Published' : 'Draft') },
        { label: 'Actions', cls: 'actions', render: (r) => h('div', {}, iconBtn(r.isPublished ? 'eye-off' : 'eye', r.isPublished ? 'Unpublish' : 'Publish', () => guard(async () => { await api.patch(`/api/admin/roles/${r._id}`, { isPublished: !r.isPublished }); toastSuccess(r.isPublished ? 'Unpublished.' : 'Published.'); load(); })),
          iconBtn('pencil', 'Edit', () => edit(r)),
          iconBtn('trash-2', 'Delete', async () => { if (await confirmDialog({ title: 'Delete role?', message: `"${r.title}" and its roadmap (phases and tasks) will be permanently deleted. Roles chosen by users cannot be deleted - unpublish them instead.`, confirmLabel: 'Delete', danger: true })) guard(async () => { await api.del(`/api/admin/roles/${r._id}`); toastSuccess('Role deleted.'); load(); }); })) },
      ], data.roles, { empty: 'No roles match. Create the first one.' }), pager(data.pagination, (p) => { state.page = p; load(); }));
    } catch (e) { clear(list); list.append(errorState(e.message, load)); }
    refreshIcons();
  }

  root.append(h('div', { class: 'toolbar' }, searchBox('Search by title or slug', (v) => { state.q = v; state.page = 1; load(); }),
    filterSelect('Status', [['', 'All'], ['true', 'Published'], ['false', 'Drafts']], (v) => { state.published = v; state.page = 1; load(); }),
    h('button', { class: 'btn btn-primary', type: 'button', onClick: () => edit(null) }, icon('plus'), 'New role')), list);
  await load();
  if (params?.create) edit(null);
}
