import { h, icon, refreshIcons, browserTz } from '../../shared/dom.js';
import { api } from '../../shared/api.js';
import { validateLogin, validateRegister } from '../../shared/validators.js';
import { setUser, loadSession } from '../state.js';
import { toastSuccess } from '../../shared/toast.js';

const REGIONS = ['Global', 'MENA', 'North America', 'Europe', 'South Asia', 'Remote'];

function field(id, label, input, errorId = `${id}-error`) {
  return h('div', { class: 'field' }, h('label', { for: id }, label), input, h('p', { class: 'field-error', id: errorId, role: 'alert' }));
}
function showErrors(form, errors, topId) {
  form.querySelectorAll('.field-error').forEach((p) => { p.textContent = ''; });
  form.querySelectorAll('[aria-invalid]').forEach((i) => i.removeAttribute('aria-invalid'));
  const top = form.querySelector(`#${topId}`);
  top.classList.add('hidden'); top.textContent = '';
  let first = true;
  for (const [name, msg] of Object.entries(errors)) {
    const input = form.elements[name];
    const p = form.querySelector(`#${name}-error`);
    if (input && p) { p.textContent = msg; input.setAttribute('aria-invalid', 'true'); if (first) { input.focus(); first = false; } }
    else { top.textContent = msg; top.classList.remove('hidden'); }
  }
}

async function afterAuth(navigate, query, user) {
  setUser(user);
  const next = query.get('next');
  if (next && next.startsWith('/') && !next.startsWith('//')) return navigate(next);
  navigate(user.role === 'ADMIN' ? '/roles' : user.targetRoleId ? '/roadmap' : '/onboarding');
}

export async function render(root, { mode, query, navigate }) {
  const isLogin = mode === 'login';
  document.title = `${isLogin ? 'Log in' : 'Sign up'} | CareerLens`;
  const config = await api.get('/api/auth/config').then((r) => r.data).catch(() => ({ demoLoginEnabled: false }));
  const roles = isLogin ? [] : await api.get('/api/roles').then((r) => r.data.roles).catch(() => []);

  const topError = h('div', { class: 'alert alert-error hidden', id: 'form-error', role: 'alert' });
  const submit = h('button', { class: 'btn btn-primary btn-block btn-lg', type: 'submit' }, isLogin ? 'Log in' : 'Create account');
  const form = h('form', { novalidate: true, class: 'stack', style: '--gap:0' }, topError);

  if (isLogin) {
    form.append(
      field('email', 'Email', h('input', { class: 'input', id: 'email', name: 'email', type: 'email', autocomplete: 'email', required: true })),
      field('password', 'Password', h('input', { class: 'input', id: 'password', name: 'password', type: 'password', autocomplete: 'current-password', required: true })),
      h('label', { class: 'check', style: 'margin-bottom:16px' }, h('input', { type: 'checkbox', name: 'remember' }), 'Remember me for 30 days'));
  } else {
    const preRole = query.get('role') || '';
    form.append(
      field('fullName', 'Full name', h('input', { class: 'input', id: 'fullName', name: 'fullName', autocomplete: 'name', required: true })),
      field('email', 'Email', h('input', { class: 'input', id: 'email', name: 'email', type: 'email', autocomplete: 'email', required: true })),
      h('div', { class: 'auth-grid-2' },
        field('password', 'Password', h('input', { class: 'input', id: 'password', name: 'password', type: 'password', autocomplete: 'new-password', minlength: '8', required: true })),
        field('confirmPassword', 'Confirm password', h('input', { class: 'input', id: 'confirmPassword', name: 'confirmPassword', type: 'password', autocomplete: 'new-password', required: true }))),
      field('targetRoleSlug', 'Target role', h('select', { class: 'select', id: 'targetRoleSlug', name: 'targetRoleSlug' },
        h('option', { value: '' }, "I'm not sure yet"), roles.map((r) => h('option', { value: r.slug, selected: r.slug === preRole }, r.title)))),
      h('div', { class: 'auth-grid-2' },
        field('region', 'Target region', h('select', { class: 'select', id: 'region', name: 'region' }, REGIONS.map((r) => h('option', { value: r }, r)))),
        field('weeklyStudyHours', 'Study hours / week', h('input', { class: 'input', id: 'weeklyStudyHours', name: 'weeklyStudyHours', type: 'number', min: '1', max: '80', value: '10', required: true }))));
  }
  form.append(submit);

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const v = Object.fromEntries(new FormData(form).entries());
    v.remember = form.elements.remember?.checked === true;
    const errors = isLogin ? validateLogin(v) : validateRegister(v);
    showErrors(form, errors, 'form-error');
    if (Object.keys(errors).length) return;
    submit.disabled = true; submit.textContent = isLogin ? 'Logging in...' : 'Creating account...';
    try {
      const body = isLogin ? { email: v.email, password: v.password, remember: v.remember }
        : { ...v, weeklyStudyHours: Number(v.weeklyStudyHours), timezone: browserTz() };
      const { data } = await api.post(isLogin ? '/api/auth/login' : '/api/auth/register', body);
      toastSuccess(isLogin ? 'Welcome back!' : 'Account created. Let us set up your roadmap.');
      if (isLogin) await afterAuth(navigate, query, data.user);
      else { setUser(data.user); navigate('/onboarding'); }
    } catch (err) {
      const fe = {};
      (err.errors || []).forEach((x) => { if (x.field) fe[x.field] = x.message; });
      showErrors(form, Object.keys(fe).length ? fe : { _form: err.message }, 'form-error');
      submit.disabled = false; submit.textContent = isLogin ? 'Log in' : 'Create account';
    }
  });

  const demo = (type) => async () => {
    try {
      await api.post('/api/auth/demo', { type });
      const user = await loadSession();
      toastSuccess(`Logged in as demo ${type}.`);
      await afterAuth(navigate, query, user);
    } catch (err) { showErrors(form, { _form: err.message }, 'form-error'); }
  };

  root.append(h('div', { class: 'auth-wrap' }, h('div', { class: 'card auth-card' },
    h('h1', {}, isLogin ? 'Welcome back' : 'Create your account'),
    h('p', {}, isLogin ? 'Log in to continue your roadmap.' : 'Free to start. No credit card.'),
    form,
    config.demoLoginEnabled ? h('div', {}, h('div', { class: 'divider' }, 'Local development demo'),
      h('div', { class: 'auth-grid-2' },
        h('button', { class: 'btn btn-secondary', type: 'button', onClick: demo('user') }, icon('user'), 'Demo User'),
        h('button', { class: 'btn btn-secondary', type: 'button', onClick: demo('admin') }, icon('shield-check'), 'Demo Admin'))) : null,
    h('p', { class: 'center small', style: 'margin:20px 0 0' },
      isLogin ? ["New here? ", h('a', { href: '/signup' }, 'Create an account')] : ['Already registered? ', h('a', { href: '/login' }, 'Log in')]))));
  refreshIcons();
}
