import { h } from '../../shared/dom.js';

export function progressCard({ title, percent, detail, note }) {
  return h('div', { class: 'card kpi' },
    h('p', { class: 'kpi-label' }, title),
    h('p', { class: 'kpi-value' }, `${percent}%`),
    h('div', { class: 'progress', style: 'margin-top:10px', role: 'progressbar', 'aria-valuenow': String(percent), 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-label': title }, h('span', { style: `width:${percent}%` })),
    detail ? h('p', { class: 'kpi-note' }, detail) : null, note ? h('p', { class: 'kpi-note' }, note) : null);
}
