# Testing Rationale

`src/app/api/users/route.test.ts` — `rejects a viewer session with 403`
- This matters because admin endpoints are the highest-risk RBAC boundary in the app.
- It guards against the production bug where UI navigation hides `/api/users` but the route still answers to low-privilege roles.
- A fuller suite would also cover unauthenticated requests, admin success, and role-update side effects in `src/services/user-service.ts`.

`src/lib/validation/event-schemas.test.ts` — `rejects a negative revenue payload`
- This matters because malformed analytics data rarely fails immediately; it usually breaks later inside rollups or reporting.
- It guards against bad payloads slipping through `eventIngestionSchema` and poisoning downstream jobs.
- A fuller suite would add boundary cases for overlong event names, malformed countries, and metadata value types.

`src/services/aggregation-job-state.test.ts` — `rejects moving a succeeded job back to running`
- This matters because async workflows become unreliable when terminal states can be re-entered casually.
- It guards against accidental reprocessing or status corruption in `processNextQueuedAggregationJob()`.
- **Correction:** it tests the pure function only. The service calls the guard with literal states (`src/services/aggregation-job-service.ts:146`, `:177`) or with a row it just selected as `QUEUED` (`:81`), so none of those calls can throw. What actually stops reprocessing in the service is the `status: "QUEUED"` condition in the claim (`:84-87`), and no test covers that.
- A fuller suite would assert every allowed transition and verify the service uses the transition guard on both success and failure paths.

`src/repositories/metric-view-repository.test.ts` — `scopes non-admin queries to the owner or shared views`
- This matters because private saved views are still sensitive data even in a single-tenant product.
- It guards against the subtle leak where an analyst query omits `ownerUserId` and returns another user's private preset.
- A fuller suite would run against a real test database, cover admin behavior, and verify `createSavedMetricView()` always derives ownership from the session.

## Does `npm test` run these tests?

Yes, with conditions.

- `npm test` is `vitest` (`package.json:10`). `vitest.config.ts:4-16` sets `environment: "node"`, `globals: true`, coverage reporters, and the `@` alias. It does not set `include`, so Vitest's default pattern collects the four `src/**/*.test.ts` files.
- This checkout also has a fifth test file outside `src/`: `tests/runtime-aggregation-state-lab.test.mjs`, with a loader in `tests/helpers/load-typescript.mjs`. It is written for Node's built-in runner (`import test from 'node:test'`, line 1), and the loader's header says to run it with `node --experimental-vm-modules --test <file>` (`tests/helpers/load-typescript.mjs:2`). No `package.json` script runs it. Vitest's default include pattern also matches `*.test.mjs`, so `npm test` will try to collect it too; because it registers its cases with `node:test` rather than Vitest, expect Vitest to report that file as having no test suite. If that happens, either add `exclude: ["tests/**"]` to `vitest.config.ts` or give the Node runner its own script.
- In an interactive terminal, `vitest` starts in watch mode. In CI (non-TTY) it runs once. `npm run test:run` always runs once and adds V8 coverage (`package.json:11`).
- All four need `node_modules`. `route.test.ts` also needs the generated Prisma client, because importing the route imports `user-service`, which imports `@/lib/prisma/client` and constructs a `PrismaClient` (`src/lib/prisma/client.ts:17-21`). `postinstall` runs `prisma generate` (`package.json:16`), so a normal `npm install` covers it. No test needs a running database.
- These tests were not run during the docs review; `node_modules` is not installed in this checkout. Everything below is reasoned from the test files and the code they import.

## What each test proves, and what it does not

| Test | Proves | Does not prove |
| --- | --- | --- |
| `GET /api/users` rejects `VIEWER` (`src/app/api/users/route.test.ts:19-28`) | The real `withRouteGuard` plus the real permission map return `403 FORBIDDEN` for `VIEWER` on this route. Only `getRequestSession` is mocked (`:10-12`). | `401` with no session; `ANALYST` and `INGESTOR` also get `403`; `ADMIN` gets `200`; anything about `PATCH`; last-admin protection. |
| Non-admin view scoping (`src/repositories/metric-view-repository.test.ts:24-43`) | For `ANALYST`, `findMany` receives exactly `{ OR: [{ ownerUserId }, { visibility: "SHARED" }] }`. | The `ADMIN` branch (`where: undefined`); that PostgreSQL returns the right rows; that create ignores a client-sent owner. It also fails if someone merely reorders the two `OR` entries, because `where` is compared by deep equality. |
| `SUCCEEDED -> RUNNING` throws (`src/services/aggregation-job-state.test.ts:9-14`) | One of the twelve illegal transitions throws `AppError`. | The other eleven illegal pairs; that the four legal pairs pass; anything about the service (see the correction above). |
| Node-runner transition lab (`tests/runtime-aggregation-state-lab.test.mjs:9-31`) | The four legal transitions do not throw (`:11-12`, `:16-17`); all eight moves out of `SUCCEEDED` or `FAILED` throw with `code: "INVALID_JOB_TRANSITION"` and `status: 409` (`:18-22`); `QUEUED -> SUCCEEDED` throws (`:26`); the message names both states (`:30`). That is 13 of the 16 pairs. | `QUEUED -> QUEUED`, `RUNNING -> QUEUED` and `RUNNING -> RUNNING`; anything about the service's conditional claim. |
| Negative revenue rejected (`src/lib/validation/event-schemas.test.ts:8-22`) | `revenueAmount: -10` fails `safeParse`. | The upper bound (`100_000`), country length, `eventName` length, metadata value types, the `toUpperCase` transform, or that the route maps the failure to `400`. |

## Would the test catch the bug it names?

Thought experiments, each checked by reading the code path the test exercises.

| Change someone might make | Does a current test fail? | Why |
| --- | --- | --- |
| Remove `{ permission: "manage_users" }` from `GET /api/users` | Yes | The handler then calls `listUsers()`. With no database the Prisma call throws, the guard returns `500`, and the test expects `403`. It fails, but for an indirect reason. |
| Give `VIEWER` the `manage_users` permission | Yes | Same path as above. |
| Give `ANALYST` the `manage_users` permission | **No** | Only `VIEWER` is tested. |
| Drop the `ownerUserId` branch from the non-admin filter | Yes | The expected `where` no longer matches. |
| Make `ADMIN` scoped like everyone else | **No** | The admin branch is not tested. |
| Allow `FAILED -> QUEUED` in the transition table | **No** | Only `SUCCEEDED -> RUNNING` is tested. |
| Remove `status: "QUEUED"` from the claim `where` | **No** | No test touches the service. |
| Remove `.min(0)` from `revenueAmount` | Yes | That is exactly the tested case. |
| Map `SyntaxError` to `400` in the guard | No test exists either way | Malformed JSON currently returns `500` (see below). |

## What reading the code predicts, and no test checks

These are predictions from the code, not results. Each one is a candidate test.

- Exactly four job transitions are legal: `QUEUED->RUNNING`, `QUEUED->FAILED`, `RUNNING->SUCCEEDED`, `RUNNING->FAILED` (`src/services/aggregation-job-state.ts:13-18`). The other twelve should throw `AppError` with status 409. The Vitest file tests one of the twelve; the Node-runner lab in `tests/` covers nine, leaving `QUEUED -> QUEUED`, `RUNNING -> QUEUED` and `RUNNING -> RUNNING` untested.
- `ANALYST` and `INGESTOR` on `GET /api/users` should get `403` through the same path the `VIEWER` test exercises; only `VIEWER` is tested.
- Two processors on one queued job should produce one claim, because of the conditional `updateMany` (`src/services/aggregation-job-service.ts:83-97`). No test touches the service.
- Two concurrent enqueues for one date can both succeed (lifecycle finding J3). No test would notice.
- A deactivated user's session still resolves (A2). No test would notice.
- Malformed JSON on a guarded `POST` returns `500` (A3). No test would notice.
- `PATCH /api/users` returns `passwordHash` (A9). No test would notice.

## Tests worth adding, tied to findings

Ordered by value. Finding IDs refer to [the findings index](../architecture/README.md#findings-index).

1. **Claim race (job service).** Mock `@/lib/prisma/client` so `updateMany` returns `{ count: 0 }` and assert `processNextQueuedAggregationJob()` returns `null` and writes no `JOB_STARTED` audit row. This pins the one line that prevents double-processing (`src/services/aggregation-job-service.ts:95-97`).
2. **Failure path (job service).** Make `$queryRaw` reject. Assert the job is updated to `FAILED` with the error message and the error is rethrown (`:175-205`).
3. **A2, inactive user.** `getSessionFromToken()` with `user.isActive = false` should return `null`. This test fails today and documents the fix.
4. **A1, INGESTOR landing page.** Mock `next/navigation` and assert `requirePageSession("view_metrics")` does not redirect an `INGESTOR` to `/dashboard`. Fails today.
5. **A3, bad JSON.** Call `POST /api/jobs/aggregation` with body `"{bad"` and an admin session; expect `400`. Fails today.
6. **J3, duplicate enqueue.** Needs a real database to be meaningful (two parallel requests). Assert at most one open job per date. Fails today.
7. **Guard matrix.** One parameterized test over every guarded route and every role, generated from `rolePermissions` (`src/lib/auth/permissions.ts:13-25`), asserting `403` exactly where the map says no.
8. **Full transition table.** Extend `tests/runtime-aggregation-state-lab.test.mjs` with the three missing pairs so all 16 are pinned, and decide whether `npm test` or a separate script owns that file.
9. **A9, no hash in responses.** Call `PATCH /api/users` with an admin session and `user-service` mocked to return a row that includes `passwordHash`; assert the response `data` has no such key. Fails today, which is the point: it forces the `select` fix into the repository.

## Exercises

1. Without running anything, predict what `GET /api/users` returns in `route.test.ts` if you mock `getRequestSession` to resolve `null`. Answer: `401 UNAUTHENTICATED` (`src/lib/http/route-guards.ts:35-37`).
2. Why does `metric-view-repository.test.ts` use `await import("./metric-view-repository")` inside the test instead of a top-level import? Answer: so `vi.mock` of the Prisma client (hoisted to the top of the file, `:10-16`) is in place before the repository module loads. With Vitest's hoisting a static import would also work; the dynamic import makes the order explicit.
3. Which existing test would you extend to cover `ANALYST` on `/api/users`, and what is the smallest change? Answer: `route.test.ts`; add a second `it` with `buildSession("ANALYST")` (`src/test-utils/session-fixtures.ts:3-13`).
