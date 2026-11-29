import { h, icon, clear, refreshIcons, skeleton, errorState, emptyState } from '../../shared/dom.js';
import { api } from '../../shared/api.js';
import { toastSuccess } from '../../shared/toast.js';
import { confirmDialog } from '../../shared/modal.js';
import { formModal, iconBtn, guard } from '../kit.js';

const PHASE_TITLES = ['Foundations', 'Core Skills', 'Build', 'Job-Ready'];
const TYPES = [['LEARN', 'Learn'], ['PRACTICE', 'Practice'], ['CHECK', 'Check (quiz)'], ['BUILD', 'Build (project)']];

export async function render(root) {
  const { data: rolesRes } = await api.get('/api/admin/roles', { limit: 100 });
  const { data: skillsRes } = await api.get('/api/admin/skills', { limit: 200 });
  const roles = rolesRes.roles, skills = skillsRes.skills;
  let roleId = roles[0]?._id;
  const body = h('div', { 'aria-live': 'polite' });
  if (!roles.length) { root.append(emptyState('No roles yet', 'Create a role first, then build its roadmap here.')); return; }

  const phaseFields = [{ name: 'title', label: 'Title', required: true }, { name: 'description', label: 'Description', type: 'textarea', rows: 3 },
    { name: 'unlockThresholdPct', label: 'Unlock threshold (% of tasks)', type: 'number', min: 0, max: 100, step: 1 }, { name: 'requiresGithubRepo', label: 'Require a public GitHub repository to pass this phase', type: 'checkbox' }];
  const itemFields = [
    { name: 'title', label: 'Title', required: true }, { name: 'itemType', label: 'Type', type: 'select', options: TYPES },
    { name: 'skillId', label: 'Skill', type: 'select', options: [['', '- none -'], ...skills.map((s) => [s._id, `${s.name} (${s.category})`])] },
    { name: 'estimatedHours', label: 'Estimated hours', type: 'number', min: 0.25, max: 200, step: 0.25 },
    { name: 'primaryResourceName', label: 'Resource name' }, { name: 'primaryResourceUrl', label: 'Resource URL', type: 'url' },
    { name: 'projectBrief', label: 'Project brief', type: 'textarea', rows: 4, showIf: { name: 'itemType', in: ['BUILD'] } },
    { name: 'quizQuestions', label: 'Quiz questions', type: 'list', addLabel: 'Add question', showIf: { name: 'itemType', in: ['CHECK'] },
      sub: [{ name: 'question', label: 'Question' }, { name: 'options', label: 'Options (one per line)', type: 'lines', rows: 3 }, { name: 'correctIndex', label: 'Correct option number (0 = first)', type: 'number', min: 0, step: 1 }] }
  ];

  async function load() {
    clear(body); body.append(skeleton(5, 24));
    try {
      const { data } = await api.get(`/api/admin/roadmaps/${roleId}`);
      clear(body);
      for (let n = 1; n <= 4; n++) {
        const p = data.phases.find((x) => x.phaseNumber === n);
        if (!p) {
          body.append(h('div', { class: 'card phase-box' }, h('div', { class: 'row between' }, h('div', {}, h('span', { class: 'eyebrow' }, `Phase ${n}`), h('p', { class: 'muted', style: 'margin:0' }, 'Not created yet.')),
            h('button', { class: 'btn btn-secondary btn-sm', type: 'button', onClick: () => formModal({ title: `Create phase ${n}`, fields: phaseFields, values: { title: PHASE_TITLES[n - 1], unlockThresholdPct: 80, requiresGithubRepo: n >= 3 },
              onSubmit: async (v) => { await api.post('/api/admin/roadmaps/phases', { ...v, roleId, phaseNumber: n }); toastSuccess('Phase created.'); load(); } }) }, icon('plus'), 'Create phase'))));
          continue;
        }
        const move = (i, d) => guard(async () => {
          const ids = p.items.map((x) => x._id); [ids[i], ids[i + d]] = [ids[i + d], ids[i]];
          await api.post(`/api/admin/roadmaps/phases/${p._id}/reorder`, { orderedIds: ids }); load();
        });
        const editItem = (it) => formModal({ title: it ? 'Edit task' : `Add task to phase ${n}`, fields: itemFields,
          values: it ? { ...it, skillId: it.skillId?._id || '', quizQuestions: (it.quizQuestions || []).map((q) => ({ ...q })) } : { itemType: 'LEARN', estimatedHours: 2, skillId: '', quizQuestions: [] },
          onSubmit: async (v) => { const payload = { ...v, skillId: v.skillId || null }; if (it) await api.patch(`/api/admin/roadmaps/items/${it._id}`, payload); else await api.post('/api/admin/roadmaps/items', { ...payload, phaseId: p._id }); toastSuccess('Task saved.'); load(); } });
        body.append(h('article', { class: 'card phase-box' },
          h('div', { class: 'row between' }, h('div', {}, h('span', { class: 'eyebrow' }, `Phase ${n}`), h('h3', { style: 'margin:2px 0' }, p.title), h('p', { class: 'muted small', style: 'margin:0' }, `Unlocks at ${p.unlockThresholdPct}% of tasks${p.requiresGithubRepo ? ' + public GitHub repository' : ''}`)),
            h('div', { class: 'row', style: '--gap:6px' }, h('button', { class: 'btn btn-secondary btn-sm', type: 'button', onClick: () => formModal({ title: `Edit phase ${n}`, fields: phaseFields, values: p, onSubmit: async (v) => { await api.patch(`/api/admin/roadmaps/phases/${p._id}`, v); toastSuccess('Phase updated.'); load(); } }) }, icon('pencil'), 'Edit phase'),
              h('button', { class: 'btn btn-primary btn-sm', type: 'button', onClick: () => editItem(null) }, icon('plus'), 'Add task'))),
          p.items.length ? h('div', { style: 'margin-top:8px' }, p.items.map((it, i) => h('div', { class: 'item-row' },
            h('div', {}, h('strong', {}, it.title), h('div', { class: 'meta' }, `${it.itemType} \u00B7 ${it.estimatedHours} h${it.skillId ? ` \u00B7 ${it.skillId.name}` : ''}${it.itemType === 'CHECK' ? ` \u00B7 ${it.quizQuestions.length} question(s)` : ''}`)),
            h('div', { class: 'row', style: '--gap:4px' },
              h('button', { type: 'button', class: 'btn btn-ghost btn-sm', disabled: i === 0, 'aria-label': `Move ${it.title} up`, onClick: () => move(i, -1) }, icon('arrow-up')),
              h('button', { type: 'button', class: 'btn btn-ghost btn-sm', disabled: i === p.items.length - 1, 'aria-label': `Move ${it.title} down`, onClick: () => move(i, 1) }, icon('arrow-down')),
              iconBtn('pencil', 'Edit task', () => editItem(it)),
              iconBtn('trash-2', 'Delete task', async () => { if (await confirmDialog({ title: 'Delete task?', message: `"${it.title}" will be removed from the roadmap, from every user's completed tasks and from their automatic calendar blocks.`, confirmLabel: 'Delete', danger: true })) guard(async () => { await api.del(`/api/admin/roadmaps/items/${it._id}`); toastSuccess('Task deleted.'); load(); }); })))))
            : h('p', { class: 'muted small', style: 'margin-top:8px' }, 'No tasks in this phase yet.')));
      }
      body.append(h('p', { class: 'hint' }, 'Changing tasks does not erase users\u2019 other progress. Deleting a task removes it from users\u2019 completed lists; thresholds are re-checked when a user next changes progress or verifies the phase.'));
    } catch (e) { clear(body); body.append(errorState(e.message, load)); }
    refreshIcons();
  }

  root.append(h('div', { class: 'toolbar' }, h('div', { class: 'field grow' }, h('label', { for: 'rb-role' }, 'Role'),
    h('select', { class: 'select', id: 'rb-role', onChange: (e) => { roleId = e.target.value; load(); } }, roles.map((r) => h('option', { value: r._id }, `${r.title}${r.isPublished ? '' : ' (draft)'}`))))), body);
  await load();
}
