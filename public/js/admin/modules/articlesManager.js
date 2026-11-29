import { h, icon, clear, refreshIcons, skeleton, errorState } from '../../shared/dom.js';
import { api } from '../../shared/api.js';
import { toastSuccess } from '../../shared/toast.js';
import { confirmDialog } from '../../shared/modal.js';
import { formModal, table, pager, searchBox, filterSelect, iconBtn, guard } from '../kit.js';

const FIELDS = [
  { name: 'title', label: 'Title', required: true }, { name: 'targetRoleSlug', label: 'Target role slug', hint: 'Optional, e.g. backend-nodejs-developer.' },
  { name: 'verdict', label: 'Verdict', type: 'select', options: [['READ', 'Read'], ['SKIM', 'Skim'], ['SKIP', 'Skip']] },
  { name: 'verdictReason', label: 'Relevance explanation', type: 'textarea', rows: 2, hint: 'Why this verdict?' },
  { name: 'summary', label: 'Summary', type: 'textarea', rows: 4 }, { name: 'keyTakeaways', label: 'Key takeaways', type: 'lines', hint: 'One per line.' },
  { name: 'sourceName', label: 'Source name' }, { name: 'sourceUrl', label: 'Source URL', type: 'url', required: true },
  { name: 'readTimeMinutes', label: 'Reading time (minutes)', type: 'number', min: 1, step: 1 }, { name: 'isPublished', label: 'Published', type: 'checkbox' }
];
const VB = { READ: 'badge-read', SKIM: 'badge-skim', SKIP: 'badge-skip' };

export async function render(root, { params }) {
  const state = { q: '', verdict: '', published: '', page: 1 };
  const list = h('div', { 'aria-live': 'polite' });
  const edit = (a) => formModal({ title: a ? 'Edit article' : 'Create article', fields: FIELDS, values: a || { verdict: 'READ', readTimeMinutes: 5, isPublished: false, keyTakeaways: [] },
    onSubmit: async (v) => { if (a) await api.patch(`/api/admin/articles/${a._id}`, v); else await api.post('/api/admin/articles', v); toastSuccess('Saved.'); load(); } });

  async function load() {
    clear(list); list.append(skeleton(5, 24));
    try {
      const { data } = await api.get('/api/admin/articles', { q: state.q, verdict: state.verdict, published: state.published, page: state.page, limit: 15 });
      clear(list);
      list.append(table([
        { label: 'Article', render: (a) => h('div', { class: 'title-cell' }, h('strong', {}, a.title), h('span', {}, `${a.sourceName || 'Unknown source'} \u00B7 ${a.readTimeMinutes} min`)) },
        { label: 'Verdict', render: (a) => h('span', { class: `badge ${VB[a.verdict]}` }, a.verdict) }, { label: 'Role', render: (a) => a.targetRoleSlug || '-' },
        { label: 'Status', render: (a) => h('span', { class: `badge ${a.isPublished ? 'badge-read' : ''}` }, a.isPublished ? 'Published' : 'Draft') },
        { label: 'Actions', cls: 'actions', render: (a) => h('div', {}, iconBtn(a.isPublished ? 'eye-off' : 'eye', a.isPublished ? 'Unpublish' : 'Publish', () => guard(async () => { await api.patch(`/api/admin/articles/${a._id}`, { isPublished: !a.isPublished }); toastSuccess(a.isPublished ? 'Unpublished.' : 'Published.'); load(); })),
          iconBtn('pencil', 'Edit', () => edit(a)),
          iconBtn('trash-2', 'Delete', async () => { if (await confirmDialog({ title: 'Delete article?', message: `"${a.title}" will be deleted and removed from users' bookmarks.`, confirmLabel: 'Delete', danger: true })) guard(async () => { await api.del(`/api/admin/articles/${a._id}`); toastSuccess('Article deleted.'); load(); }); })) }
      ], data.articles, { empty: 'No articles match.' }), pager(data.pagination, (p) => { state.page = p; load(); }));
    } catch (e) { clear(list); list.append(errorState(e.message, load)); }
    refreshIcons();
  }
  root.append(h('div', { class: 'toolbar' }, searchBox('Search by title', (v) => { state.q = v; state.page = 1; load(); }),
    filterSelect('Verdict', [['', 'All'], ['READ', 'Read'], ['SKIM', 'Skim'], ['SKIP', 'Skip']], (v) => { state.verdict = v; state.page = 1; load(); }),
    filterSelect('Status', [['', 'All'], ['true', 'Published'], ['false', 'Drafts']], (v) => { state.published = v; state.page = 1; load(); }),
    h('button', { class: 'btn btn-primary', type: 'button', onClick: () => edit(null) }, icon('plus'), 'New article')), list);
  await load();
  if (params?.create) edit(null);
}
