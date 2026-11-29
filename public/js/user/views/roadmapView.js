import { h, icon, clear, refreshIcons, emptyState, put } from '../../shared/dom.js';
import { api } from '../../shared/api.js';
import { openModal } from '../../shared/modal.js';
import { toastError, toastSuccess } from '../../shared/toast.js';
import { progressCard } from '../components/progressCard.js';
import { openCourseDrawer } from '../components/courseDrawer.js';
import { openScheduleModal } from '../components/scheduleModal.js';

const TYPE = { LEARN: ['book-open', 'Learn'], PRACTICE: ['dumbbell', 'Practice'], CHECK: ['circle-help', 'Check'], BUILD: ['hammer', 'Build'] };

export async function render(root, { navigate }) {
  document.title = 'My roadmap | CareerLens';
  let view = (await api.get('/api/roadmap')).data;

  if (!view.role) {
    root.append(h('div', { class: 'container page' }, emptyState('No roadmap yet', 'Choose a target role and tell us what you know to generate your personalized roadmap.',
      h('a', { class: 'btn btn-primary', href: '/onboarding' }, 'Create my roadmap'))));
    return;
  }
  const holder = h('div', {});

  function merge(res) {
    res.phases.forEach((rp) => { const p = view.phases.find((x) => x.id === rp.id); if (p) { p.progress = rp.progress; p.gate = rp.gate; } });
    if (res.totalProgress) view.totalProgress = res.totalProgress;
    draw();
  }

  async function toggle(it, input) {
    input.disabled = true;
    try { const { data } = await api.patch(`/api/roadmap/items/${it.id}/toggle`); it.completed = data.completed; merge(data); }
    catch (e) { input.checked = !input.checked; input.disabled = false; toastError(e.message); }
  }

  function openQuiz(p, it) {
    const answers = new Array(it.quizQuestions.length).fill(null);
    const result = h('div', { 'aria-live': 'polite' });
    const form = h('form', { novalidate: true }, result, it.quizQuestions.map((q, qi) =>
      h('div', { class: 'quiz-q' }, h('fieldset', {}, h('legend', {}, `${qi + 1}. ${q.question}`),
        q.options.map((o, oi) => h('label', { class: 'check' }, h('input', { type: 'radio', name: `q${qi}`, value: String(oi), onChange: () => { answers[qi] = oi; } }), o))))));
    const m = openModal({
      title: it.title, content: form,
      actions: [{ label: 'Close' }, { label: 'Submit answers', variant: 'primary', closes: false, onClick: async () => {
        if (answers.some((a) => a === null)) { result.replaceChildren(h('div', { class: 'quiz-result fail' }, 'Answer every question first.')); return false; }
        try {
          const { data } = await api.post(`/api/roadmap/items/${it.id}/quiz`, { answers });
          const r = data;
          result.replaceChildren(h('div', { class: `quiz-result ${r.passed ? 'pass' : 'fail'}` },
            `${r.score}/${r.total} correct (${r.percent}%). `, r.passed ? 'Passed - this check is complete.' : `You need ${r.passMark}% to pass. Review the material and try again.`,
            h('div', { class: 'small', style: 'margin-top:6px' }, r.results.map((ok, i) => `Q${i + 1}: ${ok ? 'correct' : 'incorrect'}`).join('  |  '))));
          if (r.passed) { it.completed = true; view.totalProgress = r.totalProgress; await reload(); setTimeout(() => m.close(), 1200); }
        } catch (e) { result.replaceChildren(h('div', { class: 'quiz-result fail' }, e.message)); }
        return false;
      } }]
    });
  }

  function openBuild(p, it, locked) {
    openModal({
      title: it.title, wide: true,
      content: h('div', { class: 'stack' }, h('p', {}, it.projectBrief || 'No brief provided.'),
        h('p', { class: 'muted small' }, `Estimated time: ${it.estimatedHours} h.`, p.requiresGithubRepo ? ' This phase requires the project to be published in a public GitHub repository before you can pass the readiness gate.' : ''),
        it.primaryResourceUrl ? h('a', { href: it.primaryResourceUrl, target: '_blank', rel: 'noopener noreferrer' }, it.primaryResourceName || 'Resource') : null),
      actions: [{ label: 'Close' }, it.completed || locked ? null : { label: 'Mark as complete', variant: 'primary', closes: false, onClick: async (_e, { close }) => {
        try { const { data } = await api.patch(`/api/roadmap/items/${it.id}/toggle`); it.completed = data.completed; merge(data); close(); } catch (e) { toastError(e.message); }
        return false;
      } }].filter(Boolean)
    });
  }

  async function openSources(p) {
    const res = new Map();
    p.items.filter((i) => i.primaryResourceUrl).forEach((i) => res.set(i.primaryResourceUrl, i.primaryResourceName || i.primaryResourceUrl));
    const list = h('ul', { class: 'gap-list' }, [...res].map(([u, n]) => h('li', {}, h('a', { href: u, target: '_blank', rel: 'noopener noreferrer' }, n), icon('external-link'))));
    const roleSources = h('div', {});
    openModal({ title: `Sources: ${p.title}`, content: h('div', { class: 'stack' }, h('h3', {}, 'Learning resources in this phase'), res.size ? list : h('p', { class: 'muted' }, 'No resources linked.'), roleSources), actions: [{ label: 'Close', variant: 'primary' }] });
    refreshIcons();
    try {
      const { data } = await api.get(`/api/roles/${view.role.slug}`);
      const src = data.role.sources || [];
      if (src.length) roleSources.append(h('h3', {}, 'Role research sources'), h('ul', { class: 'gap-list' }, src.map((s) => h('li', {}, h('a', { href: s.url, target: '_blank', rel: 'noopener noreferrer' }, s.name), icon('external-link')))));
      refreshIcons();
    } catch { /* role sources are optional */ }
  }

  function gateBox(p) {
    const g = p.gate;
    if (g.isPassed) return h('div', { class: 'gate passed' }, icon('badge-check'), h('strong', {}, 'Readiness gate passed'),
      g.githubRepoUrl ? h('a', { href: g.githubRepoUrl, target: '_blank', rel: 'noopener noreferrer' }, 'View repository') : null);
    const pr = p.progress;
    const req = (ok, text) => h('li', { class: ok ? 'ok' : '' }, icon(ok ? 'circle-check' : 'circle'), text);
    const repo = h('input', { class: 'input', id: `repo-${p.id}`, type: 'url', placeholder: 'https://github.com/you/your-project', value: g.githubRepoUrl || '', disabled: !g.isUnlocked });
    const err = h('p', { class: 'field-error', role: 'alert' });
    const btn = h('button', { type: 'button', class: 'btn btn-primary', disabled: !g.isUnlocked, onClick: async () => {
      err.textContent = ''; btn.disabled = true;
      try {
        const { data } = await api.post(`/api/roadmap/phases/${p.id}/verify`, { githubRepoUrl: repo.value.trim() });
        toastSuccess(`${p.title} passed. Next phase unlocked.`); merge(data);
      } catch (e) { err.textContent = e.message; btn.disabled = false; }
    } }, 'Verify and pass this phase');
    return h('div', { class: 'gate' }, h('strong', {}, 'Readiness gate'),
      h('ul', {}, req(pr.percent >= p.unlockThresholdPct, `Complete at least ${p.unlockThresholdPct}% of tasks (now ${pr.percent}%)`),
        req(pr.checksPassed, 'Pass every knowledge check'),
        p.requiresGithubRepo ? req(false, 'Publish your project in a public GitHub repository') : null),
      p.requiresGithubRepo ? h('div', { class: 'field' }, h('label', { for: `repo-${p.id}` }, 'Public GitHub repository URL'), repo) : null, err, btn,
      h('p', { class: 'hint', style: 'margin-top:8px' }, 'The server re-checks every condition when you verify.'));
  }

  function taskRow(p, it, locked) {
    const [ic, label] = TYPE[it.itemType] || TYPE.LEARN;
    const control = it.itemType === 'CHECK'
      ? h('span', { class: it.completed ? 'badge badge-read' : 'badge' }, it.completed ? 'Passed' : 'Quiz')
      : h('input', { type: 'checkbox', checked: it.completed, disabled: locked, 'aria-label': `Mark "${it.title}" as complete`, onChange: (e) => toggle(it, e.target) });
    const actions = [];
    if (it.itemType === 'CHECK') actions.push(h('button', { type: 'button', class: 'btn btn-secondary btn-sm', disabled: locked, onClick: () => openQuiz(p, it) }, it.completed ? 'Retake quiz' : 'Take quiz'));
    if (it.itemType === 'BUILD') actions.push(h('button', { type: 'button', class: 'btn btn-secondary btn-sm', onClick: () => openBuild(p, it, locked) }, 'Project brief'));
    if (it.skill) actions.push(h('button', { type: 'button', class: 'btn btn-ghost btn-sm', onClick: () => openCourseDrawer({ skillSlug: it.skill.slug, skillName: it.skill.name }) }, icon('graduation-cap'), 'Courses'));
    if (!it.completed) actions.push(h('button', { type: 'button', class: 'btn btn-ghost btn-sm', disabled: locked, onClick: () => openScheduleModal({ title: it.title, roadmapItemId: it.id, defaultMinutes: Math.min(120, it.estimatedHours * 60) }) }, icon('calendar-plus'), 'Add to calendar'));
    return h('li', { class: `task${it.completed ? ' done' : ''}` }, control,
      h('div', { class: 'task-main' }, h('div', { class: 'task-title' }, it.title),
        h('div', { class: 'task-meta' }, h('span', { class: 'badge badge-brand' }, icon(ic), label), it.skill ? h('span', {}, it.skill.name) : null, h('span', {}, `${it.estimatedHours} h`),
          it.primaryResourceUrl ? h('a', { href: it.primaryResourceUrl, target: '_blank', rel: 'noopener noreferrer' }, it.primaryResourceName || 'Resource') : null)),
      h('div', { class: 'task-actions' }, actions));
  }

  function phaseCard(p) {
    const locked = !p.gate.isUnlocked;
    return h('article', { class: `card phase${locked ? ' locked' : ''}`, id: `phase-${p.phaseNumber}`, 'aria-labelledby': `ph-${p.id}` },
      h('div', { class: 'phase-head' },
        h('div', {}, h('span', { class: 'eyebrow' }, `Phase ${p.phaseNumber}`), h('h2', { id: `ph-${p.id}` }, p.title), h('p', { class: 'muted', style: 'margin:0' }, p.description)),
        h('div', { class: 'row' },
          h('span', { class: `badge ${p.gate.isPassed ? 'badge-read' : locked ? '' : 'badge-brand'}` }, icon(p.gate.isPassed ? 'badge-check' : locked ? 'lock' : 'lock-open'), p.gate.isPassed ? 'Passed' : locked ? 'Locked' : 'In progress'),
          h('button', { type: 'button', class: 'btn btn-ghost btn-sm', onClick: () => openSources(p) }, icon('book-open'), 'Sources'))),
      h('div', { class: 'row between small' }, h('span', { class: 'muted' }, `${p.progress.done} of ${p.progress.total} tasks`), h('strong', {}, `${p.progress.percent}%`)),
      h('div', { class: 'progress', role: 'progressbar', 'aria-valuenow': String(p.progress.percent), 'aria-valuemin': '0', 'aria-valuemax': '100' }, h('span', { style: `width:${p.progress.percent}%` })),
      locked ? h('p', { class: 'hint', style: 'margin-top:10px' }, `Pass Phase ${p.phaseNumber - 1} to unlock these tasks.`) : null,
      h('ul', { class: 'task-list' }, p.items.map((it) => taskRow(p, it, locked))), gateBox(p));
  }

  function draw() {
    const t = view.totalProgress;
    clear(holder);
    put(holder,
      h('div', { class: 'kpi-grid', style: 'margin-bottom:24px' },
        progressCard({ title: 'Overall progress', percent: t.percent, detail: `${t.done} of ${t.items} tasks complete` }),
        h('div', { class: 'card kpi' }, h('p', { class: 'kpi-label' }, 'Estimated hours left'), h('p', { class: 'kpi-value' }, String(t.hoursRemaining)), h('p', { class: 'kpi-note' }, 'From task hour estimates')),
        h('div', { class: 'card kpi' }, h('p', { class: 'kpi-label' }, 'Skill gaps'), h('p', { class: 'kpi-value' }, String(view.gaps?.length ?? 0)), h('p', { class: 'kpi-note' }, (view.gaps || []).slice(0, 3).map((g) => g.skill.name).join(', ') || 'None below Intermediate'))),
      view.phases.map(phaseCard));
    refreshIcons();
  }

  async function reload() {
    const fresh = (await api.get('/api/roadmap')).data;
    view = fresh; draw();
  }

  root.append(h('div', { class: 'container page' },
    h('div', { class: 'page-head row between' }, h('div', {}, h('span', { class: 'eyebrow' }, 'Roadmap'), h('h1', {}, view.role.title), h('p', {}, 'Complete tasks, pass the checks and publish your projects. Each phase unlocks the next.')),
      h('a', { class: 'btn btn-secondary', href: '/onboarding' }, icon('sliders-horizontal'), 'Edit skills and goals')),
    holder));
  draw();
}
