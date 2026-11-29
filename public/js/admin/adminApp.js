// Independent admin application: its own session check, login, layout and hash router.
import { h, icon, clear, refreshIcons, skeleton, errorState, initial } from '../shared/dom.js';
import { api } from '../shared/api.js';
import { toastSuccess } from '../shared/toast.js';
import { validateLogin } from '../shared/validators.js';

const SECTIONS = [
  ['overview', 'Overview', 'layout-dashboard', () => import('./modules/overviewModule.js')],
  ['roles', 'Roles & Market Intelligence', 'briefcase', () => import('./modules/rolesManager.js')],
  ['roadmap', 'Roadmap Builder', 'map', () => import('./modules/roadmapManager.js')],
  ['skills', 'Skills Taxonomy', 'tags', () => import('./modules/skillsManager.js')],
  ['courses', 'Courses & Scrapers', 'graduation-cap', () => import('./modules/coursesScraperManager.js')],
  ['articles', 'Articles & Verdicts', 'newspaper', () => import('./modules/articlesManager.js')],
  ['users', 'Users & Access Control', 'users', () => import('./modules/usersManager.js')]
];

const root = document.getElementById('admin-root');
const session = { user: null };
let pendingParams = {};
let renderId = 0, cleanup = null, menuOpen = false;

export function go(name, params = {}) { pendingParams = params; if (location.hash === `#${name}`) route(); else location.hash = name; }

async function loadSession() {
  try { session.user = (await api.get('/api/auth/me')).data.user; } catch { session.user = null; }
}

function loginScreen(notice) {
  const err = h('div', { class: `alert alert-error${notice ? '' : ' hidden'}`, role: 'alert' }, notice || '');
  const email = h('input', { class: 'input', id: 'a-email', type: 'email', autocomplete: 'username', required: true });
  const pass = h('input', { class: 'input', id: 'a-pass', type: 'password', autocomplete: 'current-password', required: true });
  const btn = h('button', { class: 'btn btn-primary btn-block btn-lg', type: 'submit' }, 'Sign in');
  const form = h('form', { novalidate: true, onSubmit: async (e) => {
    e.preventDefault(); err.classList.add('hidden');
    const errs = validateLogin({ email: email.value, password: pass.value });
    if (Object.keys(errs).length) { err.textContent = Object.values(errs)[0]; err.classList.remove('hidden'); return; }
    btn.disabled = true;
    try {
      const { data } = await api.post('/api/auth/login', { email: email.value.trim(), password: pass.value });
      if (data.user.role !== 'ADMIN') { await api.post('/api/auth/logout'); throw new Error('This account is not an administrator.'); }
      session.user = data.user; start();
    } catch (ex) { err.textContent = ex.message; err.classList.remove('hidden'); btn.disabled = false; }
  } }, err,
    h('div', { class: 'field' }, h('label', { for: 'a-email' }, 'Email'), email),
    h('div', { class: 'field' }, h('label', { for: 'a-pass' }, 'Password'), pass), btn);
  clear(root);
  root.append(h('div', { class: 'login-wrap' }, h('div', { class: 'card login-card' },
    h('a', { class: 'logo', href: '/admin.html' }, h('span', { class: 'logo-mark' }, icon('shield-check')), 'CareerLens Admin'),
    h('p', {}, 'Administrator sign-in. Regular accounts cannot access this area.'), form,
    h('p', { class: 'small center muted', style: 'margin-top:16px' }, h('a', { href: '/' }, 'Back to the user app')))));
  refreshIcons();
}

function deniedScreen() {
  clear(root);
  root.append(h('div', { class: 'login-wrap' }, h('div', { class: 'card login-card' },
    h('h1', { style: 'font-size:1.4rem' }, 'Administrator access required'),
    h('p', {}, `You are signed in as ${session.user.fullName}, which is not an administrator account.`),
    h('div', { class: 'stack' }, h('a', { class: 'btn btn-primary btn-block', href: '/' }, 'Back to the user app'),
      h('button', { class: 'btn btn-secondary btn-block', type: 'button', onClick: async () => { try { await api.post('/api/auth/logout'); } catch { /* ignore */ } session.user = null; start(); } }, 'Sign in with another account')))));
}

function layout() {
  const title = h('h1', { id: 'admin-title' });
  const content = h('main', { class: 'content', id: 'admin-content', tabindex: '-1' });
  const shell = h('div', { class: `admin-shell${menuOpen ? ' open' : ''}` },
    h('aside', { class: 'sidebar', 'aria-label': 'Admin' },
      h('div', { class: 'brand' }, h('span', { class: 'logo-mark' }, icon('compass')), h('div', {}, 'CareerLens', h('small', {}, 'Admin'))),
      h('nav', { 'aria-label': 'Admin sections' }, SECTIONS.map(([key, label, ic]) => h('a', { href: `#${key}`, dataset: { key }, onClick: () => { menuOpen = false; shell.classList.remove('open'); } }, icon(ic), label))),
      h('div', { class: 'foot' }, 'Changes apply to the live database.')),
    h('div', { class: 'main-col' },
      h('header', { class: 'topbar' },
        h('button', { class: 'btn btn-ghost menu-btn', type: 'button', 'aria-label': 'Open menu', onClick: () => { menuOpen = !menuOpen; shell.classList.toggle('open', menuOpen); } }, icon('menu')), title,
        h('a', { class: 'btn btn-secondary btn-sm', href: '/' }, icon('external-link'), 'Open User App'),
        h('div', { class: 'row', style: '--gap:8px' }, h('span', { class: 'avatar', 'aria-hidden': 'true' }, initial(session.user.fullName)), h('span', { class: 'small' }, session.user.fullName)),
        h('button', { class: 'btn btn-ghost btn-sm', type: 'button', onClick: async () => { try { await api.post('/api/auth/logout'); } catch { /* cookie cleared server-side when reachable */ } session.user = null; toastSuccess('Signed out.'); start(); } }, icon('log-out'), 'Log out')),
      content));
  clear(root); root.append(shell); refreshIcons();
  return { title, content };
}

let frame = null;
async function route() {
  if (!frame) return;
  const key = (location.hash.slice(1).split('?')[0]) || 'overview';
  const section = SECTIONS.find((s) => s[0] === key) || SECTIONS[0];
  const id = ++renderId;
  if (typeof cleanup === 'function') { try { cleanup(); } catch { /* ignore */ } }
  cleanup = null;
  document.querySelectorAll('.sidebar nav a').forEach((a) => (a.dataset.key === section[0] ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
  frame.title.textContent = section[1];
  document.title = `${section[1]} | CareerLens Admin`;
  clear(frame.content); frame.content.append(skeleton(5, 24));
  const params = pendingParams; pendingParams = {};
  try {
    const mod = await section[3]();
    if (id !== renderId) return;
    clear(frame.content);
    const r = await mod.render(frame.content, { user: session.user, go, params });
    if (id !== renderId) { if (typeof r === 'function') r(); return; }
    cleanup = typeof r === 'function' ? r : null;
  } catch (e) {
    if (id !== renderId) return;
    clear(frame.content);
    if (e.status === 401 || e.status === 403) { session.user = null; start(e.message); return; }
    frame.content.append(errorState(e.message, route));
  }
  refreshIcons();
}

async function start(notice) {
  if (!session.user) await loadSession();
  if (!session.user) { frame = null; loginScreen(notice); return; }
  if (session.user.role !== 'ADMIN') { frame = null; deniedScreen(); return; } // a regular user must never see admin UI
  frame = layout();
  await route();
}

window.addEventListener('hashchange', route);
window.addEventListener('auth:expired', () => { session.user = null; frame = null; loginScreen('Your session expired. Please sign in again.'); });
start();
