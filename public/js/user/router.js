import { h, clear, skeleton, emptyState, errorState, refreshIcons } from '../shared/dom.js';
import { state } from './state.js';

const routes = [
  { path: '/', load: () => import('./views/homeView.js') },
  { path: '/login', load: () => import('./views/authView.js'), props: { mode: 'login' }, guestOnly: true },
  { path: '/signup', load: () => import('./views/authView.js'), props: { mode: 'signup' }, guestOnly: true },
  { path: '/onboarding', load: () => import('./views/onboardingView.js'), auth: true },
  { path: '/roles', load: () => import('./views/rolesView.js') },
  { path: '/roadmap', load: () => import('./views/roadmapView.js'), auth: true },
  { path: '/learning', load: () => import('./views/learningView.js'), auth: true },
  { path: '/calendar', load: () => import('./views/calendarView.js'), auth: true },
  { path: '/articles', load: () => import('./views/articlesView.js') }
];

let renderId = 0;
let cleanup = null;
const container = () => document.getElementById('view');

export function navigate(path, { replace = false } = {}) {
  history[replace ? 'replaceState' : 'pushState']({}, '', path);
  return render();
}

function scrollToHash() {
  const id = decodeURIComponent(location.hash.slice(1));
  const el = id && document.getElementById(id);
  if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  else window.scrollTo(0, 0);
}

export async function render() {
  const id = ++renderId;
  const view = container();
  const path = location.pathname.replace(/\/+$/, '') || '/';
  const route = routes.find((r) => r.path === path);
  if (typeof cleanup === 'function') { try { cleanup(); } catch { /* ignore */ } }
  cleanup = null;

  if (route?.auth && !state.user) return navigate(`/login?next=${encodeURIComponent(location.pathname + location.search)}`, { replace: true });
  if (route?.guestOnly && state.user) return navigate('/roadmap', { replace: true });

  clear(view);
  view.append(h('div', { class: 'container page' }, skeleton(4, 22)));
  window.dispatchEvent(new CustomEvent('route:changed', { detail: { path } }));
  document.title = 'CareerLens';

  try {
    let result;
    if (!route) {
      clear(view);
      view.append(h('div', { class: 'container page' }, emptyState('Page not found', 'The page you are looking for does not exist.', h('a', { class: 'btn btn-primary', href: '/' }, 'Back to home'))));
    } else {
      const mod = await route.load();
      if (id !== renderId) return;
      clear(view);
      const params = new URLSearchParams(location.search);
      result = await mod.render(view, { query: params, navigate, user: state.user, ...(route.props || {}) });
      if (id !== renderId) { if (typeof result === 'function') result(); return; }
      cleanup = typeof result === 'function' ? result : null;
    }
  } catch (err) {
    if (id !== renderId) return;
    clear(view);
    view.append(h('div', { class: 'container page' }, errorState(err.message, () => render())));
  }
  refreshIcons();
  scrollToHash();
  view.focus({ preventScroll: true });
}

export function startRouter() {
  window.addEventListener('popstate', render);
  document.addEventListener('click', (e) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const a = e.target.closest?.('a[href]');
    if (!a || a.target || a.hasAttribute('download')) return;
    const url = new URL(a.href, location.href);
    if (url.origin !== location.origin || url.pathname.startsWith('/api') || url.pathname.endsWith('.html')) return;
    e.preventDefault();
    if (url.pathname === location.pathname && url.search === location.search && url.hash) { history.pushState({}, '', url.hash); scrollToHash(); return; }
    navigate(url.pathname + url.search + url.hash);
  });
  return render();
}
