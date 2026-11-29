# CareerLens — Build Checklist

## Stage 1 — Foundation + Auth (this delivery)
- [x] package.json, .env.example, .gitignore
- [x] Express app (helmet CSP, CORS, cookie-parser, NoSQL sanitizer, CSRF header guard, rate limiting on auth)
- [x] MongoDB connection + graceful startup failure
- [x] Centralized error handler + { success, message, data/errors } response format
- [x] All 10 Mongoose models with indexes (+ `isPinned` on CalendarEvent, `dataSource` on Course, `timezone` on User)
- [x] JWT httpOnly cookie utils, bcrypt hashing, validators, pagination helper
- [x] Auth endpoints: register, login (remember me), logout, me, demo login (dev only)
- [x] Middleware: requireAuth (role read from DB), adminOnly, validate

## Stage 2 — Backend core (delivered)
- [x] seed.js (idempotent upserts): admin, demo user (Backend/Node.js, 67% in Phase 2, calendar, 2 saved articles), 19 skills, 4 roles x 4 phases (59 tasks, quizzes, BUILD briefs, sources), 10 articles
- [x] Roles API + analytics (GET /api/roles, /:slug, /:slug/analytics) - salary is `null` unless a sourced figure exists
- [x] roadmapGenerator + Roadmap API: generate, get, toggle, quiz (server-graded, answers never sent to client), phase verify (threshold + checks + public-GitHub check via GitHub REST API)
- [x] calendarScheduler (timezone-aware, weekly budget, pinned events protected) + Calendar API: list/create/update/delete/rebalance; ownership enforced (404 for others' events)
- [x] Articles API + bookmarks, Courses read API (filters, recommended-by-gap)
- [x] AI provider abstraction (anthropic/openai documented endpoints) with deterministic rules fallback
- [x] Initial calendar generated on roadmap generation (register creates the account; onboarding calls /roadmap/generate)

## Content decisions to review
- Role `salaryRanges` are intentionally EMPTY (no invented statistics). `regionalDemand` is an editorial relative index and is labelled as such in `dataDisclosure`. Add sourced figures from the admin panel.

## Stage 3 — Course aggregation (delivered)
- [x] fallbackCatalog.json: 64 entries (23 Udemy, 18 Coursera, 17 official docs, 6 practice sites), unique URLs, skill-tagged. Marked as cached/FALLBACK; ratings, review counts, durations and prices are deliberately omitted (unverifiable offline)
- [x] cache.js (TTL), errors.js, syncManager.js: skill / full / platform sync, retries with backoff, throttling, upsert by courseUrl, never overwrites MANUAL records, per-platform error isolation, concurrency lock, SyncHistory per platform
- [x] udemyScraper.js: Udemy Affiliate API only (requires approved credentials). No HTML scraping (Udemy terms)
- [x] courseraScraper.js: public catalog endpoint only. No HTML scraping (Coursera terms). COURSERA_API_KEY is reserved/unused
- [x] POST /api/courses/sync (ADMIN only); seed imports the fallback catalog
- [ ] Decision: `cheerio` removed - no site is scraped. robots.txt checks therefore not needed (revisit if a permitted HTML source is added)

## Stage 4 — User frontend
### Part A (delivered)
- [x] index.html (module entry, Lucide pinned to 0.469.0), css: variables (exact spec values), base, components, views
- [x] shared: api.js (CSRF header, cookies, error mapping, auth:expired), dom.js (XSS-safe builder, skeleton/empty/error states), toast.js, modal.js (focus trap, Esc, confirm dialog), validators.js
- [x] user app: state.js, router.js (History API, auth guards, ?next=, hash scroll), navbar.js (logged-out / logged-in, profile dropdown, Admin link for admins only, mobile menu)
- [x] Views: home (hero, live preview from DB, feature filter, steps, sources from DB, CTA, footer), login/signup (inline errors, remember me, demo buttons only when server enables), onboarding (role, region, hours, skills + proficiency -> /api/roadmap/generate -> gaps, labelled recommendations), roles (KPIs, regional bars, sources modal, CTA)
- [x] Server additions: GET /api/skills, GET /api/auth/config, GET /api/roles/:slug/preview; /me now returns populated skills
### Part B (delivered)
- [x] roadmapView: phases from DB, checklist with server-side toggle, locked phases disabled, CHECK quiz modal (graded on server), BUILD brief modal, course drawer, add-to-calendar, readiness gate with GitHub repo input, per-phase sources
- [x] learningView: search, skill/platform/level/free filters, "recommended for me" (skill gaps), details modal, pagination, "cached listing" labels, add-to-calendar
- [x] calendarView: month/week, prev/next/today, HTML5 drag-and-drop rescheduling (keeps time of day, protects the block), add/edit/complete/skip/delete (custom only), rebalance with confirmation, weekly-hours summary
- [x] articlesView: Read/Skim/Skip/Bookmarked filters, details modal, bookmarks persisted (logged-out users are sent to login), load more
- [x] Browser timezone is now sent at signup/onboarding so scheduled slots (18:00 local) match what the user sees
- [x] Bug found by tests and fixed: native append() printed "[object HTMLElement]"/"null" -> safe put() helper
- [x] Router "pending" placeholders removed - all user routes are real screens

## Stage 5 — Admin portal (delivered)
- [x] /api/admin/* (all routes in the spec + `POST /roadmaps/phases/:id/reorder`): every route requires login AND role ADMIN (role read from DB); server-side validation (adminValidators.js); consistent responses
- [x] Safeguards: no self-demotion/suspension/deletion, last active admin protected, roles chosen by users cannot be deleted (unpublish instead), in-use skills need explicit `?force=true` (detaches from tasks/profiles, renames update course tags), task deletion removes it from users' progress and calendar, admin-edited courses become MANUAL (protected from sync overwrite), roleId of a task always derived from its phase
- [x] admin.html (separate entry, own sign-in, access-denied screen for regular users - their session is not destroyed), dark-emerald 240px sidebar, topbar with admin name, Open User App, logout; responsive
- [x] Modules: Overview (DB counts, recent registrations/syncs, platform counts, quick actions), Roles (CRUD, search, publish/unpublish, salary/regional demand/sources editor), Roadmap Builder (phases, tasks, reorder, quiz and project editors), Skills, Courses & Scrapers (sync controls, progress, results, catalog CRUD, featured, history + error details), Articles (CRUD, publish), Users (search/filters, promote/demote, suspend/reactivate, reset progress, delete; all confirmed)
- [x] Bug found by tests and fixed: the more specific "skill not in taxonomy" message was overwritten by a generic one

## Stage 6/7 — Integration & QA (delivered)
- [x] Real MongoDB (8.3.7) was available in the build sandbox, so integration tests were actually executed
- [x] tests/auth, roadmap, calendar, content, admin.integration (each in its own throw-away *_test database) and tests/e2e (real UI modules + real server + real DB)
- [x] `npm run seed` verified twice (idempotent); real server smoke-tested with curl (CSRF header, foreign Origin, cookie, admin gating, CSP, SPA fallback)
- [x] Bugs found and fixed by these runs: verify-phase response lacked totalProgress (roadmap list vanished after "Verify and pass"), append() printing "[object HTMLElement]", skill-keyword error overwritten
- [x] Result: 89 tests, 89 pass (44 need no DB, 45 need MongoDB and are skipped when it is unreachable)

## Stage 8 — Final delivery (delivered)
- [x] README.md (install, env, seed, demo credentials + warning, API, sync, security, deployment, tests, known limitations)
- [x] TRUST_PROXY support, .env.example updated

## Verification status (final)
- VERIFIED against real MongoDB: seed idempotency, auth/cookies/CSRF, authorization, roadmap generation/toggle/quiz/gates, calendar CRUD + rebalance + ownership, admin CRUD + cascades + safeguards, course sync fallback, full UI->API->DB journeys (jsdom).
- NOT VERIFIED: real browser rendering/layout/responsive/native drag events/Lucide CDN; live Udemy/Coursera/GitHub/AI calls; catalog URLs still being live; production deployment.
- Content correction: the seed creates 56 roadmap tasks (not 59 as stated earlier).
