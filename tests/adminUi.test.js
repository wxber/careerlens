import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';

// Boots the real admin app modules in a DOM against a stubbed API.
const ADMIN = { _id: 'adm1', fullName: 'Admin One', email: 'admin@careerlens.app', role: 'ADMIN' };
const ROLE = { _id: 'r1', slug: 'backend', title: 'Backend Dev', category: 'Backend', demandLevel: 'HIGH', isPublished: true, salaryRanges: {}, regionalDemand: {}, sources: [], coreTechTags: [] };
const pg = { total: 1, page: 1, limit: 15, pages: 1 };

function setup(me, overrides) {
  const dom = new JSDOM('<!DOCTYPE html><body class="admin"><div id="admin-root"></div><div id="toast-root"></div><div id="modal-root"></div></body>', { url: 'http://localhost:5000/admin.html', pretendToBeVisual: true });
  const calls = [];
  const reply = (data, status = 200) => ({ ok: status < 400, status, json: async () => (status < 400 ? { success: true, message: 'ok', data } : { success: false, message: data.message, errors: data.errors || [] }) });
  const g = globalThis;
  for (const k of ['window', 'document', 'history', 'CustomEvent', 'Node', 'FormData', 'HashChangeEvent']) Object.defineProperty(g, k, { value: dom.window[k], configurable: true, writable: true });
  Object.defineProperty(g, 'location', { get: () => dom.window.location, configurable: true });
  g.fetch = async (url, opts = {}) => {
    const path = url.split('?')[0];
    calls.push({ method: opts.method || 'GET', url, path, body: opts.body ? JSON.parse(opts.body) : undefined, headers: opts.headers });
    const o = overrides?.(path, opts, reply, url);
    if (o) return o;
    if (path === '/api/auth/me') return me ? reply({ user: me }) : reply({ message: 'Authentication required' }, 401);
    if (path === '/api/auth/logout') return reply({});
    if (path === '/api/admin/dashboard') return reply({ kpis: { users: 7, publishedRoles: 4, courses: 64, publishedArticles: 10 }, recentUsers: [{ fullName: 'Sara', email: 's@x.co', role: 'USER', createdAt: new Date().toISOString() }], recentSync: [{ platform: 'UDEMY', status: 'FALLBACK', startedAt: new Date().toISOString(), insertedCount: 3, updatedCount: 0, failedCount: 0 }], platformCounts: [{ platform: 'UDEMY', count: 23 }] });
    if (path === '/api/admin/roles') return reply({ roles: [ROLE], pagination: pg });
    return reply({ message: 'not stubbed ' + path }, 404);
  };
  return { dom, calls, $: (s) => dom.window.document.querySelector(s), $$: (s) => [...dom.window.document.querySelectorAll(s)] };
}
const tick = (ms = 40) => new Promise((r) => setTimeout(r, ms));
const boot = async (me, overrides, hash = '') => {
  const env = setup(me, overrides);
  if (hash) env.dom.window.location.hash = hash;
  await import(`../public/js/admin/adminApp.js?${Math.random()}`);
  await tick(150);
  return env;
};
const byText = (els, re) => els.find((e) => re.test(e.textContent));

test('logged out: only the admin sign-in is shown; a non-admin login is rejected and signed out', async () => {
  const { dom, $, $$, calls } = await boot(null, (path, opts, reply) => {
    if (path === '/api/auth/login') return reply({ user: { fullName: 'Reg', role: 'USER' } });
  });
  assert.match($('.login-card').textContent, /Administrator sign-in/);
  assert.equal($$('.sidebar').length, 0);
  $('#a-email').value = 'reg@x.co'; $('#a-pass').value = 'password1';
  $('form').dispatchEvent(new dom.window.Event('submit', { cancelable: true }));
  await tick(80);
  assert.match($('.alert-error').textContent, /not an administrator/);
  assert.ok(calls.some((c) => c.path === '/api/auth/logout'), 'session of the non-admin is cleared');
  assert.equal($$('.sidebar').length, 0);
  dom.window.close();
});

test('regular user signed in: access denied screen, zero admin API calls', async () => {
  const { dom, $, $$, calls } = await boot({ _id: 'u1', fullName: 'Reg User', role: 'USER' });
  assert.match($('.login-card').textContent, /Administrator access required/);
  assert.equal($$('.sidebar').length, 0);
  assert.equal(calls.filter((c) => c.path.startsWith('/api/admin')).length, 0);
  dom.window.close();
});

test('admin: layout with 7 sections; overview shows database KPIs, recent data and quick actions', async () => {
  const { dom, $, $$ } = await boot(ADMIN);
  assert.equal($$('.sidebar nav a').length, 7);
  assert.deepEqual($$('.sidebar nav a').map((a) => a.textContent), ['Overview', 'Roles & Market Intelligence', 'Roadmap Builder', 'Skills Taxonomy', 'Courses & Scrapers', 'Articles & Verdicts', 'Users & Access Control']);
  assert.deepEqual($$('.kpi .kpi-value').map((e) => e.textContent), ['7', '4', '64', '10']);
  assert.match($('#admin-content').textContent, /Sara/);
  assert.match($('#admin-content').textContent, /FALLBACK/);
  assert.match($('.topbar').textContent, /Admin One/);
  assert.ok($('.topbar a[href="/"]'), 'Open User App link');
  assert.equal($('.sidebar nav a[aria-current="page"]').textContent, 'Overview');
  dom.window.close();
});

test('roles manager: lists from API, server field errors appear inline, publish toggle persists', async () => {
  const { dom, $, $$, calls } = await boot(ADMIN, (path, opts, reply) => {
    if (path === '/api/admin/roles' && opts.method === 'POST') return reply({ message: 'Title must be 2-120 characters.', errors: [{ field: 'title', message: 'Title must be 2-120 characters.' }] }, 400);
    if (path === '/api/admin/roles/r1' && opts.method === 'PATCH') return reply({ role: { ...ROLE, isPublished: false } });
  }, '#roles');
  await tick(100);
  assert.match($('.table').textContent, /Backend Dev/);
  byText($$('button'), /New role/).click();
  assert.match($('.modal').textContent, /Salary ranges/);
  byText($$('.modal button'), /^Save$/).click();
  await tick(80);
  assert.match($('.modal .field-error').textContent + $$('.modal .field-error').map((e) => e.textContent).join(''), /Title must be/);
  const post = calls.find((c) => c.method === 'POST' && c.path === '/api/admin/roles');
  assert.equal(post.headers['X-Requested-With'], 'CareerLens');
  byText($$('.modal button'), /Cancel/).click();
  $('button[aria-label="Unpublish"]').click();
  await tick(60);
  assert.deepEqual(calls.find((c) => c.method === 'PATCH' && c.path === '/api/admin/roles/r1').body, { isPublished: false });
  dom.window.close();
});

test('users manager: own row is locked, demote needs confirmation, server last-admin refusal is shown', async () => {
  const users = [{ _id: 'adm1', fullName: 'Admin One', email: 'a@x', role: 'ADMIN', isActive: true, roadmapCompletionPct: 0, createdAt: new Date().toISOString() },
    { _id: 'adm2', fullName: 'Admin Two', email: 'b@x', role: 'ADMIN', isActive: true, targetRoleId: { title: 'Backend Dev' }, roadmapCompletionPct: 67, createdAt: new Date().toISOString() }];
  const { dom, $, $$, calls } = await boot(ADMIN, (path, opts, reply) => {
    if (path === '/api/admin/users' && (opts.method || 'GET') === 'GET') return reply({ users, pagination: pg });
    if (path === '/api/admin/users/adm2' && opts.method === 'PATCH') return reply({ message: 'This is the last active administrator and cannot be demoted or suspended.' }, 409);
  }, '#users');
  await tick(100);
  const rows = $$('.table tbody tr');
  assert.equal(rows.length, 2);
  assert.ok([...rows[0].querySelectorAll('button')].every((b) => b.disabled), 'cannot act on own account');
  assert.match(rows[1].textContent, /67%/);
  byText([...rows[1].querySelectorAll('button')], /Demote/).click();
  assert.match($('.modal').textContent, /lose access to the admin panel/);
  assert.equal(calls.filter((c) => c.method === 'PATCH').length, 0, 'nothing sent before confirming');
  byText($$('.modal button'), /^Demote$/).click();
  await tick(80);
  assert.deepEqual(calls.find((c) => c.method === 'PATCH').body, { role: 'USER' });
  assert.match($('#toast-root').textContent, /last active administrator/);
  dom.window.close();
});

test('skills manager: deleting an in-use skill needs a second explicit confirmation, then forces detach', async () => {
  const skill = { _id: 's1', name: 'Node.js', slug: 'nodejs', category: 'Backend' };
  const { dom, $, $$, calls } = await boot(ADMIN, (path, opts, reply, url) => {
    if (path === '/api/admin/skills' && (opts.method || 'GET') === 'GET') return reply({ skills: [skill], pagination: pg });
    if (path === '/api/admin/skills/s1' && opts.method === 'DELETE') return url.includes('force=true') ? reply({ detachedItems: 3, detachedUsers: 2 }) : reply({ message: 'This skill is used by 3 roadmap task(s) and 2 user profile(s).', errors: [{ code: 'IN_USE', items: 3, users: 2 }] }, 409);
  }, '#skills');
  await tick(100);
  $('button[aria-label="Delete"]').click();
  byText($$('.modal button'), /^Delete$/).click();
  await tick(80);
  assert.match($('.modal').textContent, /Skill is in use/);
  byText($$('.modal button'), /Remove and detach/).click();
  await tick(80);
  assert.ok(calls.some((c) => c.method === 'DELETE' && c.url.endsWith('?force=true')));
  assert.match($('#toast-root').textContent, /Detached from 3 task/);
  dom.window.close();
});

test('courses manager: sync is confirmed, shows progress, and honestly reports FALLBACK', async () => {
  const { dom, $, $$, calls } = await boot(ADMIN, (path, opts, reply) => {
    if (path === '/api/admin/skills') return reply({ skills: [{ _id: 's1', name: 'Node.js', slug: 'nodejs', category: 'Backend' }], pagination: pg });
    if (path === '/api/admin/courses' && (opts.method || 'GET') === 'GET') return reply({ courses: [{ _id: 'c1', title: 'Course A', platform: 'UDEMY', difficulty: 'BEGINNER', isFree: false, dataSource: 'FALLBACK', matchedSkillTags: ['nodejs'], isFeatured: false }], pagination: pg });
    if (path === '/api/admin/sync-history') return reply({ history: [], pagination: pg });
    if (path === '/api/admin/courses/sync') return reply({ skills: ['nodejs'], results: [{ platform: 'UDEMY', status: 'FALLBACK', inserted: 23, updated: 0, failed: 0, usedFallback: true, errors: ['UDEMY unavailable: credentials not configured'] }, { platform: 'COURSERA', status: 'SUCCESS', inserted: 4, updated: 1, failed: 0, usedFallback: false, errors: [] }], totals: {} });
  }, '#courses');
  await tick(120);
  assert.match($('.table').textContent, /Course A/);
  assert.match($('.table').textContent, /FALLBACK/);
  $('#kw').value = 'Unknown Skill';
  byText($$('button'), /Sync selected skills/).click();
  await tick(60);
  assert.match($('.field-error').textContent, /not in the skills taxonomy/);
  byText($$('button'), /Sync All Active Skills/).click();
  await tick(40);
  assert.match($('.modal').textContent, /recorded as FALLBACK/);
  assert.equal(calls.filter((c) => c.path === '/api/admin/courses/sync').length, 0, 'not started before confirmation');
  byText($$('.modal button'), /Start sync/).click();
  await tick(120);
  assert.deepEqual(calls.find((c) => c.path === '/api/admin/courses/sync').body, { platform: 'ALL', skills: [] });
  assert.match($('#sync-panel').textContent, /Live source unavailable/);
  assert.match($('#sync-panel').textContent, /SUCCESS/);
  dom.window.close();
});
