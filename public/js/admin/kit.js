// Reusable building blocks for the admin modules: form builder, tables, pager, toolbar helpers.
import { h, icon, refreshIcons, emptyState } from '../shared/dom.js';
import { openModal } from '../shared/modal.js';
import { toastError } from '../shared/toast.js';

const split = (s) => String(s).split(/[\n,]/).map((x) => x.trim()).filter(Boolean);

function control(f, value) {
  const id = `f-${f.name}-${Math.random().toString(36).slice(2, 7)}`;
  const common = { id, name: f.name, placeholder: f.placeholder || null, required: f.required || null };
  switch (f.type) {
    case 'textarea': { const el = h('textarea', { ...common, class: 'textarea', rows: f.rows || 3 }, value ?? ''); return { id, el, get: () => el.value.trim() }; }
    case 'select': { const el = h('select', { ...common, class: 'select' }, (f.options || []).map(([v, l]) => h('option', { value: v, selected: String(value ?? '') === String(v) }, l))); return { id, el, get: () => el.value }; }
    case 'checkbox': { const el = h('input', { id, type: 'checkbox', checked: !!value }); return { id, el, inline: true, get: () => el.checked }; }
    case 'number': { const el = h('input', { ...common, class: 'input', type: 'number', min: f.min ?? null, max: f.max ?? null, step: f.step ?? 'any', value: value ?? '' }); return { id, el, get: () => (el.value === '' ? null : Number(el.value)) }; }
    case 'tags': { const el = h('input', { ...common, class: 'input', value: (value || []).join(', ') }); return { id, el, get: () => split(el.value) }; }
    case 'lines': { const el = h('textarea', { ...common, class: 'textarea', rows: f.rows || 3 }, (value || []).join('\n')); return { id, el, get: () => el.value.split('\n').map((x) => x.trim()).filter(Boolean) }; }
    case 'group': { // fixed keys, each with the same sub-fields (e.g. salary per region)
      const rows = f.entries.map(({ key, label }) => {
        const v = value?.[key];
        if (f.scalar) { const el = h('input', { class: 'input', type: 'number', min: f.min ?? 0, max: f.max ?? 100, value: v ?? '', 'aria-label': label }); return { key, node: h('div', { class: 'group-row' }, h('span', {}, label), el), get: () => (el.value === '' ? null : Number(el.value)) }; }
        const subs = f.sub.map((s) => ({ s, c: control({ ...s, name: `${f.name}-${key}-${s.name}` }, v?.[s.name]) }));
        return { key, node: h('div', { class: 'group-row' }, h('span', {}, label), subs.map(({ s, c }) => h('label', { class: 'mini' }, h('span', { class: 'sr-only' }, `${label} ${s.label}`), c.el)), ),
          get: () => Object.fromEntries(subs.map(({ s, c }) => [s.name, c.get()])) };
      });
      return { id, el: h('div', { class: 'group' }, rows.map((r) => r.node)), get: () => Object.fromEntries(rows.map((r) => [r.key, r.get()])) };
    }
    case 'list': { // repeater of small sub-forms (sources, quiz questions)
      const holder = h('div', { class: 'stack', style: '--gap:10px' });
      const items = [];
      const add = (v = {}) => {
        const subs = f.sub.map((s) => ({ s, c: control({ ...s, name: `${f.name}-${s.name}` }, v[s.name]) }));
        const row = { subs };
        row.node = h('div', { class: 'list-item' },
          subs.map(({ s, c }) => h('div', { class: 'field' }, h('label', { for: c.id }, s.label), c.el)),
          h('button', { type: 'button', class: 'btn btn-ghost btn-sm', 'aria-label': 'Remove', onClick: () => { items.splice(items.indexOf(row), 1); row.node.remove(); } }, icon('trash-2'), 'Remove'));
        items.push(row); holder.append(row.node); refreshIcons();
      };
      (value || []).forEach(add);
      const wrap = h('div', {}, holder, h('button', { type: 'button', class: 'btn btn-secondary btn-sm', onClick: () => add() }, icon('plus'), f.addLabel || 'Add'));
      return { id, el: wrap, get: () => items.map((r) => Object.fromEntries(r.subs.map(({ s, c }) => [s.name, c.get()]))) };
    }
    default: { const el = h('input', { ...common, class: 'input', type: f.type || 'text', value: value ?? '', maxlength: f.maxlength || null }); return { id, el, get: () => el.value.trim() }; }
  }
}

/** Opens a modal form. onSubmit(values) may throw an ApiError; its field errors are shown inline. */
export function formModal({ title, fields, values = {}, submitLabel = 'Save', onSubmit, wide = true }) {
  const top = h('div', { class: 'alert alert-error hidden', role: 'alert' });
  const built = fields.map((f) => {
    const c = control(f, values[f.name]);
    const err = h('p', { class: 'field-error', role: 'alert' });
    const label = f.type === 'checkbox' ? h('label', { class: 'check', for: c.id }, c.el, f.label) : h('label', { for: c.id }, f.label);
    const node = h('div', { class: 'field' }, f.type === 'checkbox' ? label : [label, c.el], f.hint ? h('p', { class: 'hint' }, f.hint) : null, err);
    return { f, c, err, node };
  });
  const form = h('form', { novalidate: true, onSubmit: (e) => e.preventDefault() }, top, built.map((b) => b.node));
  const refresh = () => {
    const cur = Object.fromEntries(built.map((b) => [b.f.name, b.c.get()]));
    built.forEach((b) => { if (b.f.showIf) b.node.classList.toggle('hidden', !b.f.showIf.in.includes(cur[b.f.showIf.name])); });
  };
  form.addEventListener('change', refresh); form.addEventListener('input', refresh); refresh();

  const modal = openModal({ title, wide, content: form, actions: [{ label: 'Cancel' }, { label: submitLabel, variant: 'primary', closes: false, onClick: async (_e, { close }) => {
    built.forEach((b) => { b.err.textContent = ''; }); top.classList.add('hidden');
    const out = {};
    built.forEach((b) => { out[b.f.name] = b.node.classList.contains('hidden') ? (b.f.type === 'list' || b.f.type === 'lines' || b.f.type === 'tags' ? [] : '') : b.c.get(); });
    try { await onSubmit(out); close(); } catch (e) {
      let shown = false;
      (e.errors || []).forEach((x) => { const b = built.find((y) => y.f.name === x.field); if (b) { b.err.textContent = x.message; shown = true; } });
      if (!shown || !(e.errors || []).length) { top.textContent = e.message; top.classList.remove('hidden'); }
      else if (e.message && !(e.errors || []).some((x) => x.message === e.message)) { top.textContent = e.message; top.classList.remove('hidden'); }
    }
    return false;
  } }] });
  refreshIcons();
  return modal;
}

export function table(columns, rows, { empty = 'Nothing here yet.' } = {}) {
  if (!rows.length) return emptyState('No results', empty);
  return h('div', { class: 'table-wrap' }, h('table', { class: 'table' },
    h('thead', {}, h('tr', {}, columns.map((c) => h('th', { scope: 'col', class: c.cls || null }, c.label)))),
    h('tbody', {}, rows.map((r) => h('tr', {}, columns.map((c) => h('td', { class: c.cls || null, 'data-label': c.label }, c.render(r))))))));
}

export function pager(p, go) {
  if (!p || p.pages <= 1) return h('div', {});
  return h('nav', { class: 'pager', 'aria-label': 'Pagination' },
    h('button', { class: 'btn btn-secondary btn-sm', type: 'button', disabled: p.page <= 1, onClick: () => go(p.page - 1) }, 'Previous'),
    h('span', { class: 'small muted' }, `Page ${p.page} of ${p.pages} (${p.total})`),
    h('button', { class: 'btn btn-secondary btn-sm', type: 'button', disabled: p.page >= p.pages, onClick: () => go(p.page + 1) }, 'Next'));
}

export function debounced(fn, ms = 300) { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; }

export function searchBox(placeholder, onChange, label = 'Search') {
  const id = `s-${Math.random().toString(36).slice(2, 7)}`;
  return h('div', { class: 'field grow' }, h('label', { for: id }, label), h('input', { id, class: 'input', type: 'search', placeholder, onInput: debounced((e) => onChange(e.target.value.trim())) }));
}
export function filterSelect(label, options, onChange) {
  const id = `fs-${Math.random().toString(36).slice(2, 7)}`;
  return h('div', { class: 'field' }, h('label', { for: id }, label), h('select', { id, class: 'select', onChange: (e) => onChange(e.target.value) }, options.map(([v, l]) => h('option', { value: v }, l))));
}

export const when = (d) => (d ? new Date(d).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : '-');
export const statusBadge = (s) => h('span', { class: `badge ${{ SUCCESS: 'badge-read', PARTIAL: 'badge-skim', FALLBACK: 'badge-skim', FAILED: 'badge-danger', RUNNING: 'badge-brand' }[s] || ''}` }, s);
export const guard = async (fn) => { try { return await fn(); } catch (e) { toastError(e.message); return null; } };
export const iconBtn = (name, label, onClick, variant = 'ghost') => h('button', { type: 'button', class: `btn btn-${variant} btn-sm`, title: label, 'aria-label': label, onClick }, icon(name));
