import { h, icon, clear, refreshIcons, browserTz } from '../../shared/dom.js';
import { api } from '../../shared/api.js';
import { loadSession, state } from '../state.js';
import { toastError, toastSuccess } from '../../shared/toast.js';

const REGIONS = ['Global', 'MENA', 'North America', 'Europe', 'South Asia', 'Remote'];
const LEVELS = [['BEGINNER', 'Beginner'], ['INTERMEDIATE', 'Intermediate'], ['ADVANCED', 'Advanced']];

function resultView(data, navigate) {
  const t = data.totalProgress;
  return h('div', { class: 'stack', style: '--gap:20px' },
    h('div', { class: 'alert alert-info' }, `Your roadmap for ${data.role.title} is ready.`),
    h('div', { class: 'kpi-grid' },
      h('div', { class: 'card kpi' }, h('p', { class: 'kpi-label' }, 'Roadmap completion'), h('p', { class: 'kpi-value' }, `${t.percent}%`), h('p', { class: 'kpi-note' }, `${t.done} of ${t.items} tasks done`)),
      h('div', { class: 'card kpi' }, h('p', { class: 'kpi-label' }, 'Estimated hours left'), h('p', { class: 'kpi-value' }, String(t.hoursRemaining)), h('p', { class: 'kpi-note' }, 'From task hour estimates')),
      h('div', { class: 'card kpi' }, h('p', { class: 'kpi-label' }, 'Marked complete from your skills'), h('p', { class: 'kpi-value' }, String(data.autoCompleted)), h('p', { class: 'kpi-note' }, 'Intermediate+ skills only')),
      h('div', { class: 'card kpi' }, h('p', { class: 'kpi-label' }, 'Study blocks scheduled'), h('p', { class: 'kpi-value' }, String(data.schedule?.created ?? 0)), h('p', { class: 'kpi-note' }, 'Your edits are never overwritten'))),
    h('div', { class: 'result-grid' },
      h('div', { class: 'card' }, h('h3', {}, 'Your skill gaps'),
        data.gaps.length ? h('ul', { class: 'gap-list' }, data.gaps.map((g) => h('li', {}, h('span', {}, h('strong', {}, g.skill.name), h('span', { class: 'muted small' }, ` - level: ${g.level.toLowerCase()}`)), h('span', { class: 'muted small' }, `${g.remainingHours} h`))))
          : h('p', { class: 'muted' }, 'No significant gaps found. Focus on projects.')),
      h('div', { class: 'card' },
        h('div', { class: 'row between' }, h('h3', {}, 'Study suggestions'),
          h('span', { class: 'badge badge-brand' }, data.recommendations.source === 'ai' ? `AI-generated (${data.recommendations.model})` : 'Rules-based')),
        h('ul', { class: 'gap-list', style: 'margin-top:8px' }, data.recommendations.items.map((i) => h('li', {}, h('span', { class: 'small' }, i.text)))),
        data.recommendations.note ? h('p', { class: 'hint' }, data.recommendations.note) : null,
        h('p', { class: 'disclosure' }, data.recommendations.disclaimer))),
    h('div', { class: 'row' },
      h('a', { class: 'btn btn-primary', href: '/roadmap' }, 'Open my roadmap', icon('arrow-right')),
      h('a', { class: 'btn btn-secondary', href: '/calendar' }, 'View study calendar')));
}

export async function render(root, { query, navigate }) {
  document.title = 'Set up your roadmap | CareerLens';
  const [rolesRes, skillsRes] = await Promise.all([api.get('/api/roles'), api.get('/api/skills')]);
  const roles = rolesRes.data.roles, skills = skillsRes.data.skills;
  const user = state.user;

  const known = new Map((user.skills || []).filter((s) => s.skillId?.slug).map((s) => [s.skillId.slug, s.proficiency]));
  let roleSlug = query.get('role') || user.targetRoleId?.slug || '';
  let region = user.region || 'Global';
  let hours = user.weeklyStudyHours || 10;

  const msg = h('div', { class: 'alert alert-error hidden', role: 'alert' });
  const resultBox = h('div', { 'aria-live': 'polite' });
  const submit = h('button', { class: 'btn btn-primary btn-lg', type: 'submit' }, 'Generate my roadmap', icon('wand-sparkles'));

  const roleCards = roles.map((r) => h('label', { class: 'role-option' },
    h('input', { type: 'radio', name: 'role', value: r.slug, checked: r.slug === roleSlug, onChange: () => { roleSlug = r.slug; } }),
    h('strong', {}, r.title), h('span', { class: 'muted small' }, r.summary)));

  const groups = [...new Set(skills.map((s) => s.category))].map((cat) => h('div', { class: 'skill-group' }, h('h4', {}, cat),
    h('div', { class: 'skill-rows' }, skills.filter((s) => s.category === cat).map((s) => {
      const sel = h('select', { class: 'select', 'aria-label': `${s.name} level`, disabled: !known.has(s.slug), onChange: (e) => known.set(s.slug, e.target.value) },
        LEVELS.map(([v, l]) => h('option', { value: v, selected: (known.get(s.slug) || 'BEGINNER') === v }, l)));
      const cb = h('input', { type: 'checkbox', checked: known.has(s.slug), onChange: (e) => {
        if (e.target.checked) { known.set(s.slug, sel.value); sel.disabled = false; } else { known.delete(s.slug); sel.disabled = true; }
      } });
      return h('div', { class: 'skill-row' }, h('label', { class: 'check' }, cb, s.name), sel);
    }))));

  const form = h('form', { novalidate: true }, msg,
    h('section', { class: 'form-section' }, h('h2', {}, '1. Choose your target role'), roles.length ? h('div', { class: 'role-cards', role: 'radiogroup', 'aria-label': 'Target role' }, roleCards) : h('p', { class: 'muted' }, 'No roles available yet. Run the seed script.')),
    h('section', { class: 'form-section' }, h('h2', {}, '2. Region and time'),
      h('div', { class: 'auth-grid-2', style: 'max-width:520px' },
        h('div', { class: 'field' }, h('label', { for: 'ob-region' }, 'Target region'), h('select', { class: 'select', id: 'ob-region', onChange: (e) => { region = e.target.value; } }, REGIONS.map((r) => h('option', { value: r, selected: r === region }, r)))),
        h('div', { class: 'field' }, h('label', { for: 'ob-hours' }, 'Study hours per week'), h('input', { class: 'input', id: 'ob-hours', type: 'number', min: '1', max: '80', value: String(hours), onInput: (e) => { hours = Number(e.target.value); } })))),
    h('section', { class: 'form-section' }, h('h2', {}, '3. What do you already know?'), h('p', { class: 'muted' }, 'Tick a skill and choose your honest level. Intermediate and Advanced skills mark matching learning tasks as done; knowledge checks and projects always have to be completed.'), groups),
    submit);

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    msg.classList.add('hidden');
    if (!roleSlug) { msg.textContent = 'Choose a target role first.'; msg.classList.remove('hidden'); return; }
    if (!Number.isFinite(hours) || hours < 1 || hours > 80) { msg.textContent = 'Study hours must be between 1 and 80.'; msg.classList.remove('hidden'); return; }
    submit.disabled = true; submit.textContent = 'Generating...';
    try {
      const { data } = await api.post('/api/roadmap/generate', {
        roleSlug, region, weeklyStudyHours: hours, timezone: browserTz(),
        skills: [...known.entries()].map(([skillSlug, proficiency]) => ({ skillSlug, proficiency }))
      });
      await loadSession();
      toastSuccess('Roadmap generated.');
      clear(resultBox); resultBox.append(resultView(data, navigate)); refreshIcons();
      resultBox.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } catch (err) { msg.textContent = err.message; msg.classList.remove('hidden'); toastError(err.message); }
    finally { submit.disabled = false; submit.replaceChildren('Generate my roadmap', icon('wand-sparkles')); refreshIcons(); }
  });

  root.append(h('div', { class: 'container page' },
    h('div', { class: 'page-head' }, h('span', { class: 'eyebrow' }, 'Onboarding'), h('h1', {}, 'Set up your roadmap'), h('p', {}, 'Answer three quick questions. You can come back and change them any time - your completed tasks are kept when the role stays the same.')),
    form, h('div', { style: 'margin-top:32px' }, resultBox)));
  refreshIcons();
}
