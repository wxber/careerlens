import { h, icon, refreshIcons } from '../../shared/dom.js';
import { api } from '../../shared/api.js';
import { table, when, statusBadge } from '../kit.js';

const PLATFORM = { UDEMY: 'Udemy', COURSERA: 'Coursera', OFFICIAL_DOCS: 'Official docs', PRACTICE_SITE: 'Practice sites' };

export async function render(root, { go }) {
  const { data } = await api.get('/api/admin/dashboard'); // every number below is counted from the database
  const k = data.kpis;
  const kpi = (label, value, ic) => h('div', { class: 'card kpi' }, h('div', { class: 'row between' }, h('p', { class: 'kpi-label' }, label), icon(ic)), h('p', { class: 'kpi-value' }, String(value)));
  const max = Math.max(1, ...data.platformCounts.map((p) => p.count));

  root.append(
    h('div', { class: 'kpi-grid' }, kpi('Registered users', k.users, 'users'), kpi('Published roles', k.publishedRoles, 'briefcase'), kpi('Indexed courses', k.courses, 'graduation-cap'), kpi('Published articles', k.publishedArticles, 'newspaper')),
    h('div', { class: 'section-title' }, h('h2', {}, 'Quick actions')),
    h('div', { class: 'row' },
      h('button', { class: 'btn btn-primary', type: 'button', onClick: () => go('roles', { create: true }) }, icon('plus'), 'Create role'),
      h('button', { class: 'btn btn-secondary', type: 'button', onClick: () => go('articles', { create: true }) }, icon('newspaper'), 'Publish article'),
      h('button', { class: 'btn btn-secondary', type: 'button', onClick: () => go('courses', { focusSync: true }) }, icon('refresh-cw'), 'Run course synchronization')),
    h('div', { class: 'card-grid' },
      h('div', {}, h('div', { class: 'section-title' }, h('h2', {}, 'Recent registrations')),
        table([{ label: 'Name', render: (u) => h('div', { class: 'title-cell' }, h('strong', {}, u.fullName), h('span', {}, u.email)) }, { label: 'Role', render: (u) => h('span', { class: `badge ${u.role === 'ADMIN' ? 'badge-brand' : ''}` }, u.role) }, { label: 'Joined', render: (u) => when(u.createdAt) }], data.recentUsers, { empty: 'No users yet.' })),
      h('div', {}, h('div', { class: 'section-title' }, h('h2', {}, 'Recent synchronizations')),
        table([{ label: 'Platform', render: (r) => r.platform }, { label: 'Status', render: (r) => statusBadge(r.status) }, { label: 'Started', render: (r) => when(r.startedAt) }, { label: '+/~/x', render: (r) => `${r.insertedCount}/${r.updatedCount}/${r.failedCount}` }], data.recentSync, { empty: 'No synchronizations yet.' }),
        h('p', { class: 'hint', style: 'margin-top:8px' }, 'FALLBACK means the live source was unavailable and the cached catalog was used.')),
      h('div', { class: 'card' }, h('h3', {}, 'Courses by platform'),
        data.platformCounts.length ? h('div', { class: 'bars', style: 'margin-top:12px' }, data.platformCounts.map((p) => h('div', { class: 'bar-row', style: 'display:grid;grid-template-columns:110px 1fr 36px;gap:10px;align-items:center;font-size:.875rem' },
          h('span', {}, PLATFORM[p.platform] || p.platform), h('div', { class: 'progress' }, h('span', { style: `width:${Math.round((p.count / max) * 100)}%` })), h('strong', {}, String(p.count)))))
          : h('p', { class: 'muted' }, 'No courses indexed yet.'))));
  refreshIcons();
}
