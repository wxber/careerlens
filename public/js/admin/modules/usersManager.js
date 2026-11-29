import { h, clear, refreshIcons, skeleton, errorState } from '../../shared/dom.js';
import { api } from '../../shared/api.js';
import { toastSuccess } from '../../shared/toast.js';
import { confirmDialog } from '../../shared/modal.js';
import { table, pager, searchBox, filterSelect, when, guard } from '../kit.js';

export async function render(root, { user: me }) {
  const state = { q: '', role: '', status: '', page: 1 };
  const list = h('div', { 'aria-live': 'polite' });

  // Every action is confirmed here AND re-authorised on the server (last-admin / self-lockout rules live there)
  async function act({ title, message, confirmLabel, danger, request, done }) {
    if (!(await confirmDialog({ title, message, confirmLabel, danger }))) return;
    guard(async () => { await request(); toastSuccess(done); load(); });
  }

  async function load() {
    clear(list); list.append(skeleton(5, 24));
    try {
      const { data } = await api.get('/api/admin/users', { q: state.q, role: state.role, status: state.status, page: state.page, limit: 15 });
      clear(list);
      list.append(table([
        { label: 'User', render: (u) => h('div', { class: 'title-cell' }, h('strong', {}, u.fullName), h('span', {}, u.email)) },
        { label: 'Role', render: (u) => h('span', { class: `badge ${u.role === 'ADMIN' ? 'badge-brand' : ''}` }, u.role) },
        { label: 'Target career', render: (u) => u.targetRoleId?.title || '-' },
        { label: 'Roadmap', render: (u) => h('div', { class: 'table-progress' }, h('div', { class: 'progress', role: 'progressbar', 'aria-valuenow': String(u.roadmapCompletionPct), 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-label': `${u.fullName} roadmap completion` }, h('span', { style: `width:${u.roadmapCompletionPct}%` })), h('span', { class: 'small' }, `${u.roadmapCompletionPct}%`)) },
        { label: 'Status', render: (u) => h('span', { class: `badge ${u.isActive ? 'badge-read' : 'badge-danger'}` }, u.isActive ? 'Active' : 'Suspended') },
        { label: 'Joined', render: (u) => when(u.createdAt) },
        { label: 'Actions', cls: 'actions', render: (u) => {
          const self = String(u._id) === String(me._id);
          const b = (label, fn, variant = 'secondary') => h('button', { type: 'button', class: `btn btn-${variant} btn-sm`, disabled: self, title: self ? 'You cannot change your own account here' : null, onClick: fn }, label);
          const patch = (body) => () => api.patch(`/api/admin/users/${u._id}`, body);
          return h('div', { class: 'row', style: '--gap:6px;justify-content:flex-end' },
            u.role === 'ADMIN'
              ? b('Demote', () => act({ title: 'Demote administrator?', message: `${u.fullName} will lose access to the admin panel.`, confirmLabel: 'Demote', danger: true, request: patch({ role: 'USER' }), done: 'User demoted.' }))
              : b('Promote', () => act({ title: 'Promote to administrator?', message: `${u.fullName} will get full access to the admin panel and all data.`, confirmLabel: 'Promote', request: patch({ role: 'ADMIN' }), done: 'User promoted.' })),
            u.isActive
              ? b('Suspend', () => act({ title: 'Suspend account?', message: `${u.fullName} will be unable to log in until reactivated.`, confirmLabel: 'Suspend', danger: true, request: patch({ isActive: false }), done: 'Account suspended.' }))
              : b('Reactivate', () => act({ title: 'Reactivate account?', message: `${u.fullName} will be able to log in again.`, confirmLabel: 'Reactivate', request: patch({ isActive: true }), done: 'Account reactivated.' })),
            b('Reset progress', () => act({ title: 'Reset roadmap progress?', message: `All completed tasks and passed gates for ${u.fullName} will be cleared. Their own calendar blocks are kept.`, confirmLabel: 'Reset', danger: true, request: patch({ resetProgress: true }), done: 'Progress reset.' })),
            b('Delete', () => act({ title: 'Delete user?', message: `${u.fullName} and all of their progress and calendar data will be permanently deleted.`, confirmLabel: 'Delete', danger: true, request: () => api.del(`/api/admin/users/${u._id}`), done: 'User deleted.' }), 'danger'));
        } }
      ], data.users, { empty: 'No users match.' }), pager(data.pagination, (p) => { state.page = p; load(); }));
    } catch (e) { clear(list); list.append(errorState(e.message, load)); }
    refreshIcons();
  }
  root.append(h('div', { class: 'toolbar' }, searchBox('Search name or email', (v) => { state.q = v; state.page = 1; load(); }),
    filterSelect('Role', [['', 'All'], ['USER', 'Users'], ['ADMIN', 'Admins']], (v) => { state.role = v; state.page = 1; load(); }),
    filterSelect('Status', [['', 'All'], ['active', 'Active'], ['suspended', 'Suspended']], (v) => { state.status = v; state.page = 1; load(); })),
    list, h('p', { class: 'hint' }, 'Passwords are stored only as salted hashes and can never be viewed. The last active administrator cannot be demoted, suspended or deleted.'));
  await load();
}
