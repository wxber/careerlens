import { h, icon, clear, refreshIcons, skeleton, errorState } from '../../shared/dom.js';
import { api } from '../../shared/api.js';
import { toastSuccess } from '../../shared/toast.js';
import { confirmDialog } from '../../shared/modal.js';
import { formModal, table, pager, searchBox, filterSelect, iconBtn, guard } from '../kit.js';

const CATS = ['Backend', 'Database', 'Frontend', 'DevOps', 'AI/ML', 'Data'];
const FIELDS = [{ name: 'name', label: 'Name', required: true }, { name: 'slug', label: 'Canonical slug', hint: 'Used by roadmaps, user profiles and course tags. Renaming it updates course tags automatically.' },
  { name: 'category', label: 'Category', type: 'select', options: CATS.map((c) => [c, c]) }];

export async function render(root) {
  const state = { q: '', category: '', page: 1 };
  const list = h('div', { 'aria-live': 'polite' });

  async function remove(s) {
    if (!(await confirmDialog({ title: 'Delete skill?', message: `"${s.name}" will be deleted.`, confirmLabel: 'Delete', danger: true }))) return;
    try { await api.del(`/api/admin/skills/${s._id}`); toastSuccess('Skill deleted.'); load(); }
    catch (e) {
      const use = e.errors?.find((x) => x.code === 'IN_USE');
      if (e.status === 409 && use) { // explicit, safe confirmation before detaching references
        if (await confirmDialog({ title: 'Skill is in use', message: `${e.message} Roadmap tasks keep existing but lose this skill; user profiles drop it.`, confirmLabel: 'Remove and detach', danger: true }))
          guard(async () => { const { data } = await api.del(`/api/admin/skills/${s._id}?force=true`); toastSuccess(`Deleted. Detached from ${data.detachedItems} task(s) and ${data.detachedUsers} profile(s).`); load(); });
      } else guard(async () => { throw e; });
    }
  }
  const edit = (s) => formModal({ title: s ? 'Edit skill' : 'Create skill', fields: FIELDS, values: s || { category: 'Backend' },
    onSubmit: async (v) => { if (s) await api.patch(`/api/admin/skills/${s._id}`, v); else await api.post('/api/admin/skills', v); toastSuccess('Saved.'); load(); } });

  async function load() {
    clear(list); list.append(skeleton(5, 24));
    try {
      const { data } = await api.get('/api/admin/skills', { q: state.q, category: state.category, page: state.page, limit: 25 });
      clear(list);
      list.append(table([{ label: 'Skill', render: (s) => h('strong', {}, s.name) }, { label: 'Slug', render: (s) => h('code', {}, s.slug) }, { label: 'Category', render: (s) => h('span', { class: 'badge badge-brand' }, s.category) },
        { label: 'Actions', cls: 'actions', render: (s) => h('div', {}, iconBtn('pencil', 'Edit', () => edit(s)), iconBtn('trash-2', 'Delete', () => remove(s))) }], data.skills, { empty: 'No skills match.' }), pager(data.pagination, (p) => { state.page = p; load(); }));
    } catch (e) { clear(list); list.append(errorState(e.message, load)); }
    refreshIcons();
  }
  root.append(h('div', { class: 'toolbar' }, searchBox('Search skills', (v) => { state.q = v; state.page = 1; load(); }),
    filterSelect('Category', [['', 'All'], ...CATS.map((c) => [c, c])], (v) => { state.category = v; state.page = 1; load(); }),
    h('button', { class: 'btn btn-primary', type: 'button', onClick: () => edit(null) }, icon('plus'), 'New skill')), list);
  await load();
}
