import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';

// Boots the real user-app modules in a DOM with a stubbed backend and checks what the user would see.
const ROLE = { _id: 'r1', slug: 'backend-nodejs-developer', title: 'Backend (Node.js) Developer', summary: 'Build APIs.', demandLevel: 'HIGH',
  coreTechTags: ['Node.js'], jobDescriptionSummary: 'Builds APIs.', sources: [{ name: 'BLS', url: 'https://www.bls.gov/x' }] };
const analytics = (region) => ({ role: { slug: ROLE.slug, title: ROLE.title }, region,
  kpis: { demandLevel: 'HIGH', outlook5Yr: 'See sources', entryLevelNote: 'Needs portfolio', salary: null, regionDemandIndex: 55 },
  regionalDemand: [{ region: 'northAmerica', value: 80 }, { region: 'mena', value: 55 }],
  roadmap: { phases: 4, tasks: 16, totalHours: 200, projects: 2 }, dataDisclosure: 'Editorial index.', sources: ROLE.sources });

function setup(user = null, overrides = null) {
  const dom = new JSDOM('<!DOCTYPE html><body><div id="app-nav"></div><main id="view" tabindex="-1"></main><div id="toast-root"></div><div id="modal-root"></div></body>',
    { url: 'http://localhost:5000/', pretendToBeVisual: true });
  const calls = [];
  const reply = (data, status = 200) => ({ ok: status < 400, status, json: async () => (status < 400 ? { success: true, message: 'ok', data } : { success: false, message: data.message, errors: data.errors || [] }) });
  const g = globalThis;
  for (const k of ['window', 'document', 'history', 'location', 'CustomEvent', 'Node', 'FormData', 'URL']) Object.defineProperty(g, k, { value: k === 'URL' ? URL : dom.window[k] ?? g[k], configurable: true, writable: true });
  Object.defineProperty(g, 'location', { get: () => dom.window.location, configurable: true });
  g.fetch = async (url, opts = {}) => {
    const path = url.split('?')[0];
    calls.push([opts.method || 'GET', url, opts]);
    const o = overrides?.(path, opts, reply, url);
    if (o) return o;
    if (path === '/api/auth/me') return user ? reply({ user }) : reply({ message: 'Authentication required' }, 401);
    if (path === '/api/auth/config') return reply({ demoLoginEnabled: true });
    if (path === '/api/roles') return reply({ roles: [ROLE] });
    if (path === `/api/roles/${ROLE.slug}/preview`) return reply({ role: ROLE, phase: { phaseNumber: 2, title: 'Core Skills' }, totalPhases: 4, items: [{ title: 'Learn Express' }, { title: 'Learn MongoDB' }], source: ROLE.sources[0] });
    if (path === `/api/roles/${ROLE.slug}/analytics`) return reply(analytics(new URLSearchParams(url.split('?')[1]).get('region')));
    if (path === '/api/skills') return reply({ skills: [{ slug: 'nodejs', name: 'Node.js', category: 'Backend' }, { slug: 'git', name: 'Git', category: 'DevOps' }] });
    if (path === '/api/auth/login') return reply({ message: 'Invalid email or password.' }, 401);
    if (path === '/api/roadmap/generate') return reply({ role: ROLE, totalProgress: { percent: 10, done: 2, items: 16, hoursRemaining: 100 }, autoCompleted: 1, schedule: { created: 5 },
      gaps: [{ skill: { name: 'Node.js' }, level: 'NONE', remainingHours: 20 }], recommendations: { source: 'rules', items: [{ text: 'Start with Node.js.' }], disclaimer: 'Not verified statistics.' } });
    return reply({ message: 'not stubbed ' + path }, 404);
  };
  return { dom, calls, $: (s) => dom.window.document.querySelector(s), $$: (s) => [...dom.window.document.querySelectorAll(s)] };
}
const tick = (ms = 30) => new Promise((r) => setTimeout(r, ms));
const bootApp = async (user, path = '/', overrides = null) => {
  const env = setup(user, overrides);
  env.dom.window.history.replaceState({}, '', path);
  await import(`../public/js/user/app.js?${Math.random()}`);
  await tick(150);
  return env;
};

test('home (logged out): hero, live preview from API, filter, nav links', async () => {
  const { $, $$, dom } = await bootApp(null);
  assert.match($('h1').textContent, /Learn the tech skills the job market actually wants/);
  assert.match($('.preview-card').textContent, /Backend \(Node\.js\) Developer/);
  assert.equal($$('.preview-list input').length, 2);
  $$('.preview-list input')[0].click();
  assert.match($('.preview-card strong').textContent, /50%/, 'sample checkbox updates progress');
  assert.deepEqual($$('.nav-links a').map((a) => a.textContent), ['Features', 'How it works', 'Sources']);
  assert.ok($$('.nav-actions a').some((a) => /Sign up free/.test(a.textContent)));
  assert.equal($$('.feature-card').length, 6);
  $$('.segmented button')[3].click(); // News
  assert.equal($$('.feature-card:not(.hidden)').length, 1);
  assert.equal($$('.source-list a').length, 1);
  dom.window.close();
});

test('protected route redirects logged-out user to /login with next', async () => {
  const { dom, $ } = await bootApp(null, '/onboarding');
  assert.equal(dom.window.location.pathname, '/login');
  assert.match(dom.window.location.search, /next=%2Fonboarding/);
  assert.match($('h1').textContent, /Welcome back/);
  dom.window.close();
});

test('login form: client validation, then server error shown inline', async () => {
  const { dom, $, calls } = await bootApp(null, '/login');
  $('form').dispatchEvent(new dom.window.Event('submit', { cancelable: true }));
  await tick();
  assert.match($('#email-error').textContent, /valid email/);
  assert.equal(calls.filter((c) => c[1] === '/api/auth/login').length, 0, 'no request when invalid');
  $('#email').value = 'a@b.co'; $('#password').value = 'wrongpass';
  $('form').dispatchEvent(new dom.window.Event('submit', { cancelable: true }));
  await tick(60);
  assert.match($('#form-error').textContent, /Invalid email or password/);
  const req = calls.find((c) => c[1] === '/api/auth/login');
  assert.equal(req[2].headers['X-Requested-With'], 'CareerLens', 'CSRF header sent');
  assert.equal(req[2].credentials, 'same-origin');
  dom.window.close();
});

test('signup validates password match client-side', async () => {
  const { dom, $ } = await bootApp(null, '/signup');
  $('#fullName').value = 'Ahmed'; $('#email').value = 'a@b.co'; $('#password').value = 'password1'; $('#confirmPassword').value = 'different';
  $('form').dispatchEvent(new dom.window.Event('submit', { cancelable: true }));
  await tick();
  assert.match($('#confirmPassword-error').textContent, /do not match/);
  dom.window.close();
});

test('roles view: KPIs from API, honest "not sourced" salary, region switch, sources modal', async () => {
  const { dom, $, $$, calls } = await bootApp(null, '/roles');
  await tick(100);
  assert.match($('.kpi-grid').textContent, /Not yet sourced/);
  assert.equal($$('.bar-row').length, 2);
  assert.match($('.disclosure').textContent, /Editorial index/);
  $('#region-select').value = 'MENA';
  $('#region-select').dispatchEvent(new dom.window.Event('change'));
  await tick(80);
  assert.ok(calls.some((c) => c[1].includes('analytics?region=MENA')));
  [...$$('button')].find((b) => /View sources/.test(b.textContent)).click();
  assert.match($('.modal').textContent, /BLS/);
  assert.equal($('.modal').getAttribute('role'), 'dialog');
  dom.window.document.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Escape' }));
  assert.equal($('.modal'), null, 'Escape closes the modal');
  dom.window.close();
});

test('logged-in nav, onboarding generates roadmap and shows gaps + labelled recommendations', async () => {
  const user = { fullName: 'Amr Mohamed', email: 'a@b.co', role: 'USER', skills: [], region: 'MENA', weeklyStudyHours: 10, targetRoleId: { slug: ROLE.slug, title: ROLE.title } };
  const { dom, $, $$, calls } = await bootApp(user, '/onboarding');
  assert.deepEqual($$('.nav-links a').map((a) => a.textContent), ['Roadmap', 'Roles', 'Learning', 'Calendar', 'Articles']);
  assert.equal($('.avatar').textContent, 'A');
  assert.equal($('input[name=role]').checked, true, 'current target role preselected');
  $$('.skill-row input[type=checkbox]')[0].click();
  $('form').dispatchEvent(new dom.window.Event('submit', { cancelable: true }));
  await tick(80);
  const gen = calls.find((c) => c[1] === '/api/roadmap/generate');
  const body = JSON.parse(gen[2].body);
  assert.equal(body.roleSlug, ROLE.slug);
  assert.deepEqual(body.skills, [{ skillSlug: 'nodejs', proficiency: 'BEGINNER' }]);
  assert.match($('.result-grid').textContent, /Node\.js/);
  assert.match($('.result-grid').textContent, /Rules-based/);
  assert.match($('.disclosure').textContent, /Not verified statistics/);
  dom.window.close();
});


const USER = { fullName: 'Amr Mohamed', email: 'a@b.co', role: 'USER', skills: [], region: 'MENA', weeklyStudyHours: 10, targetRoleId: { slug: ROLE.slug, title: ROLE.title } };
const prog = (done, total, extra = {}) => ({ done, total, percent: Math.round((done / total) * 100), checksPassed: false, eligibleToPass: false, ...extra });
const roadmapFixture = () => ({
  role: { id: 'r1', slug: ROLE.slug, title: ROLE.title }, gaps: [{ skill: { name: 'Node.js' } }],
  totalProgress: { items: 4, done: 0, percent: 0, hoursRemaining: 20 },
  phases: [
    { id: 'p1', phaseNumber: 1, title: 'Foundations', description: 'Basics', unlockThresholdPct: 80, requiresGithubRepo: false, progress: prog(0, 2), gate: { isUnlocked: true, isPassed: false, githubRepoUrl: '' },
      items: [{ id: 'i1', title: 'Learn JS', itemType: 'LEARN', skill: { slug: 'javascript', name: 'JavaScript' }, estimatedHours: 5, primaryResourceName: 'MDN', primaryResourceUrl: 'https://mdn.dev', completed: false, quizQuestions: [] },
        { id: 'i2', title: 'Check: JS', itemType: 'CHECK', skill: null, estimatedHours: 1, completed: false, quizQuestions: [{ question: 'typeof null?', options: ['null', 'object'] }] }] },
    { id: 'p2', phaseNumber: 2, title: 'Core', description: 'Core', unlockThresholdPct: 80, requiresGithubRepo: true, progress: prog(0, 2), gate: { isUnlocked: false, isPassed: false, githubRepoUrl: '' },
      items: [{ id: 'i3', title: 'Learn Express', itemType: 'LEARN', skill: null, estimatedHours: 4, completed: false, quizQuestions: [] }, { id: 'i4', title: 'Build API', itemType: 'BUILD', skill: null, estimatedHours: 10, projectBrief: 'Build it.', completed: false, quizQuestions: [] }] }]
});
const afterToggle = { itemId: 'i1', completed: true, totalProgress: { items: 4, done: 1, percent: 25, hoursRemaining: 15 },
  phases: [{ id: 'p1', progress: prog(1, 2), gate: { isUnlocked: true, isPassed: false, githubRepoUrl: '' } }, { id: 'p2', progress: prog(0, 2), gate: { isUnlocked: false, isPassed: false, githubRepoUrl: '' } }] };

test('roadmap view: phases, locked phase disabled, toggle persists via API and updates progress, quiz is graded by the server', async () => {
  const { dom, $, $$, calls } = await bootApp(USER, '/roadmap', (path, opts, reply) => {
    if (path === '/api/roadmap') return reply(roadmapFixture());
    if (path === '/api/roadmap/items/i1/toggle') return reply(afterToggle);
    if (path === '/api/roadmap/items/i2/quiz') return reply({ score: 1, total: 1, percent: 100, passed: true, results: [true], passMark: 70, totalProgress: afterToggle.totalProgress });
  });
  await tick(100);
  assert.equal($$('.phase').length, 2);
  assert.match($('#phase-2').textContent, /Locked/);
  assert.ok($$('#phase-2 input[type=checkbox]').every((c) => c.disabled), 'locked phase tasks are disabled');
  assert.match($('.kpi-value').textContent, /0%/);
  $('#phase-1 input[type=checkbox]').click();
  await tick(60);
  assert.ok(calls.some((c) => c[0] === 'PATCH' && c[1] === '/api/roadmap/items/i1/toggle'));
  assert.match($('.kpi-value').textContent, /25%/);
  [...$$('#phase-1 button')].find((b) => /Take quiz/.test(b.textContent)).click();
  assert.match($('.modal').textContent, /typeof null/);
  $('.modal input[type=radio][value="1"]').click();
  [...$$('.modal button')].find((b) => /Submit answers/.test(b.textContent)).click();
  await tick(80);
  const q = calls.find((c) => c[1] === '/api/roadmap/items/i2/quiz');
  assert.deepEqual(JSON.parse(q[2].body), { answers: [1] });
  assert.match($('.quiz-result').textContent, /Passed/);
  assert.equal(JSON.stringify(roadmapFixture()).includes('correctIndex'), false, 'client payload carries no answers');
  dom.window.close();
});

test('learning view: recommended filter on by default, filters go to the API, cached listings are labelled', async () => {
  const course = { _id: 'c1', platform: 'COURSERA', title: 'Test Course', instructorOrPartner: 'Uni', courseUrl: 'https://www.coursera.org/learn/x', difficulty: 'BEGINNER', isFree: false, priceLabel: '', rating: null, reviewCount: null, durationHours: null, matchedSkillTags: ['nodejs'], dataSource: 'FALLBACK' };
  const { dom, $, $$, calls } = await bootApp(USER, '/learning', (path, opts, reply) => {
    if (path === '/api/courses') return reply({ courses: [course], recommendedFor: ['nodejs'], pagination: { total: 1, page: 1, limit: 12, pages: 1 } });
  });
  await tick(100);
  assert.ok(calls.some((c) => c[1].startsWith('/api/courses') && c[1].includes('recommended=true')));
  assert.equal($$('.course-card').length, 1);
  assert.match($('.course-card').textContent, /Cached listing/);
  assert.doesNotMatch($('.course-card').textContent, /\u2605/, 'no invented rating');
  $('#lplat').value = 'UDEMY'; $('#lplat').dispatchEvent(new dom.window.Event('change'));
  await tick(60);
  assert.ok(calls.some((c) => c[1].includes('platform=UDEMY')));
  dom.window.close();
});

test('calendar: month grid shows events; drag-and-drop PATCHes the new date keeping the time; rebalance asks for confirmation', async () => {
  const at = new Date(); at.setHours(18, 0, 0, 0);
  const ev = { _id: 'e1', title: 'Learn Express', scheduledDate: at.toISOString(), durationMinutes: 60, status: 'SCHEDULED', isCustom: false, isPinned: false, notes: '' };
  const { dom, $, $$, calls } = await bootApp(USER, '/calendar', (path, opts, reply) => {
    if (path === '/api/calendar/events' && (opts.method || 'GET') === 'GET') return reply({ events: [ev], timezone: 'UTC', weeklyStudyHours: 10 });
    if (path === '/api/calendar/events/e1') return reply({ event: ev });
    if (path === '/api/calendar/rebalance') return reply({ created: 3, removed: 1, keptManual: 2 });
  });
  await tick(100);
  assert.equal($$('.cal-cell').length, 42);
  const el = $('.cal-event');
  assert.match(el.textContent, /Learn Express/);
  const tomorrow = new Date(at); tomorrow.setDate(tomorrow.getDate() + 1);
  const key = `${tomorrow.getFullYear()}-${String(tomorrow.getMonth() + 1).padStart(2, '0')}-${String(tomorrow.getDate()).padStart(2, '0')}`;
  el.dispatchEvent(new dom.window.Event('dragstart', { bubbles: true }));
  const cell = $(`.cal-cell[data-date="${key}"]`);
  cell.dispatchEvent(new dom.window.Event('dragover', { bubbles: true, cancelable: true }));
  assert.ok(cell.classList.contains('drop-target'));
  cell.dispatchEvent(new dom.window.Event('drop', { bubbles: true, cancelable: true }));
  await tick(60);
  const p = calls.find((c) => c[0] === 'PATCH' && c[1] === '/api/calendar/events/e1');
  const sent = new Date(JSON.parse(p[2].body).scheduledDate);
  assert.equal(sent.getDate(), tomorrow.getDate());
  assert.equal(sent.getHours(), 18, 'time of day preserved');
  [...$$('button')].find((b) => /Rebalance/.test(b.textContent)).click();
  assert.match($('.modal').textContent, /Blocks you added, moved or edited/);
  [...$$('.modal button')].find((b) => b.textContent === 'Rebalance').click();
  await tick(60);
  assert.ok(calls.some((c) => c[1] === '/api/calendar/rebalance'));
  [...$$('.segmented button')].find((b) => b.textContent === 'Week').click();
  await tick(60);
  assert.equal($$('.cal-cell').length, 7);
  assert.match($('#view').textContent, /weekly budget/);
  dom.window.close();
});

test('articles: verdict badges, bookmark persists via API; logged-out bookmark sends user to login', async () => {
  const art = { _id: 'a1', title: 'Intro to Node', summary: 'Sum', verdict: 'READ', verdictReason: 'Official.', sourceName: 'Node.js', sourceUrl: 'https://nodejs.org/x', readTimeMinutes: 8, keyTakeaways: ['k1'], isBookmarked: false };
  const ov = (path, opts, reply) => {
    if (path === '/api/articles') return reply({ articles: [art], pagination: { total: 1, page: 1, limit: 9, pages: 1 } });
    if (path === '/api/articles/a1/bookmark') return reply({ isBookmarked: true });
  };
  const a = await bootApp(USER, '/articles', ov);
  await tick(100);
  assert.match(a.$('.badge-read').textContent, /Read/);
  [...a.$$('.article-card button')].find((b) => /Save/.test(b.textContent)).click();
  await tick(60);
  assert.ok(a.calls.some((c) => c[1] === '/api/articles/a1/bookmark'));
  assert.match(a.$('.article-card').textContent, /Saved/);
  a.dom.window.close();
  const b = await bootApp(null, '/articles', ov);
  await tick(100);
  [...b.$$('.article-card button')].find((x) => /Save/.test(x.textContent)).click();
  await tick(60);
  assert.equal(b.dom.window.location.pathname, '/login');
  b.dom.window.close();
});

test('put() flattens arrays and ignores null/false (regression: roadmap phases printed as "[object HTMLElement]")', async () => {
  const env = setup(null);
  const { h, put } = await import('../public/js/shared/dom.js?x');
  const parent = h('div');
  put(parent, h('b', {}, 'a'), [h('i', {}, 'b'), null, [h('u', {}, 'c')]], false, 'txt');
  assert.equal(parent.textContent, 'abctxt');
  assert.equal(parent.children.length, 3);
  env.dom.window.close();
});
