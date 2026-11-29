import { h } from '../../shared/dom.js';
import { api } from '../../shared/api.js';
import { openModal } from '../../shared/modal.js';
import { toastSuccess } from '../../shared/toast.js';

export const toLocalInput = (d) => {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};
export function tomorrowAt(hour = 18) { const d = new Date(); d.setDate(d.getDate() + 1); d.setHours(hour, 0, 0, 0); return d; }

// Adds a roadmap task or a custom study block to the calendar (persisted via the Calendar API)
export function openScheduleModal({ title, roadmapItemId = null, defaultMinutes = 60, notes = '', onSaved } = {}) {
  const err = h('p', { class: 'field-error', role: 'alert' });
  const when = h('input', { class: 'input', id: 'sch-when', type: 'datetime-local', value: toLocalInput(tomorrowAt()), required: true });
  const dur = h('input', { class: 'input', id: 'sch-dur', type: 'number', min: '5', max: '720', step: '5', value: String(Math.max(5, Math.round(defaultMinutes))) });
  const name = h('input', { class: 'input', id: 'sch-title', value: title || '', maxlength: '200', disabled: !!roadmapItemId });
  const note = h('textarea', { class: 'textarea', id: 'sch-notes', rows: '3', maxlength: '2000' }, notes);
  openModal({
    title: roadmapItemId ? 'Add task to calendar' : 'Add study block',
    content: h('div', {}, h('div', { class: 'field' }, h('label', { for: 'sch-title' }, 'Title'), name),
      h('div', { class: 'field' }, h('label', { for: 'sch-when' }, 'Date and time'), when),
      h('div', { class: 'field' }, h('label', { for: 'sch-dur' }, 'Duration (minutes)'), dur),
      h('div', { class: 'field' }, h('label', { for: 'sch-notes' }, 'Notes'), note), err),
    actions: [{ label: 'Cancel' }, { label: 'Add to calendar', variant: 'primary', closes: false, onClick: async (_e, { close }) => {
      err.textContent = '';
      const d = new Date(when.value);
      if (Number.isNaN(d.getTime())) { err.textContent = 'Choose a valid date and time.'; return false; }
      try {
        const { data } = await api.post('/api/calendar/events', { title: name.value.trim(), roadmapItemId, notes: note.value, scheduledDate: d.toISOString(), durationMinutes: Number(dur.value) });
        toastSuccess('Added to your calendar.');
        close(); onSaved?.(data.event);
      } catch (e) { err.textContent = e.message; return false; }
      return false;
    } }]
  });
}
