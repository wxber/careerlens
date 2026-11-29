import { h, icon, refreshIcons, skeleton, errorState } from '../../shared/dom.js';
import { api } from '../../shared/api.js';
import { openModal } from '../../shared/modal.js';
import { navigate } from '../router.js';

const LEVEL = { BEGINNER: 'Beginner', INTERMEDIATE: 'Intermediate', ADVANCED: 'Advanced', ALL_LEVELS: 'All levels' };
const PLATFORM = { UDEMY: 'Udemy', COURSERA: 'Coursera', OFFICIAL_DOCS: 'Official docs', PRACTICE_SITE: 'Practice site' };
export { LEVEL, PLATFORM };

// Shared course mini-card used by the drawer (the Learning page has a richer card)
export function courseRow(c) {
  return h('div', { class: 'card', style: 'padding:14px' },
    h('div', { class: 'row', style: '--gap:6px' }, h('span', { class: 'badge badge-brand' }, PLATFORM[c.platform] || c.platform),
      h('span', { class: 'badge' }, LEVEL[c.difficulty] || c.difficulty), c.isFree ? h('span', { class: 'badge badge-read' }, 'Free') : null),
    h('h3', { style: 'margin:8px 0 2px;font-size:.95rem' }, c.title),
    h('p', { class: 'muted small', style: 'margin:0 0 8px' }, c.instructorOrPartner || ''),
    c.dataSource === 'FALLBACK' ? h('p', { class: 'hint' }, 'Cached listing - confirm price and availability on the platform.') : null,
    h('a', { class: 'btn btn-secondary btn-sm', href: c.courseUrl, target: '_blank', rel: 'noopener noreferrer' }, 'Open course', icon('external-link')));
}

export function openCourseDrawer({ skillSlug, skillName }) {
  const body = h('div', { class: 'stack', style: '--gap:10px' }, skeleton(4, 40));
  openModal({ title: `Courses: ${skillName}`, drawer: true, content: body,
    actions: [{ label: 'Close' }, { label: 'See all in Learning', variant: 'primary', onClick: (_e, { close }) => { close(); navigate(`/learning?skill=${encodeURIComponent(skillSlug)}`); return false; } }] });
  (async () => {
    try {
      const { data } = await api.get('/api/courses', { skill: skillSlug, limit: 6 });
      body.replaceChildren(...(data.courses.length ? data.courses.map(courseRow) : [h('p', { class: 'muted' }, 'No courses indexed for this skill yet.')]));
    } catch (e) { body.replaceChildren(errorState(e.message)); }
    refreshIcons();
  })();
}
