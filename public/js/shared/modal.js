import { h, icon, refreshIcons } from './dom.js';

const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';

// openModal({ title, content, actions:[{label, variant, onClick}], wide }) -> { close, el }
export function openModal({ title, content, actions = [], wide = false, drawer = false, onClose } = {}) {
  const root = document.getElementById('modal-root');
  const previous = document.activeElement;
  const titleId = `modal-title-${Date.now()}`;
  const close = () => {
    document.removeEventListener('keydown', onKey);
    backdrop.remove();
    previous?.focus?.();
    onClose?.();
  };
  const body = h('div', { class: 'modal-body' }, content);
  const foot = actions.length ? h('div', { class: 'modal-foot' }, actions.map((a) =>
    h('button', { type: 'button', class: `btn btn-${a.variant || 'secondary'}`, onClick: async (e) => {
      const r = await a.onClick?.(e, { close });
      if (a.closes !== false && r !== false) close();
    } }, a.label))) : null;
  const dialog = h('div', { class: `modal${wide ? ' wide' : ''}`, role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': titleId },
    h('div', { class: 'modal-head' }, h('h2', { id: titleId }, title || ''),
      h('button', { type: 'button', class: 'btn btn-ghost btn-sm', 'aria-label': 'Close', onClick: close }, icon('x'))),
    body, foot);
  const backdrop = h('div', { class: `modal-backdrop${drawer ? ' drawer' : ''}`, onClick: (e) => { if (e.target === backdrop) close(); } }, dialog);
  function onKey(e) {
    if (e.key === 'Escape') { close(); return; }
    if (e.key !== 'Tab') return;
    const f = [...dialog.querySelectorAll(FOCUSABLE)];
    if (!f.length) return;
    const first = f[0], last = f[f.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }
  document.addEventListener('keydown', onKey);
  root.append(backdrop);
  refreshIcons();
  (dialog.querySelector('[autofocus]') || dialog.querySelector(FOCUSABLE))?.focus();
  return { close, el: dialog };
}

// Confirmation dialog for destructive actions -> Promise<boolean>
export function confirmDialog({ title = 'Are you sure?', message, confirmLabel = 'Confirm', danger = false } = {}) {
  return new Promise((resolve) => {
    let decided = false;
    const decide = (v) => { decided = true; resolve(v); };
    openModal({
      title, content: h('p', {}, message),
      actions: [{ label: 'Cancel', onClick: () => decide(false) }, { label: confirmLabel, variant: danger ? 'danger' : 'primary', onClick: () => decide(true) }],
      onClose: () => { if (!decided) resolve(false); }
    });
  });
}
