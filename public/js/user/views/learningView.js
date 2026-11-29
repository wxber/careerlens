import { h, icon, clear, refreshIcons, skeleton, emptyState, errorState, put } from '../../shared/dom.js';
import { api } from '../../shared/api.js';
import { openModal } from '../../shared/modal.js';
import { LEVEL, PLATFORM } from '../components/courseDrawer.js';
import { openScheduleModal } from '../components/scheduleModal.js';
import { state } from '../state.js';

const num = (n) => (n == null ? null : Number(n).toLocaleString());

function details(c) {
  const rows = [['Platform', PLATFORM[c.platform] || c.platform], ['Instructor / partner', c.instructorOrPartner || 'Not listed'], ['Level', LEVEL[c.difficulty] || c.difficulty],
    ['Price', c.isFree ? 'Free' : c.priceLabel || 'Check the platform'], ['Rating', c.rating != null ? `${c.rating} / 5${c.reviewCount != null ? ` (${num(c.reviewCount)} reviews)` : ''}` : 'Not available'],
    ['Duration', c.durationHours != null ? `${c.durationHours} hours` : 'Not available']];
  openModal({ title: c.title, wide: true,
    content: h('div', { class: 'stack' },
      h('dl', { style: 'display:grid;grid-template-columns:auto 1fr;gap:8px 16px;margin:0' }, rows.map(([k, v]) => [h('dt', { class: 'muted' }, k), h('dd', { style: 'margin:0;font-weight:500' }, v)])),
      h('div', { class: 'tag-list' }, (c.matchedSkillTags || []).map((t) => h('span', { class: 'chip' }, t))),
      c.dataSource === 'FALLBACK' ? h('p', { class: 'disclosure' }, 'This entry comes from CareerLens\u2019 cached catalog and was not verified live. Ratings, price and availability may differ on the platform.') : null,
      c.lastSyncedAt ? h('p', { class: 'hint' }, `Last synced: ${new Date(c.lastSyncedAt).toLocaleDateString()}`) : null),
    actions: [{ label: 'Close' }, { label: 'Add to calendar', onClick: () => { openScheduleModal({ title: `Study: ${c.title}`, defaultMinutes: 60, notes: c.courseUrl }); } },
      { label: 'Open course', variant: 'primary', closes: false, onClick: () => { window.open(c.courseUrl, '_blank', 'noopener,noreferrer'); return false; } }] });
}

function card(c) {
  return h('article', { class: 'card course-card' },
    h('div', { class: 'row', style: '--gap:6px' }, h('span', { class: 'badge badge-brand' }, PLATFORM[c.platform] || c.platform), h('span', { class: 'badge' }, LEVEL[c.difficulty] || c.difficulty),
      c.isFree ? h('span', { class: 'badge badge-read' }, 'Free') : null),
    h('h3', {}, c.title), h('p', { class: 'muted small', style: 'margin:0' }, c.instructorOrPartner || ''),
    h('div', { class: 'small muted' }, [c.rating != null ? `\u2605 ${c.rating}${c.reviewCount != null ? ` (${num(c.reviewCount)})` : ''}` : null, c.durationHours != null ? `${c.durationHours} h` : null, c.priceLabel && !c.isFree ? c.priceLabel : null].filter(Boolean).join('  \u00B7  ')),
    h('div', { class: 'tag-list grow' }, (c.matchedSkillTags || []).slice(0, 4).map((t) => h('span', { class: 'chip' }, t))),
    c.dataSource === 'FALLBACK' ? h('p', { class: 'hint' }, 'Cached listing - verify on the platform.') : null,
    h('div', { class: 'row', style: '--gap:6px' },
      h('button', { type: 'button', class: 'btn btn-secondary btn-sm', onClick: () => details(c) }, 'Details'),
      h('a', { class: 'btn btn-primary btn-sm', href: c.courseUrl, target: '_blank', rel: 'noopener noreferrer' }, 'Open', icon('external-link')),
      h('button', { type: 'button', class: 'btn btn-ghost btn-sm', 'aria-label': `Add ${c.title} to calendar`, onClick: () => openScheduleModal({ title: `Study: ${c.title}`, notes: c.courseUrl }) }, icon('calendar-plus'))));
}

export async function render(root, { query }) {
  document.title = 'Learning | CareerLens';
  const skills = (await api.get('/api/skills')).data.skills;
  const hasRole = !!state.user?.targetRoleId;
  const f = { q: '', skill: query.get('skill') || '', platform: '', difficulty: '', free: false, recommended: hasRole && !query.get('skill'), page: 1 };

  const results = h('div', { 'aria-live': 'polite' });
  const note = h('p', { class: 'muted small' });
  let timer;
  const refresh = () => { f.page = 1; load(); };

  const sel = (id, label, options, key) => h('div', { class: 'field' }, h('label', { for: id }, label),
    h('select', { class: 'select', id, onChange: (e) => { f[key] = e.target.value; refresh(); } }, options.map(([v, l]) => h('option', { value: v, selected: f[key] === v }, l))));
  const search = h('input', { class: 'input', id: 'lq', type: 'search', placeholder: 'Search courses or instructors', onInput: (e) => { clearTimeout(timer); timer = setTimeout(() => { f.q = e.target.value.trim(); refresh(); }, 300); } });
  const recBox = h('input', { type: 'checkbox', checked: f.recommended, disabled: !hasRole, onChange: (e) => { f.recommended = e.target.checked; refresh(); } });
  const freeBox = h('input', { type: 'checkbox', onChange: (e) => { f.free = e.target.checked; refresh(); } });

  async function load() {
    clear(results); results.append(skeleton(5, 28));
    try {
      const { data } = await api.get('/api/courses', { q: f.q, skill: f.skill, platform: f.platform, difficulty: f.difficulty, free: f.free ? 'true' : '', recommended: f.recommended ? 'true' : '', page: f.page, limit: 12 });
      clear(results);
      note.textContent = data.recommendedFor?.length ? `Matched to your skill gaps: ${data.recommendedFor.join(', ')}.` : f.recommended ? 'No skill gaps found - showing all matching courses.' : '';
      if (!data.courses.length) { results.append(emptyState('No courses found', 'Try removing a filter. If the catalog is empty, an administrator can run a course synchronization.')); }
      else {
        const p = data.pagination;
        put(results, h('div', { class: 'course-grid' }, data.courses.map(card)),
          p.pages > 1 ? h('nav', { class: 'pager', 'aria-label': 'Pagination' },
            h('button', { class: 'btn btn-secondary btn-sm', type: 'button', disabled: p.page <= 1, onClick: () => { f.page--; load(); } }, 'Previous'), h('span', { class: 'small muted' }, `Page ${p.page} of ${p.pages}`),
            h('button', { class: 'btn btn-secondary btn-sm', type: 'button', disabled: p.page >= p.pages, onClick: () => { f.page++; load(); } }, 'Next')) : null);
      }
    } catch (e) { clear(results); results.append(errorState(e.message, load)); }
    refreshIcons();
  }

  root.append(h('div', { class: 'container page' },
    h('div', { class: 'page-head' }, h('span', { class: 'eyebrow' }, 'Learning'), h('h1', {}, 'Find the right course'), h('p', {}, 'Courses from Udemy, Coursera and official resources, matched to your target role and skill gaps. Entries marked "cached" have not been live-verified.')),
    h('div', { class: 'filters' },
      h('div', { class: 'field grow' }, h('label', { for: 'lq' }, 'Search'), search),
      sel('lskill', 'Skill', [['', 'All skills'], ...skills.map((s) => [s.slug, s.name])], 'skill'),
      sel('lplat', 'Platform', [['', 'All platforms'], ['UDEMY', 'Udemy'], ['COURSERA', 'Coursera'], ['OFFICIAL_DOCS', 'Official docs'], ['PRACTICE_SITE', 'Practice sites']], 'platform'),
      sel('ldiff', 'Level', [['', 'Any level'], ['BEGINNER', 'Beginner'], ['INTERMEDIATE', 'Intermediate'], ['ADVANCED', 'Advanced']], 'difficulty'),
      h('label', { class: 'check', style: 'padding-bottom:10px' }, freeBox, 'Free only'),
      h('label', { class: 'check', style: 'padding-bottom:10px' }, recBox, 'Recommended for me')),
    note, results));
  await load();
}
