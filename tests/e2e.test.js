import './helpers/env.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { startDb, stopDb, need, app } from './helpers/db.js';
import { RoadmapItem } from '../server/models/RoadmapItem.js';
import { CalendarEvent } from '../server/models/CalendarEvent.js';
import { UserProgress } from '../server/models/UserProgress.js';
import { User } from '../server/models/User.js';
import { Role } from '../server/models/Role.js';
import { Course } from '../server/models/Course.js';

// Real browser-side modules + real Express server + real MongoDB (only the DOM is simulated by jsdom).
let server, base;
before(async () => { if (await startDb('e2e')) { server = app.listen(0); base = `http://127.0.0.1:${server.address().port}`; } });
after(async () => { server?.close(); await stopDb(); });

const realFetch = globalThis.fetch;
const wait = async (fn, ms = 5000) => { const end = Date.now() + ms; for (;;) { try { const v = await fn(); if (v) return v; } catch { /* retry */ } if (Date.now() > end) throw new Error('timeout waiting: ' + fn.toString().slice(0, 110)); await new Promise((r) => setTimeout(r, 25)); } };

function browser(page, html) {
  const dom = new JSDOM(html || '<!DOCTYPE html><body><div id="app-nav"></div><main id="view" tabindex="-1"></main><div id="toast-root"></div><div id="modal-root"></div></body>', { url: `${base}${page}`, pretendToBeVisual: true });
  const jar = {};
  const g = globalThis;
  for (const k of ['window', 'document', 'history', 'CustomEvent', 'Node', 'FormData']) Object.defineProperty(g, k, { value: dom.window[k], configurable: true, writable: true });
  Object.defineProperty(g, 'location', { get: () => dom.window.location, configurable: true });
  g.fetch = async (url, opts = {}) => {
    const res = await realFetch(base + url, { ...opts, headers: { ...opts.headers, Cookie: Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; ') } });
    for (const c of res.headers.getSetCookie()) { const [k, v] = c.split(';')[0].split('='); if (v) jar[k] = v; else delete jar[k]; }
    return res;
  };
  const $ = (s) => dom.window.document.querySelector(s), $$ = (s) => [...dom.window.document.querySelectorAll(s)];
  const submit = (form) => form.dispatchEvent(new dom.window.Event('submit', { cancelable: true, bubbles: true }));
  const byText = (sel, re) => $$(sel).find((e) => re.test(e.textContent));
  return { dom, $, $$, submit, byText, jar };
}
const loadApp = () => import(`../public/js/user/app.js?${Math.random()}`);

test('E2E user journey: home -> login -> roadmap (persisted toggle, quiz, gate) -> calendar (drag & drop) -> learning -> articles -> logout', async (t) => {
  if (!need(t)) return;
  const b = browser('/');
  await loadApp();

  await wait(() => /Backend \(Node\.js\) Developer/.test(b.$('.preview-card')?.textContent || ''));
  assert.ok(b.$$('.preview-list input').length >= 3);
  assert.ok(b.$$('.source-list a').length >= 4, 'sources come from the database');

  b.byText('.nav-actions a', /Log in/).click();
  await wait(() => b.$('#email') && b.$('#password'));
  b.$('#email').value = 'demo@careerlens.app'; b.$('#password').value = 'Demo1234!';
  b.submit(b.$('form'));
  await wait(() => b.dom.window.location.pathname === '/roadmap');
  await wait(() => b.$$('.phase').length === 4);
  assert.ok(b.jar.careerlens_token, 'cookie stored by the "browser"');
  assert.match(b.$('.avatar').textContent, /A/);
  assert.match(b.$('#phase-2').textContent, /67%/);
  assert.match(b.$('#phase-3').textContent, /Locked/);
  assert.ok(b.$$('#phase-3 input[type=checkbox]').every((c) => c.disabled));
  assert.match(b.$('#phase-1').textContent, /Passed/);

  b.$$('#phase-2 input[type=checkbox]').find((c) => !c.checked && !c.disabled).click();
  await wait(() => /83%/.test(b.$('#phase-2').textContent));
  const demo = await User.findOne({ email: 'demo@careerlens.app' });
  assert.equal((await UserProgress.findOne({ userId: demo._id })).completedItemIds.length, 9);

  assert.equal(b.dom.window.document.documentElement.innerHTML.includes('correctIndex'), false, 'no answers in the page');
  b.byText('#phase-2 button', /Take quiz/).click();
  const real = await RoadmapItem.findOne({ title: 'Check: Node.js & Express' });
  await wait(() => b.$('.modal input[type=radio]'));
  real.quizQuestions.forEach((q, i) => b.$(`.modal input[name="q${i}"][value="${q.correctIndex}"]`).click());
  b.byText('.modal button', /Submit answers/).click();
  await wait(() => /Passed/.test(b.$('.quiz-result')?.textContent || ''));
  await wait(() => /100%/.test(b.$('#phase-2').textContent));

  b.byText('#phase-2 button', /Verify and pass this phase/).click();
  await wait(() => !/Locked/.test(b.$('#phase-3').textContent));
  assert.ok(b.$$('#phase-3 input[type=checkbox]').some((c) => !c.disabled), 'phase 3 unlocked');

  b.$('.nav-links a[href="/calendar"]').click();
  await wait(() => b.$$('.cal-event').length > 0);
  const evEl = b.$$('.cal-event').find((e) => !e.classList.contains('COMPLETED'));
  const id = evEl.dataset.id;
  const before = await CalendarEvent.findById(id);
  const next = new Date(before.scheduledDate); next.setDate(next.getDate() + 1);
  const key = `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, '0')}-${String(next.getDate()).padStart(2, '0')}`;
  const cell = b.$(`.cal-cell[data-date="${key}"]`);
  assert.ok(cell, 'target day visible');
  evEl.dispatchEvent(new b.dom.window.Event('dragstart', { bubbles: true }));
  cell.dispatchEvent(new b.dom.window.Event('drop', { bubbles: true, cancelable: true }));
  await wait(async () => (await CalendarEvent.findById(id)).isPinned === true);
  const after = await CalendarEvent.findById(id);
  assert.equal(after.scheduledDate.getHours(), before.scheduledDate.getHours(), 'time of day preserved');
  assert.notEqual(after.scheduledDate.toISOString(), before.scheduledDate.toISOString());

  b.byText('button', /Add study block/).click();
  await wait(() => b.$('#sch-title'));
  b.$('#sch-title').value = 'E2E custom block';
  const when = new Date(Date.now() + 3 * 86400000);
  const p = (n) => String(n).padStart(2, '0');
  b.$('#sch-when').value = `${when.getFullYear()}-${p(when.getMonth() + 1)}-${p(when.getDate())}T19:00`;
  b.byText('.modal button', /Add to calendar/).click();
  await wait(async () => (await CalendarEvent.countDocuments({ title: 'E2E custom block' })) === 1);

  b.$('.nav-links a[href="/learning"]').click();
  await wait(() => b.$$('.course-card').length > 0);
  assert.match(b.$('.course-card').textContent, /Cached listing/);
  b.$('#lplat').value = 'COURSERA'; b.$('#lplat').dispatchEvent(new b.dom.window.Event('change'));
  await wait(() => b.$$('.course-card').length > 0 && b.$$('.course-card').every((c) => /Coursera/.test(c.textContent)));

  b.$('.nav-links a[href="/articles"]').click();
  await wait(() => b.$$('.article-card').length >= 9);
  const card = b.$$('.article-card').find((c) => !/Saved/.test(c.textContent));
  [...card.querySelectorAll('button')].find((x) => /Save/.test(x.textContent)).click();
  await wait(async () => (await User.findOne({ email: 'demo@careerlens.app' })).savedArticles.length === 3);

  b.$('.avatar').click();
  b.byText('.dropdown-menu button', /Log out/).click();
  await wait(() => !b.jar.careerlens_token && b.dom.window.location.pathname === '/');
  b.dom.window.close();
});

test('E2E signup -> onboarding -> generated roadmap and calendar for a brand-new user', async (t) => {
  if (!need(t)) return;
  const b = browser('/signup?role=data-analyst');
  await loadApp();
  await wait(() => b.$('#fullName'));
  assert.equal(b.$('#targetRoleSlug').value, 'data-analyst', 'role from the query string is preselected');
  b.$('#fullName').value = 'Nour Tester'; b.$('#email').value = `nour${Date.now()}@test.co`;
  b.$('#password').value = 'Passw0rd!x'; b.$('#confirmPassword').value = 'Passw0rd!x';
  b.$('#weeklyStudyHours').value = '8';
  b.submit(b.$('form'));
  await wait(() => b.dom.window.location.pathname === '/onboarding');
  await wait(() => b.$$('.skill-row').length >= 19);
  assert.equal(b.$('input[name=role]:checked').value, 'data-analyst');
  b.$$('.skill-row').find((r) => /Python/.test(r.textContent)).querySelector('input[type=checkbox]').click();
  b.$$('.skill-row').find((r) => /SQL/.test(r.textContent)).querySelector('input[type=checkbox]').click();
  b.submit(b.$('form'));
  await wait(() => b.$('.result-grid'));
  assert.match(b.$('.result-grid').textContent, /Rules-based/);
  assert.match(b.$('#view').textContent, /not verified labor-market statistics/);
  const u = await User.findOne({ fullName: 'Nour Tester' });
  assert.equal(u.weeklyStudyHours, 8); assert.equal(u.skills.length, 2); assert.ok(u.timezone);
  assert.ok(await CalendarEvent.countDocuments({ userId: u._id }) > 0);
  b.$('a.btn[href="/roadmap"]').click();
  await wait(() => b.$$('.phase').length === 4);
  assert.match(b.$('h1').textContent, /Data Analyst/);
  b.dom.window.close();
});

test('E2E roles page uses real analytics; admin app works end-to-end against the real API', async (t) => {
  if (!need(t)) return;
  const r = browser('/roles?role=ai-ml-engineer&region=Europe');
  await loadApp();
  await wait(() => /Not yet sourced/.test(r.$('.kpi-grid')?.textContent || ''));
  assert.equal(r.$('#role-select').value, 'ai-ml-engineer');
  assert.equal(r.$$('.bar-row').length, 5);
  r.dom.window.close();

  const a = browser('/admin.html', '<!DOCTYPE html><body class="admin"><div id="admin-root"></div><div id="toast-root"></div><div id="modal-root"></div></body>');
  await import(`../public/js/admin/adminApp.js?${Math.random()}`);
  await wait(() => a.$('#a-email'));
  a.$('#a-email').value = 'admin@careerlens.app'; a.$('#a-pass').value = 'Admin1234!';
  a.submit(a.$('form'));
  await wait(() => a.$$('.sidebar nav a').length === 7);
  await wait(() => a.$$('.kpi .kpi-value').length === 4);
  const kpis = a.$$('.kpi .kpi-value').map((e) => Number(e.textContent));
  assert.equal(kpis[1], await Role.countDocuments({ isPublished: true }));
  assert.equal(kpis[2], await Course.countDocuments());
  a.dom.window.location.hash = '#roles';
  await wait(() => a.$$('.table tbody tr').length === 4);
  a.dom.window.location.hash = '#users';
  await wait(() => a.$$('.table tbody tr').some((tr) => /demo@careerlens\.app/.test(tr.textContent)));
  a.dom.window.location.hash = '#roadmap';
  await wait(() => a.$$('.phase-box').length === 4);
  assert.ok(a.$$('.item-row').length >= 12);
  a.dom.window.location.hash = '#courses';
  await wait(() => a.$$('#sync-panel').length === 1 && a.$$('.table tbody tr').length > 0);
  a.dom.window.close();
});
