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

## Related

- [DECISION-POLICY-GOVERNANCE.md](DECISION-POLICY-GOVERNANCE.md), outcome record for `razorpay-refund` 1.0.0.
- [DECISION-SINGLE-EXECUTOR.md](DECISION-SINGLE-EXECUTOR.md), the decision to retire `parmana-connectors`.
