# Incident record: razorpay:refund route moved from retired connectors to parmana-executor (2026-12-29)

- **Date:** 2026-12-29 (times UTC unless marked)
- **Owner:** Pavan Charak (`pavancharak`, proposer). Approver: Mamta (`mamta-checker`).
- **Status:** Route cut over. Two open items (refund exposure check and a test refund) are listed below.

## Why this record exists

The production route for `razorpay:refund` in parmana-core pointed at `https://parmana-connectors.vercel.app/api/execute`. The `parmana-connectors` repository had been archived and its Vercel project removed, so the owner had no service at that address. Refund requests could therefore reach an unknown or retired endpoint that might still hold Razorpay credentials. This record covers the fix.

## Timeline

| Time (UTC)     | Event                                                                                                                                                                                                                                                                                                                                     |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Before session | Active registration `5d397f58-2e8a-4a10-9f61-75af40c3fad1` for `razorpay:refund` pointed at the retired connectors URL.                                                                                                                                                                                                                   |
| Session        | Direct SQL revoke was refused by constraint `external_connectors_check` (error 23514). It was not bypassed.                                                                                                                                                                                                                               |
| Session        | Core's revoke proposal `POST /external-connectors/changes` returned HTTP 500. Vercel runtime logs showed `column "parameter_schema" of relation "external_connector_changes" does not exist`.                                                                                                                                             |
| Session        | Production migration status: 79 applied, 1 pending (`20261222120000_add_parameter_schema_to_external_connectors.sql`). The file adds two nullable JSONB columns with `IF NOT EXISTS`. It was applied. Status now reads 80 applied, 0 pending.                                                                                             |
| 14:02:32       | Revoke proposed: change `38564147-9832-4add-839a-9b2ebb02324c`, `PENDING_APPROVAL`.                                                                                                                                                                                                                                                       |
| 14:06:20       | Revoke approved by `mamta-checker`, `APPROVED`. The first approve attempt had closed without a response. The second, with a fresh step-up envelope, succeeded.                                                                                                                                                                            |
| 14:15:18       | Register proposed: change `d3db3f45-29b8-4095-9fb3-0132ca790fa1` with endpoint `https://parmana-executor.vercel.app/execute`, policy `razorpay-refund`, `allowedParameters` `["amount"]`, `timeoutMs` 10000. The first proposal attempt had closed without a response. The database showed no row, so the resend created the only change. |
| 14:27:24       | Register approved by `mamta-checker`, `APPROVED`. The first approve attempt had closed; the database showed the change still pending, so the second attempt, with a fresh envelope, was the one that applied.                                                                                                                             |
| After 14:27    | Database check: `external_connectors` has one active `razorpay:refund` row, `d3db3f45…`, with endpoint `https://parmana-executor.vercel.app/execute`. Row `5d397f58…` is `revoked` with `revoked_by_change_id = 38564147…`.                                                                                                               |

The executor's `PARMANA_RELEASE_AUDIENCE` was set to `https://parmana-executor.vercel.app/execute` and redeployed earlier in the session. Core's release audience is the registered endpoint URL, so the two match.

## Checks run

- `GET https://parmana-executor.vercel.app/health` returned `{"status":"UP"}`.
- Unsigned `POST /execute` returned `403` (release-only mode refuses unsigned calls).
- Old Pavan and Mamta API keys returned `401` on `GET /policies/pending-changes` after rotation. The new Pavan key was accepted.
- Database reads of `external_connector_changes` and `external_connectors` matched the states above.

## Checks not run

- **Test refund through the executor:** not run. It needs Razorpay test-mode credentials in the executor and a signed release from core. Live mode stays refused.
- **Whether any refund was sent to `parmana-connectors.vercel.app` before the revoke:** not checked. The planned check is the execution records for `razorpay:refund` in the production database, with their timestamps and outcomes. Nothing in this record says whether any refund went out.
- **Live executor vendor tests for Slack and GitHub:** not run (no credentials in this session).

## Credentials handled in this session

- API keys for the Pavan and Mamta callers were pasted into the chat during the work. Both were rotated, and the old keys were refused by production.
- The step-up envelopes used for approval are single-use and expire in 120 seconds. None is recorded here.
- No key, envelope or connection string appears in this record or in the repository.

## Decisions

- The revoke and the register each went through core's maker-checker flow, with a different approver from the proposer. No governance record was written by hand.
- The retired connectors route fails closed until the executor registration was approved. Refunds were unavailable for the window between the revoke and the register approval.

## Open items

1. Check whether any refund reached `parmana-connectors.vercel.app` before 14:02 UTC on 2026-12-29, and what became of any such refund.
2. Run one Razorpay test-mode refund through the executor and record the result here.
3. Core's policy-integrity checks fail on every version with `Alias arn:aws:kms:ap-south-1:013659367671:alias/default is not found`. See core `docs/assurance/OPEN_ITEMS.md`, OPS-1.
4. Some docs still name `parmana-connectors` and `parmana-connect` as current (for example `DECISION-VENDOR-MODULES.md`, `FULL-PROCESS-GUIDE.md`, `END-TO-END.md`). They need a dated update or an owner decision on renaming.

## Updates, 30 December 2026

Added 30 December 2026. The original text above is unchanged.

- **Policy-integrity failures in the core API (OPS-1 in core's `docs/assurance/OPEN_ITEMS.md`) are resolved.** The integrity check failed on every policy version because it looked up `alias/default`, which no longer exists in KMS. Verification now uses the reviewed registry (core #1124), and startup refuses unverifiable versions (core #1125). After the #1125 deploy, production logs show `policy_governance_integrity_check_passed` with `checked: 48`. Neither change touches the executor.
- **Open items 1 to 4 above are unchanged.** Refund exposure (open item 1), the closed connections (open item 2), the test-mode refund (open item 3) and the stale docs (open item 4) were not worked on in this update.

- **Production outage of the executor, 30 December 2026.** After the shared key-ID change (executor #7) was deployed, every production route returned 500 for about two hours. Runtime logs showed `Cannot find module '/var/task/dist/serverless.js'` and `could not connect to $PORT=80`.
  - **Confirmed cause: the Vercel framework preset.** The project's preset was Container, so Vercel also treated the root `Dockerfile` as a container service. Its deploys then failed with `Container service must specify an entrypoint`, and the earlier container build listened on 8080 instead of `$PORT`.
  - **Contributing cause: the production build.** Vercel installs production dependencies only, so `@types/node`, `@types/pg` and `typescript` were missing during the build. The build failed with TS2688, TS7016 and `tsc: not found`, but Vercel still deployed. Fixed in executor #8 (types and compiler moved to runtime dependencies, production build added to CI).
  - **Not confirmed: whether the failed build is what left `dist/serverless.js` out of the function.** The missing file and the failed build happened together, and the fix that restored production was the preset change. Do not treat this as proven until a deploy from `main` is checked with the runtime logs.
  - **Dockerfile moved** from the root to `ci/container/` (executor #10). CI still builds the image and keeps `container-build` as a required check.
  - **Recovery:** production was restored by redeploying an earlier production deployment. Rolling back past the previous production deployment needs a Vercel Pro plan.
  - **Current state:** `/health` returns 200, unsigned `POST /execute` returns 403, `GET /signal` returns 405, and unsigned `POST /signal` returns 403.
  - **Open:** Git is now connected, so every merge to `main` deploys to production (see core's `docs/assurance/OPEN_ITEMS.md`, REL-6).

- **Follow-up, 31 December 2026: a gate and a check now protect production.** The post-deploy check (executor #12) reports a bad production deploy as soon as Vercel marks it ready. The gated deploy workflow (executor #13) deploys `main` only after approval in the `production` environment, then runs the same four checks. Its first run completed successfully. Git auto-deploy was turned off the same day, so a merge no longer deploys without approval. The gated workflow (executor #13) is the only path to production.

## Related

- [DECISION-POLICY-GOVERNANCE.md](DECISION-POLICY-GOVERNANCE.md), outcome record for `razorpay-refund` 1.0.0.
- [DECISION-SINGLE-EXECUTOR.md](DECISION-SINGLE-EXECUTOR.md), the decision to retire `parmana-connectors`.

## Refund exposure check, 31 December 2026

Added 31 December 2026. Source: read-only queries of core's production database (Supabase, `parmana-production-db`, main) and the Neon executor project. Nothing was written to either database.

**Question.** Did any `razorpay:refund` call reach the retired `parmana-connectors` endpoint before the revoke at 14:02 UTC on 29 December 2026?

**Answer.** No. Three refund executions were recorded before the cutover. All three went to the demo endpoint, not to `parmana-connectors`. No refund execution was recorded between 23 October 2026 and the cutover.

**Registrations for `razorpay:refund` in core's `external_connectors`:**

| Registration                           | Endpoint                                              | Status  | Registered (UTC) | Revoked by                                 |
| -------------------------------------- | ----------------------------------------------------- | ------- | ---------------- | ------------------------------------------ |
| `2f315098-daaf-46bd-875f-2acaac8d2888` | `https://parmana-razorpay-demo.vercel.app/api/refund` | revoked | 2026-10-14 07:51 | `b9262dbb-…` (date not checked)            |
| `5d397f58-2e8a-4a10-9f61-75af40c3fad1` | `https://parmana-connectors.vercel.app/api/execute`   | revoked | 2026-11-08 14:13 | `38564147-9832-4add-839a…` (29 Dec revoke) |
| `d3db3f45-29b8-4095-9fb3-0132ca790fa1` | `https://parmana-executor.vercel.app/execute`         | active  | 2026-12-29 14:27 | —                                          |

**The three refund executions** (`executions` in core, filtered on `razorpay:refund`):

| Executed (UTC)      | Connector ID          | Amount         | Endpoint           | Refund ID             | Outcome                                                  |
| ------------------- | --------------------- | -------------- | ------------------ | --------------------- | -------------------------------------------------------- |
| 2026-10-14 08:01:28 | `ext-razorpay:refund` | 100 paise (₹1) | demo `/api/refund` | `rfnd_TniO9m1mkdi5ka` | success                                                  |
| 2026-10-14 09:40:00 | `ext-razorpay:refund` | 100 paise (₹1) | demo `/api/refund` | none                  | failed (`success: false`, placeholder target `pay_XXXX`) |
| 2026-10-23 16:36:30 | `ext-razorpay:refund` | 100 paise (₹1) | demo `/api/refund` | `rfnd_TrPyItqZ6h7Dgo` | success                                                  |

Each execution has a `session.created` and an `execution.completed` event in `execution_audit_events`. The policy on all three is `razorpay-refund` 1.0.0.

**Totals.** Two refunds succeeded, ₹2 in total. One call failed.

**How the endpoint was determined.** The `executions` table does not store the endpoint. The endpoint comes from the `evidence` field (`endpointUrl`) on each row, which names the demo endpoint. The timing agrees with the registration table.

**Not verified.**

- The Razorpay dashboard has not been checked. Confirm that `rfnd_TniO9m1mkdi5ka` and `rfnd_TrPyItqZ6h7Dgo` exist, are for ₹1 each, and whether they were made with the live or the test key.
- The ownership and current state of `parmana-razorpay-demo.vercel.app` are unknown. If it still runs with Razorpay credentials, turn it off or rotate its keys.
- The `b9262dbb-…` revoke date was not checked.
- The Dec 29 query covered `created_at` before 14:02 UTC. It did not check executions after the cutover, because the old registration was already revoked by then.

**Action items.**

1. Confirm both refund IDs on the Razorpay dashboard, with the key mode.
2. Identify the owner of the demo app and remove its Razorpay credentials, or shut it down.
3. Record the dashboard result under this section as a dated update.

This closes open item 1 from the incident record, subject to item 1 above.

### Razorpay dashboard result, 31 December 2026

Checked on the Razorpay dashboard.

- `rfnd_TniO9m1mkdi5ka`: found in **Test** mode. ₹1.00, Refund Processed, payment `pay_TnhYVh03rYDP2W`, created 14 Oct 2026 13:31 IST (08:01 UTC). Not found in Live mode for 2 Oct to 31 Dec 2026. This refund was made with the test key. No real money moved.
- `rfnd_TrPyItqZ6h7Dgo`: found in **Test** mode. ₹1.00, Refund Processed, payment `pay_TrPtgJ3RVnzzFi`, created 23 Oct 2026 22:06 IST (16:36 UTC). **Live mode check not yet done.**

Both dashboard timestamps match the execution times recorded in core. Open: check `rfnd_TrPyItqZ6h7Dgo` in Live mode, and identify the owner of the demo app.

### Live-mode check, 31 December 2026

- `rfnd_TrPyItqZ6h7Dgo`: **not found in Live mode** (2 Oct to 31 Dec 2026). Test mode only, like the first refund.

Result: both refunds were made with the test key. No real money moved. Still open: identify the owner of `parmana-razorpay-demo.vercel.app`, and shut it down or rotate its Razorpay keys.

### Demo endpoint closed, 31 December 2026

- The owner deleted the Vercel project `parmana-razorpay-demo` and rotated its Razorpay test key.
- Checked afterwards: `https://parmana-razorpay-demo.vercel.app/api/refund` returns 404. It returned 405 before the change, which means it was still live.

This closes the last open item in the refund exposure check.
