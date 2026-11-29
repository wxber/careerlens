import { h, icon, clear, refreshIcons, skeleton, errorState } from '../../shared/dom.js';
import { api } from '../../shared/api.js';
import { openModal, confirmDialog } from '../../shared/modal.js';
import { toastError, toastSuccess } from '../../shared/toast.js';
import { openScheduleModal, toLocalInput } from '../components/scheduleModal.js';

const DOW = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const pad = (n) => String(n).padStart(2, '0');
const dayKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const weekStart = (d) => addDays(new Date(d.getFullYear(), d.getMonth(), d.getDate()), -((d.getDay() + 6) % 7));
const timeOf = (d) => d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

export async function render(root) {
  document.title = 'Study calendar | CareerLens';
  let mode = 'month', cursor = new Date(), events = [], weeklyHours = 10, dragId = null;
  const body = h('div', { 'aria-live': 'polite' });
  const title = h('h2', {});

  const range = () => {
    const start = mode === 'month' ? weekStart(new Date(cursor.getFullYear(), cursor.getMonth(), 1)) : weekStart(cursor);
    return [start, addDays(start, mode === 'month' ? 42 : 7)];
  };

  async function load() {
    const [from, to] = range();
    clear(body); body.append(skeleton(6, 30));
    try {
      const { data } = await api.get('/api/calendar/events', { from: from.toISOString(), to: to.toISOString() });
      events = data.events; weeklyHours = data.weeklyStudyHours || weeklyHours;
      draw();
    } catch (e) { clear(body); body.append(errorState(e.message, load)); }
  }

  async function patch(id, changes, okMsg) {
    try { await api.patch(`/api/calendar/events/${id}`, changes); if (okMsg) toastSuccess(okMsg); await load(); return true; }
    catch (e) { toastError(e.message); return false; }
  }

  async function move(id, target) {
    const ev = events.find((x) => x._id === id);
    if (!ev) return;
    const old = new Date(ev.scheduledDate);
    if (dayKey(old) === dayKey(target)) return;
    const next = new Date(target.getFullYear(), target.getMonth(), target.getDate(), old.getHours(), old.getMinutes());
    const prev = ev.scheduledDate;
    ev.scheduledDate = next.toISOString(); ev.isPinned = true; draw(); // optimistic
    try { await api.patch(`/api/calendar/events/${id}`, { scheduledDate: next.toISOString() }); toastSuccess('Rescheduled. This block is now protected from automatic rebalancing.'); }
    catch (e) { ev.scheduledDate = prev; draw(); toastError(e.message); }
  }

  function openEvent(ev) {
    const when = h('input', { class: 'input', id: 'ev-when', type: 'datetime-local', value: toLocalInput(new Date(ev.scheduledDate)) });
    const dur = h('input', { class: 'input', id: 'ev-dur', type: 'number', min: '5', max: '720', step: '5', value: String(ev.durationMinutes) });
    const name = h('input', { class: 'input', id: 'ev-title', value: ev.title, disabled: !ev.isCustom });
    const notes = h('textarea', { class: 'textarea', id: 'ev-notes', rows: '3', maxlength: '2000' }, ev.notes || '');
    const err = h('p', { class: 'field-error', role: 'alert' });
    const act = (label, variant, fn) => ({ label, variant, closes: false, onClick: async (_e, { close }) => { err.textContent = ''; try { if (await fn()) close(); } catch (e) { err.textContent = e.message; } return false; } });
    const actions = [
      ev.isCustom ? act('Delete', 'danger', async () => {
        if (!(await confirmDialog({ title: 'Delete study block?', message: `"${ev.title}" will be removed from your calendar.`, confirmLabel: 'Delete', danger: true }))) return false;
        await api.del(`/api/calendar/events/${ev._id}`); toastSuccess('Event deleted.'); await load(); return true;
      }) : null,
      act(ev.status === 'SKIPPED' ? 'Unskip' : 'Skip', 'secondary', () => patch(ev._id, { status: ev.status === 'SKIPPED' ? 'SCHEDULED' : 'SKIPPED' }, 'Updated.')),
      act(ev.status === 'COMPLETED' ? 'Reopen' : 'Mark complete', 'secondary', () => patch(ev._id, { status: ev.status === 'COMPLETED' ? 'SCHEDULED' : 'COMPLETED' }, 'Updated.')),
      act('Save changes', 'primary', async () => {
        const d = new Date(when.value);
        if (Number.isNaN(d.getTime())) { err.textContent = 'Choose a valid date and time.'; return false; }
        const changes = { notes: notes.value, durationMinutes: Number(dur.value) };
        if (d.toISOString() !== new Date(ev.scheduledDate).toISOString()) changes.scheduledDate = d.toISOString();
        if (ev.isCustom && name.value.trim() !== ev.title) changes.title = name.value.trim();
        try { await api.patch(`/api/calendar/events/${ev._id}`, changes); toastSuccess('Event saved.'); await load(); return true; } catch (e) { err.textContent = e.message; return false; }
      })
    ].filter(Boolean);
    openModal({ title: ev.isCustom ? 'Study block' : 'Roadmap task', content: h('div', {},
      h('div', { class: 'row', style: 'margin-bottom:12px' }, h('span', { class: 'badge' }, ev.status.toLowerCase()), ev.isPinned ? h('span', { class: 'badge badge-brand' }, 'Protected from rebalancing') : null),
      h('div', { class: 'field' }, h('label', { for: 'ev-title' }, 'Title'), name),
      h('div', { class: 'field' }, h('label', { for: 'ev-when' }, 'Date and time'), when),
      h('div', { class: 'field' }, h('label', { for: 'ev-dur' }, 'Duration (minutes)'), dur),
      h('div', { class: 'field' }, h('label', { for: 'ev-notes' }, 'Notes'), notes), err), actions });
  }

  function eventEl(ev, week) {
    const d = new Date(ev.scheduledDate);
    const el = h('button', { type: 'button', draggable: 'true', class: `cal-event ${ev.status}${ev.isCustom ? ' custom' : ''}`,
      'aria-label': `${ev.title}, ${d.toLocaleDateString()} ${timeOf(d)}, ${ev.durationMinutes} minutes, ${ev.status.toLowerCase()}`, dataset: { id: ev._id },
      onClick: () => openEvent(ev) }, h('span', { class: 't' }, ev.title), h('span', { class: 'tm' }, `${timeOf(d)} \u00B7 ${ev.durationMinutes} min`));
    el.addEventListener('dragstart', (e) => { dragId = ev._id; el.classList.add('dragging'); if (e.dataTransfer) { e.dataTransfer.setData('text/plain', ev._id); e.dataTransfer.effectAllowed = 'move'; } });
    el.addEventListener('dragend', () => { el.classList.remove('dragging'); dragId = null; });
    return el;
  }

  function cell(date, byDay, week) {
    const today = dayKey(date) === dayKey(new Date());
    const c = h('div', { class: `cal-cell${week ? ' week' : ''}${!week && date.getMonth() !== cursor.getMonth() ? ' other' : ''}`, dataset: { date: dayKey(date) },
      role: 'gridcell', 'aria-label': date.toDateString() },
      h('span', { class: 'cal-date', 'aria-current': today ? 'date' : null }, String(date.getDate())),
      (byDay.get(dayKey(date)) || []).sort((a, b) => new Date(a.scheduledDate) - new Date(b.scheduledDate)).map((ev) => eventEl(ev, week)));
    c.addEventListener('dragover', (e) => { e.preventDefault(); if (e.dataTransfer) e.dataTransfer.dropEffect = 'move'; c.classList.add('drop-target'); });
    c.addEventListener('dragleave', () => c.classList.remove('drop-target'));
    c.addEventListener('drop', (e) => { e.preventDefault(); c.classList.remove('drop-target'); const id = e.dataTransfer?.getData('text/plain') || dragId; if (id) move(id, date); });
    return c;
  }

  function draw() {
    const [from] = range();
    const byDay = new Map();
    events.forEach((ev) => { const k = dayKey(new Date(ev.scheduledDate)); byDay.set(k, [...(byDay.get(k) || []), ev]); });
    const days = Array.from({ length: mode === 'month' ? 42 : 7 }, (_, i) => addDays(from, i));
    title.textContent = mode === 'month' ? cursor.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })
      : `${days[0].toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} - ${days[6].toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}`;
    clear(body);
    if (mode === 'week') {
      const mins = events.filter((e) => e.status !== 'SKIPPED').reduce((s, e) => s + e.durationMinutes, 0);
      body.append(h('p', { class: 'muted small' }, `This week: ${(mins / 60).toFixed(1)} h scheduled of your ${weeklyHours} h weekly budget.`));
    }
    body.append(h('div', { class: 'cal-grid', role: 'grid', 'aria-label': 'Study calendar' }, DOW.map((d) => h('div', { class: 'cal-dow', role: 'columnheader' }, d)), days.map((d) => cell(d, byDay, mode === 'week'))),
      h('div', { class: 'cal-legend' }, h('span', {}, 'Drag a block to another day to reschedule it. Prefer the keyboard? Open a block and change its date.'),
        h('span', {}, 'Violet = your own study block')));
    if (!events.length) body.append(h('p', { class: 'muted small', style: 'margin-top:12px' }, 'No study blocks in this range. Generate a roadmap, add a block, or press Rebalance.'));
    refreshIcons();
  }

  const shift = (n) => { if (mode === 'month') cursor = new Date(cursor.getFullYear(), cursor.getMonth() + n, 1); else cursor = addDays(cursor, 7 * n); load(); };
  const seg = h('div', { class: 'segmented', role: 'group', 'aria-label': 'Calendar view' }, [['month', 'Month'], ['week', 'Week']].map(([k, l]) =>
    h('button', { type: 'button', dataset: { mode: k }, 'aria-pressed': String(k === mode), onClick: () => { mode = k; seg.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.mode === k))); load(); } }, l)));

  root.append(h('div', { class: 'container page' },
    h('div', { class: 'page-head' }, h('span', { class: 'eyebrow' }, 'Calendar'), h('h1', {}, 'Your study calendar'), h('p', {}, 'Blocks are planned within your weekly hours. Anything you add or move is yours - rebalancing never overwrites it.')),
    h('div', { class: 'cal-toolbar' },
      h('div', { class: 'row', style: '--gap:6px' }, h('button', { class: 'btn btn-secondary btn-sm', type: 'button', 'aria-label': 'Previous', onClick: () => shift(-1) }, icon('chevron-left')),
        h('button', { class: 'btn btn-secondary btn-sm', type: 'button', onClick: () => { cursor = new Date(); load(); } }, 'Today'),
        h('button', { class: 'btn btn-secondary btn-sm', type: 'button', 'aria-label': 'Next', onClick: () => shift(1) }, icon('chevron-right'))),
      title, seg,
      h('div', { class: 'row', style: '--gap:6px' },
        h('button', { class: 'btn btn-secondary btn-sm', type: 'button', onClick: () => openScheduleModal({ onSaved: load }) }, icon('plus'), 'Add study block'),
        h('button', { class: 'btn btn-primary btn-sm', type: 'button', onClick: async () => {
          if (!(await confirmDialog({ title: 'Rebalance schedule?', message: 'Automatic blocks that are still scheduled will be re-planned within your weekly hours. Blocks you added, moved or edited, and completed or skipped blocks, are kept.', confirmLabel: 'Rebalance' }))) return;
          try { const { data } = await api.post('/api/calendar/rebalance'); toastSuccess(`Planned ${data.created} block(s). ${data.keptManual ?? 0} of your own block(s) kept.`); await load(); } catch (e) { toastError(e.message); }
        } }, icon('scale'), 'Rebalance'))),
    body));
  await load();
}
