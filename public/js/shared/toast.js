import { h, icon, refreshIcons } from './dom.js';

export function toast(message, type = 'info', ms = 4000) {
  const root = document.getElementById('toast-root');
  if (!root) return;
  const el = h('div', { class: `toast toast-${type}` }, icon(type === 'error' ? 'circle-alert' : type === 'success' ? 'circle-check' : 'info'), h('span', {}, message));
  root.append(el);
  refreshIcons();
  setTimeout(() => el.remove(), ms);
}
export const toastSuccess = (m) => toast(m, 'success');
export const toastError = (m) => toast(m, 'error', 6000);
