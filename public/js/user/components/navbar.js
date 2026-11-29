import { h, icon, clear, refreshIcons, initial } from '../../shared/dom.js';
import { state, subscribe, logout } from '../state.js';
import { navigate } from '../router.js';
import { toastSuccess, toastError } from '../../shared/toast.js';

const APP_LINKS = [['/roadmap', 'Roadmap'], ['/roles', 'Roles'], ['/learning', 'Learning'], ['/calendar', 'Calendar'], ['/articles', 'Articles']];
const PUBLIC_LINKS = [['/#features', 'Features'], ['/#how-it-works', 'How it works'], ['/#sources', 'Sources']];

export function mountNavbar(root) {
  let open = false, menuOpen = false;

  function draw() {
    const user = state.user;
    const path = location.pathname;
    const links = (user ? APP_LINKS : PUBLIC_LINKS).map(([href, label]) =>
      h('a', { href, 'aria-current': user && path === href ? 'page' : null }, label));

    const actions = user ? [
      h('div', { class: 'dropdown' },
        h('button', { class: 'avatar', type: 'button', 'aria-haspopup': 'menu', 'aria-expanded': String(menuOpen), 'aria-label': 'Account menu', onClick: (e) => { e.stopPropagation(); menuOpen = !menuOpen; draw(); } }, initial(user.fullName)),
        menuOpen ? h('div', { class: 'dropdown-menu', role: 'menu' },
          h('div', { class: 'who' }, h('strong', {}, user.fullName), h('span', { class: 'muted small' }, user.email)),
          h('a', { href: '/onboarding', role: 'menuitem' }, icon('sliders-horizontal'), 'Edit skills and goals'),
          user.role === 'ADMIN' ? h('a', { href: '/admin.html', role: 'menuitem' }, icon('shield-check'), 'Admin Panel') : null,
          h('button', { type: 'button', role: 'menuitem', onClick: async () => {
            try { await logout(); toastSuccess('You have been logged out.'); navigate('/'); } catch (e) { toastError(e.message); }
          } }, icon('log-out'), 'Log out')) : null)
    ] : [
      h('a', { class: 'btn btn-ghost', href: '/login' }, 'Log in'),
      h('a', { class: 'btn btn-primary', href: '/signup' }, 'Sign up free')
    ];

    clear(root);
    root.append(h('header', { class: `nav${open ? ' open' : ''}` }, h('div', { class: 'container nav-inner' },
      h('a', { class: 'logo', href: '/' }, h('span', { class: 'logo-mark' }, icon('compass')), 'CareerLens'),
      h('button', { class: 'nav-toggle', type: 'button', 'aria-label': 'Toggle menu', 'aria-expanded': String(open), onClick: (e) => { e.stopPropagation(); open = !open; draw(); } }, icon(open ? 'x' : 'menu')),
      h('nav', { class: 'nav-links', 'aria-label': 'Primary' }, links),
      h('div', { class: 'nav-actions' }, actions))));
    refreshIcons();
  }

  subscribe(draw);
  window.addEventListener('route:changed', () => { open = false; menuOpen = false; draw(); });
  document.addEventListener('click', () => { if (menuOpen) { menuOpen = false; draw(); } });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && (menuOpen || open)) { menuOpen = open = false; draw(); } });
  draw();
}
