// Tiny DOM helpers. Text is always inserted as text nodes (never as HTML) -> no XSS from server data.
export function h(tag, attrs, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, String(v));
  }
  put(el, children);
  return el;
}

// Safe append: flattens arrays and skips null/false (native Element.append would print "null" / "[object HTMLElement]")
export function put(parent, ...children) {
  const add = (c) => {
    if (c == null || c === false) return;
    if (Array.isArray(c)) c.forEach(add);
    else parent.append(c instanceof Node ? c : document.createTextNode(String(c)));
  };
  children.forEach(add);
  return parent;
}
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
export const icon = (name, cls = '') => h('i', { 'data-lucide': name, class: cls, 'aria-hidden': 'true' });
export const refreshIcons = () => { try { window.lucide?.createIcons(); } catch { /* icons are decorative */ } };
export const clear = (el) => el.replaceChildren();

export function skeleton(lines = 3, height = 18) {
  return h('div', { class: 'stack', 'aria-hidden': 'true', style: '--gap:12px' },
    Array.from({ length: lines }, (_, i) => h('div', { class: 'skeleton', style: `height:${height}px;width:${i === lines - 1 ? 60 : 100}%` })));
}

export function emptyState(title, message, action) {
  return h('div', { class: 'state card' }, h('div', { class: 'state-icon' }, icon('inbox')), h('h3', {}, title), h('p', {}, message), action || null);
}

export function errorState(message, onRetry) {
  return h('div', { class: 'state card error', role: 'alert' }, h('div', { class: 'state-icon' }, icon('triangle-alert')),
    h('h3', {}, 'Something went wrong'), h('p', {}, message || 'Please try again.'),
    onRetry ? h('button', { class: 'btn btn-secondary', type: 'button', onClick: onRetry }, 'Try again') : null);
}

export const initial = (name) => (name || '?').trim().charAt(0).toUpperCase();

export const browserTz = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch { return ''; } };
