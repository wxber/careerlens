# CareerLens

AI-assisted career guidance and learning platform: explore tech roles, get a personalized phased roadmap, find courses, plan study weeks on an editable calendar, and track readiness. Includes an independent administrator portal.

* **Backend:** Node.js, Express, MongoDB (Mongoose), ES modules, REST/JSON
* **Frontend:** plain HTML5, CSS3, vanilla JavaScript modules, native Fetch and HTML5 drag-and-drop, Lucide icons (no framework, no bundler)
* **Two apps, one backend:** `public/index.html` (users) and `public/admin.html` (administrators)

## Quick start

Prerequisites: Node.js 20+ and a running MongoDB (local `mongod` or Atlas).

```bash
npm install
cp .env.example .env        # set MONGODB_URI and a long random JWT_SECRET
npm run seed                # idempotent; safe to run repeatedly
npm start                   # http://localhost:5000   (admin: http://localhost:5000/admin.html)
```

Local MongoDB example: `MONGODB_URI=mongodb://127.0.0.1:27017/careerlens`.
Atlas: use the `mongodb+srv://...` connection string and allow your IP.

### Demo accounts (LOCAL DEVELOPMENT ONLY)

| Role  | Email                 | Password     |
|-------|-----------------------|--------------|
| Admin | admin@careerlens.app  | Admin1234!   |
| User  | demo@careerlens.app   | Demo1234!    |

The demo user is "Amr Mohamed": Backend (Node.js) track, Phase 1 passed, 67% of Phase 2 (4 of 6 tasks), a generated study calendar and two saved articles.
**Change or delete these accounts before any public deployment.** Demo login buttons are disabled automatically when `NODE_ENV=production`; the seed skips the demo user in production unless `SEED_DEMO=true`, and only creates the admin when it does not exist (re-seeding never resets a changed password).

## Environment variables

| Variable | Purpose |
|---|---|
| `NODE_ENV` | `development` / `production` (production enforces a real `JWT_SECRET`, secure cookies, hides stack traces) |
| `PORT`, `MONGODB_URI` | server port, database |
| `JWT_SECRET`, `JWT_EXPIRES_IN` | token signing (default expiry 7d; "remember me" = 30d cookie) |
| `COOKIE_SECURE` | force `Secure` cookies (always on in production) |
| `CLIENT_ORIGIN` | the public origin of the site (CORS + CSRF origin check) |
| `TRUST_PROXY` | `1` when behind a reverse proxy/load balancer |
| `DEMO_LOGIN_ENABLED` | show demo login buttons (ignored in production) |
| `UDEMY_CLIENT_ID`, `UDEMY_CLIENT_SECRET` | Udemy Affiliate API (needs Udemy approval) |
| `COURSERA_API_KEY` | reserved; currently unused (see "Course synchronization") |
| `AI_PROVIDER` (`anthropic`/`openai`), `AI_API_KEY`, `AI_MODEL` | optional AI study suggestions |
| `SEED_DEMO` | set `true` to create demo accounts in production (not recommended) |

## Architecture

```
server/   config/ middleware/ models/ routes/ controllers/ services/ utils/ seedData/ seed.js
public/   index.html admin.html css/ js/shared js/user js/admin
tests/    unit + stubbed UI tests, and integration/E2E tests that use a real MongoDB
```

* `services/roadmapGenerator.js` - personalization, progress, quiz grading, readiness gates (all server-side).
* `services/calendarScheduler.js` - timezone-aware planner: weekly budget, study days, 2-hour blocks, never touches pinned/custom/completed blocks.
* `services/courseSync/` - cache, adapters, sync manager, `fallbackCatalog.json`.
* `services/recommendations.js` - deterministic rules engine + optional AI provider; always labelled and never states salaries or market statistics.
* Frontend: `shared/` (api, dom helpers, modal, toast, validators), `user/` (state, router, components, views), `admin/` (app shell, kit, 7 modules).

### Documented decisions
* **Salaries are empty on purpose.** No sourced figures were available, so the UI shows "Not yet sourced" until an administrator enters numbers with sources. `regionalDemand` is an editorial relative index and is disclosed as such (`dataDisclosure`).
* **No website scraping.** Udemy and Coursera restrict scraping, so only API access is used (see below). `cheerio` was removed.
* The landing-page card is labelled **"Preview"** (it is real role data, not AI-generated).
* Study blocks are planned at 18:00 in the **browser timezone captured at signup/onboarding**.
* CSRF: SameSite=Lax cookie + required `X-Requested-With: CareerLens` header + Origin check on every state-changing `/api` request.
* Readiness gates are re-verified on the server; quiz answers never leave the server.
* Gate status is re-evaluated when a user changes progress or verifies a phase, not live when an admin edits content.

## API (JSON; all responses `{ success, message, data }` or `{ success:false, message, errors }`)

Auth: `POST /api/auth/register | login | logout | demo`, `GET /api/auth/me`, `GET /api/auth/config`
Roles: `GET /api/roles`, `/api/roles/:slug`, `/:slug/analytics?region=`, `/:slug/preview`; `GET /api/skills`
Roadmap (auth): `POST /api/roadmap/generate`, `GET /api/roadmap`, `PATCH /api/roadmap/items/:id/toggle`, `POST /api/roadmap/items/:id/quiz`, `POST /api/roadmap/phases/:id/verify`
Courses: `GET /api/courses` (`q, platform, difficulty, free, skill, recommended, page, limit`), `GET /api/courses/:id`, `POST /api/courses/sync` (admin only)
Calendar (auth, owner-scoped): `GET/POST /api/calendar/events`, `PATCH/DELETE /api/calendar/events/:id`, `POST /api/calendar/rebalance`
Articles: `GET /api/articles` (`verdict, bookmarked, page`), `GET /api/articles/:id`, `POST /api/articles/:id/bookmark` (auth)
Admin (ADMIN only): `GET /api/admin/dashboard`; CRUD for `roles`, `skills`, `courses` (+ `POST courses/sync`), `articles`; roadmap builder (`GET roadmaps/:roleId`, `POST roadmaps/phases`, `PATCH roadmaps/phases/:id`, `POST roadmaps/phases/:id/reorder`, `POST/PATCH/DELETE roadmaps/items`); `GET/PATCH/DELETE users`; `GET sync-history`.

## Course synchronization

* `npm run seed` loads a **cached fallback catalog** of 64 curated entries (Udemy, Coursera, official docs, practice sites). They are marked `dataSource: FALLBACK` and shown as "Cached listing". They carry **no ratings, prices or durations** because those cannot be verified offline.
* **Admin -> Courses & Scrapers** runs a sync per skill or for all active skills, for Udemy, Coursera or both.
  * **Udemy:** Affiliate API (needs approved `UDEMY_CLIENT_ID/SECRET`). Without credentials the run is recorded as `FALLBACK`.
  * **Coursera:** public catalog endpoint `api.coursera.org/api/courses.v1` (legacy; may change). Any rejection is recorded as `FALLBACK`.
  * Throttling, retries with back-off, 1-hour cache, upsert by `courseUrl`, one platform failing never blocks the other, history with error details. Manual edits are never overwritten.
* Fallback URLs were curated by hand and could not be checked live from the build environment - review them before a public launch.

## Security

bcrypt (cost 12) password hashes; HTTP-only signed JWT cookie (`Secure` in production, SameSite=Lax); role always read from the database; helmet + CSP; CORS restricted to `CLIENT_ORIGIN`; per-IP auth rate limiting; NoSQL operator stripping + validation on all input; regex-escaped searches; XSS-safe DOM building (text nodes only); ownership checks return 404 for foreign resources; self-lockout and last-admin protection; no stack traces in production; passwords are never returned.

## Production deployment

1. `NODE_ENV=production`, a long random `JWT_SECRET`, `CLIENT_ORIGIN=https://your.domain`, `TRUST_PROXY=1` behind a proxy, HTTPS everywhere.
2. Managed MongoDB (Atlas) with a restricted user and IP allow-list; run `npm run seed` once (creates the admin only), then **change the admin password** (currently via the database; there is no password-change UI).
3. `npm start` under a process manager (pm2/systemd/Docker). Serve behind nginx or the platform router.
4. The Lucide script is loaded from unpkg (pinned version); self-host it if you must avoid third-party scripts and tighten the CSP.

## Tests

```bash
npm test
```
* Unit and stubbed-UI tests run anywhere (44 tests, no database needed); the other 45 need MongoDB.
* Integration and E2E tests (`auth`, `roadmap`, `calendar`, `content`, `admin.integration`, `e2e`) use a **throw-away database per file** (`careerlens_<name>_test`, dropped on start). They default to `mongodb://127.0.0.1:27017`; override with `TEST_MONGODB_HOST`. If MongoDB is unreachable they are **skipped**, not failed.
* `e2e.test.js` runs the real browser modules (jsdom) against the real server and database: signup/login, roadmap toggling, quiz, gate, calendar drag-and-drop, learning, articles, admin.

## Known limitations

* Not exercised in a real browser (layout, responsive breakpoints, native drag events, Lucide icons from CDN).
* Live Udemy/Coursera integrations are unverified (no credentials/network in the build environment); Udemy field names follow its public docs.
* GitHub repository verification needs outbound internet and is subject to GitHub's unauthenticated rate limit.
* AI suggestions need a provider key; without one the rules engine is used. Provider calls are unverified.
* No email verification, password reset or password-change UI; auth rate limiting and the course cache are in-memory (single instance).
* Salary figures and some market data are intentionally empty until sourced.
