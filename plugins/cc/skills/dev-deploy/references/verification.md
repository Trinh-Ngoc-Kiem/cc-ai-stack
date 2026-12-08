# Post-deploy verification

Goal: catch failures right after deploy, in the lightest environment possible, leaving no junk anywhere. Default environments: **dev** (`develop`) and **production** (`main`). A **staging** environment uses the dev level and sits between them. The project profile may say otherwise.

## 1. Core, every environment

- Correct commit deployed; required config variables present (check set/unset only, never print values).
- Health check, container status, logs for the first minutes (look for new errors, not only severe ones).
- Migration version as expected; row counts of main tables not below the pre-deploy baseline.
- Read-only smoke via the real domain, e.g. login page, protected endpoint returns 401, public metadata.
- Public addresses in config (URLs the API returns to clients, OAuth metadata, redirects) match the address in use: a wrong value breaks clients while the system reports healthy.
- The browser may cache the old build: hard reload before concluding the UI did not change.

## 2. Real data shape (read-only)

Regressions often show only with real data the test environment lacks (real storage URL forms, NULLs, legacy rows). Run read-only count queries to confirm the new feature behaves on existing data. Record expected numbers before deploying.

## 3. Fake data then delete

| Environment | How |
|---|---|
| Ephemeral (built for tests) | Freely; destroy the environment to clean |
| dev, staging | Automated e2e specs with fake data, dedicated test accounts, never real people's |
| production | **Mostly read.** Fake writes only with per-time user approval, and only if reads cannot confirm |

"Create then delete" is never fully clean:

- App deletion is often **soft delete**; the row stays.
- **Files in object storage** may survive record deletion.
- ID counters advanced. Background jobs may have processed the fake data (fetching URLs, email, webhooks).
- Test tokens, users or keys stay valid unless revoked.
- A test dying midway leaves data behind.

Therefore:

1. Give all fake data a recognisable **prefix** (e.g. `ZZ-MOCK-<name>-`) and touch only prefixed records.
2. Write a **sweep** step that can run repeatedly (delete by prefix). Run it before and after.
3. Confirm hard deletion of what must go, and state what remains (soft deletes, counters, files).
4. Compare row counts with the baseline and report; pre-existing counts must not change.
5. Production: off-peak, smallest scope, no outward effects (email, webhook, payment). Never read, edit or delete real data.

## 4. Rollback criteria

Set before deploying and write into the plan: which failing smoke or error signal (sustained 5xx, falling row counts, migration drift) triggers rollback. Choose a window (e.g. 15 to 30 minutes) and who watches. On a trigger, tell the user and wait for confirmation unless pre-authorised.

## 5. Cleaning real environments

- Remove temporary files, tokens, keys, test users on the server or database; revoke every test token.
- Confirm no prefixed records or storage files remain.
- Do not leave backups containing real data where they are not needed.

## 6. Record

In the task plan: deployed commit, time, result per environment, row counts before and after, anomalies, leftovers, unchecked parts. Notify stakeholders if the project requires it.

## 7. Automation

- Split e2e specs into **smoke** (read-only, runnable on deployed environments) and **full** (writes). Smoke runs everywhere; full only on ephemeral, dev and staging.
- Smoke must **block every write request** itself (reject anything but GET, HEAD, OPTIONS), including ones the page sends. A CDN may inject its own telemetry requests; block them too and note why.
- The spec safety latch must know the environment: the list of writable environments lives in config and **never includes production**.
- Add smoke to CI after the deploy step so failures surface in dev first.
