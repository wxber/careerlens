import { h, icon, $$, refreshIcons } from '../../shared/dom.js';
import { api } from '../../shared/api.js';
import { state } from '../state.js';

const PREVIEW_ROLE = 'backend-nodejs-developer';

const FEATURES = [
  { cat: 'role', icon: 'briefcase', title: 'Role intelligence', text: 'Compare tech careers with regional demand and honest notes on entry-level difficulty.' },
  { cat: 'role', icon: 'map', title: 'Personalized roadmap', text: 'A four-phase plan that skips what you already know and focuses on your gaps.' },
  { cat: 'topic', icon: 'chart-no-axes-combined', title: 'Skill-gap analysis', text: 'Tell us your skills and levels; we show what is missing for your target role.' },
  { cat: 'topic', icon: 'graduation-cap', title: 'Course discovery', text: 'Find Udemy, Coursera and official resources matched to the skills you need.' },
  { cat: 'topic', icon: 'calendar-days', title: 'Editable study calendar', text: 'A weekly plan that respects your hours. Drag blocks around; we never overwrite your edits.' },
  { cat: 'news', icon: 'newspaper', title: 'Curated reading', text: 'Short verdicts - Read, Skim or Skip - on technology articles worth your time.' }
];

const STEPS = [
  ['Pick a role and your skills', 'Choose a target career, your region and weekly hours, then mark what you already know.'],
  ['Get your roadmap', 'We compare your skills with the role and generate phases, tasks, quizzes and projects.'],
  ['Prove it and apply', 'Complete tasks, pass checks, publish projects. Phases unlock when you have shown the skill.']
];

function previewCard(preview) {
  if (!preview || !preview.items.length) {
    return h('div', { class: 'card preview-card' }, h('h3', {}, 'Roadmap preview'),
      h('p', { class: 'muted' }, 'Role data is not loaded yet. Start the server with seeded data (npm run seed) to see a live preview.'));
  }
  const total = preview.items.length;
  const bar = h('span', { style: 'width:0%' });
  const pct = h('strong', {}, '0%');
  const boxes = preview.items.map((it) => h('input', { type: 'checkbox', 'aria-label': it.title }));
  const update = () => {
    const done = boxes.filter((b) => b.checked).length;
    const p = Math.round((done / total) * 100);
    bar.style.width = `${p}%`; pct.textContent = `${p}%`;
  };
  boxes.forEach((b) => b.addEventListener('change', update));
  return h('div', { class: 'card preview-card' },
    h('div', { class: 'preview-top' },
      h('div', {}, h('h3', {}, preview.role.title), h('span', { class: 'muted small' }, preview.phase ? `Phase ${preview.phase.phaseNumber} of ${preview.totalPhases}: ${preview.phase.title}` : '')),
      h('span', { class: 'badge badge-brand' }, icon('eye'), 'Preview')),
    h('div', { class: 'row between small' }, h('span', { class: 'muted' }, 'Phase progress'), pct),
    h('div', { class: 'progress', role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': '100' }, bar),
    h('ul', { class: 'preview-list' }, preview.items.map((it, i) => h('li', {}, h('label', {}, boxes[i], h('span', {}, it.title))))),
    h('p', { class: 'preview-foot' }, 'Try it - this preview is not saved. Tasks come from the CareerLens role data',
      preview.source ? [' (source: ', h('a', { href: preview.source.url, target: '_blank', rel: 'noopener noreferrer' }, preview.source.name), ').'] : '.'));
}

export async function render(root) {
  const [rolesRes, previewRes] = await Promise.allSettled([api.get('/api/roles'), api.get(`/api/roles/${PREVIEW_ROLE}/preview`)]);
  const roles = rolesRes.status === 'fulfilled' ? rolesRes.value.data.roles : [];
  const preview = previewRes.status === 'fulfilled' ? previewRes.value.data : null;
  const sources = [...new Map(roles.flatMap((r) => r.sources || []).map((s) => [s.url, s])).values()];
  const startHref = state.user ? '/onboarding' : '/signup';

  const cards = FEATURES.map((f) => h('article', { class: 'card feature-card', dataset: { cat: f.cat } },
    h('div', { class: 'ficon' }, icon(f.icon)), h('h3', {}, f.title), h('p', {}, f.text)));
  const tabs = [['all', 'All'], ['role', 'Select Role'], ['topic', 'Select Topic'], ['news', 'News']];
  const seg = h('div', { class: 'segmented', role: 'group', 'aria-label': 'Filter features' }, tabs.map(([key, label]) =>
    h('button', { type: 'button', 'aria-pressed': String(key === 'all'), dataset: { key }, onClick: () => {
      $$('button', seg).forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.key === key)));
      cards.forEach((c) => c.classList.toggle('hidden', key !== 'all' && c.dataset.cat !== key));
    } }, label)));

  root.append(
    h('section', { class: 'hero' }, h('div', { class: 'container hero-grid' },
      h('div', {},
        h('span', { class: 'badge badge-brand' }, icon('sparkles'), 'AI-powered career guidance'),
        h('h1', {}, 'Learn the tech skills the job market actually wants.'),
        h('p', { class: 'lead' }, 'CareerLens turns a target role into a personalized roadmap: it finds your skill gaps, suggests where to learn, plans your study weeks and checks you are ready to apply.'),
        h('div', { class: 'hero-cta' },
          h('a', { class: 'btn btn-primary btn-lg', href: startHref }, 'Get my roadmap', icon('arrow-right')),
          h('a', { class: 'btn btn-secondary btn-lg', href: '/#how-it-works' }, 'See how it works'))),
      previewCard(preview))),

    h('section', { class: 'section', id: 'features' }, h('div', { class: 'container' },
      h('div', { class: 'section-head' }, h('span', { class: 'eyebrow' }, 'Features'), h('h2', {}, 'Everything between "I want to switch" and "I am hired"'),
        h('p', {}, 'Explore what CareerLens does, filtered by how you plan to use it.')),
      h('div', { class: 'center' }, seg), h('div', { class: 'feature-grid' }, cards))),

    h('section', { class: 'section', id: 'how-it-works', style: 'background:var(--bg-surface)' }, h('div', { class: 'container' },
      h('div', { class: 'section-head' }, h('span', { class: 'eyebrow' }, 'How it works'), h('h2', {}, 'Three steps to a plan you can follow')),
      h('div', { class: 'steps' }, STEPS.map(([t, d], i) => h('div', { class: 'card step' }, h('div', { class: 'step-num' }, String(i + 1)), h('h3', {}, t), h('p', {}, d)))))),

    h('section', { class: 'section', id: 'sources' }, h('div', { class: 'container' },
      h('div', { class: 'section-head' }, h('span', { class: 'eyebrow' }, 'Sources'), h('h2', {}, 'Built on public, checkable sources'),
        h('p', {}, 'Role data links to the official statistics and learning resources it relies on. Generated suggestions are always labelled as such.')),
      sources.length
        ? h('div', { class: 'source-list' }, sources.map((s) => h('a', { href: s.url, target: '_blank', rel: 'noopener noreferrer' }, icon('external-link'), s.name)))
        : h('p', { class: 'center muted' }, 'Sources appear here once role data is loaded.'))),

    h('section', { class: 'container' }, h('div', { class: 'cta-banner' },
      h('h2', {}, 'Ready for a roadmap that fits your week?'),
      h('p', {}, 'Create a free account, tell us what you know, and get your first plan in minutes.'),
      h('a', { class: 'btn btn-primary btn-lg', href: startHref }, 'Start for free', icon('arrow-right')))),

    h('footer', { class: 'footer' }, h('div', { class: 'container row' },
      h('span', {}, '\u00A9 2026 CareerLens'), h('a', { href: '/roles' }, 'Explore roles')))
  );
  refreshIcons();
}
