# Runbook: first Razorpay refund in test mode

This runs one refund against Razorpay's test mode, through a new Vercel project for this repository. The owner does every step that needs a secret. No secret goes in chat, in the repository, or in a file.

## Checklist

Tick each box as it is done. Steps must go in this order.

- [ ] 1. Razorpay test-mode key pair created, and a test-mode payment id (`pay_...`) chosen that has not been refunded.
- [ ] 2. Postgres database and runtime role created. Not the owner role, not the CI reader role.
- [ ] 3. Answer-key pair created on your machine. The private key is kept out of chat and out of the repository.
- [ ] 4. Core registration submitted in core through maker-checker: name `razorpay-payments`, endpoint = the executor's `/signal` URL, timeout 10000, the public answer key, key id `signal-1`.
- [ ] 5. Core registration approved by a second person, who is not the owner and holds their own step-up key.
- [ ] 6. Vercel project created from `pavancharak/parmana-executor` (Step 1).
- [ ] 7. Environment variables set (Steps 2 and 2b). Values entered at a prompt, never in chat.
- [ ] 8. Deployed from `main`. `/health` returns 200 and an unsigned `POST /execute` returns 403 (Step 3).
- [ ] 9. Signal checks pass: `GET /signal` returns 405, and an unsigned `POST /signal` returns 403 (Step 3).
- [ ] 10. Core policy condition for `payment.refundable` submitted and approved through maker-checker.
- [ ] 11. Refund run once in test mode, and the same release sent again returns the same answer with no second refund (Step 4).

## Database setup (once)

The executor uses two Postgres roles, so the running service never has rights to create tables.

- **Migration role** (`parmana_migrate`): owns the tables. Used once, from your machine, to run `npm run migrate`.
- **Runtime role** (`parmana_runtime`): reads and writes the tables. Its connection string is `PARMANA_DATABASE_URL` in Vercel.

Run the migration as the migration role. It creates three tables: `parmana_connect_nonces`, `parmana_connect_release_ledger` and `parmana_connect_kill_switch`.

Then grant the runtime role access. **A grant must be run by the table's owner** (the migration role). A grant run from another role can report success without granting anything.

```sql
GRANT SELECT, INSERT, UPDATE, DELETE ON parmana_connect_nonces, parmana_connect_release_ledger TO parmana_runtime;
GRANT SELECT ON parmana_connect_kill_switch TO parmana_runtime;
```

Check the grant from the runtime role. It must print `runtime role can read the kill switch`:

```bash
$env:PARMANA_DATABASE_URL = Read-Host "Runtime connection string"
node -e "const {Pool}=require('pg');const p=new Pool({connectionString:process.env.PARMANA_DATABASE_URL});p.query('SELECT engaged FROM parmana_connect_kill_switch').then(()=>{console.log('runtime role can read the kill switch');return p.end()}).catch(e=>{console.log('failed: '+e.message);return p.end()})"
Remove-Item Env:PARMANA_DATABASE_URL
```

If the runtime role can't read a table, the executor fails closed: the kill switch check can't run, so every release is refused. Check the grant before deploying.

## Before you start

- A Razorpay test-mode key pair, from the Razorpay dashboard in test mode.
- A test-mode payment id (`pay_...`) that has not been refunded.
- A Postgres database for the executor's shared nonce store, with a runtime role. Do not use the owner role, and do not use the CI reader role.
- Core is registered for `payments:refund` in test mode only, through the maker-checker flow. Not yet done.

## Step 1: create the Vercel project

In the Vercel dashboard, choose **Add New → Project**, import `pavancharak/parmana-executor`, and keep the defaults, with two changes:

- **Framework Preset: Other.** Do not leave it as Container or any other preset. With Container, Vercel treats the repository as a container service, and the deploy fails with `Container service must specify an entrypoint`. This is the setting that caused the 30 December 2026 outage (see the executor incident record).
- **Git: connected** (`vercel git connect`). Every merge to `main` then deploys to production, so merge only when the change is ready to go live.

The build command is `npm run build`. The build must pass on a production install (`NODE_ENV=production npm ci --omit=dev`), because Vercel installs production dependencies only. CI checks this on every pull request.

## Step 2: set the environment variables

Set these in the project's Production environment. The names are exact.

| Name                               | Value                                                                                | Secret? |
| ---------------------------------- | ------------------------------------------------------------------------------------ | ------- |
| `PARMANA_PUBLIC_KEY`               | The PEM public key core signs releases with                                          | No      |
| `PARMANA_EXPECTED_KEY_FINGERPRINT` | The fingerprint that matches that key                                                | No      |
| `PARMANA_RELEASE_AUDIENCE`         | This deployment's URL, exactly as core registers it                                  | No      |
| `PARMANA_CONNECTOR_MANIFEST_JSON`  | The contents of `manifests/razorpay.json`                                            | No      |
| `PARMANA_RELEASE_ONLY`             | `true`                                                                               | No      |
| `PARMANA_DATABASE_URL`             | The runtime role's connection string                                                 | **Yes** |
| `PARMANA_SERVICE_BEARER_TOKEN`     | A random value you generate                                                          | **Yes** |
| `RAZORPAY_AUTHORIZATION`           | `Basic <base64 of key_id:key_secret>`, built on your machine at a `Read-Host` prompt | **Yes** |

Do not set `PARMANA_ALLOW_UNPINNED_KEY`. Do not set `PARMANA_NONCE_STORE`, so the default (`postgres`) applies.

## Step 2b: set up the signal (optional for the refund, needed for the signal check)

The signal answers whether a payment is refundable. Set these in the same Production environment. Names only; values are entered at a prompt, never in chat.

| Name                                    | Value                                                                    | Secret? |
| --------------------------------------- | ------------------------------------------------------------------------ | ------- |
| `PARMANA_SIGNAL_AUDIENCE`               | The https URL core queries, exactly as core registers it                 | No      |
| `PARMANA_SIGNAL_PARMANA_PUBLIC_KEY_PEM` | Core's public key, which signs each query                                | No      |
| `PARMANA_SIGNAL_SIGNING_KEY_PEM`        | The executor's own Ed25519 private key, which signs each answer          | **Yes** |
| `RAZORPAY_CORE_READ_KEY`                | A read-only Razorpay test key, `rzp_test_...:secret`. Not the refund key | **Yes** |

Create the answer key on your machine. Keep the private key out of chat and out of files in the repository. Core must be given the matching public key before it trusts an answer.

Do not set `PARMANA_SIGNAL_AUDIENCE` until core is ready to query it. A partial setup refuses to start, which is the intended safety check.

## Step 3: deploy and check

1. Deploy `main` with the **Deploy production** workflow. Run it by hand from the Actions tab, then approve it in the protected `production` environment. It deploys with the Vercel CLI and then runs the four checks below. Do not deploy by merging, because Git auto-deploy must be turned off first (see "Production deploys" below).
2. Check `/health` returns `200` with `{"status":"UP"}`.
3. Check an unsigned `POST /execute` is refused with `403`.
4. If the signal is set up: `POST /signal` with no body or an unsigned body returns `403`, and `GET /signal` returns `405`. Without the signal set up, `POST /signal` returns `503`.

## Step 4: run the refund

Core sends one signed release for one test-mode payment, for a small amount.

Expected result: one refund on the payment, with the receipt set to the release's `businessTransactionId`.

Then send the same release again. Expected result: the same answer, and no second refund.

Check the refund count in the Razorpay test dashboard. It must be one.

## Stop if

- Razorpay returns an error that says a refund may have been created. Check the dashboard before any other action.
- The health check or the signed-release check fails.
- A refund appears that you did not expect.

## Production deploys

Production has two ways to deploy, and only the gated one should be used once Git auto-deploy is off.

- **Gated (intended):** the **Deploy production** workflow (`.github/workflows/deploy-production.yml`). A run waits for approval in the `production` environment, which requires a reviewer. It then deploys `main` and runs the four checks. A failed check fails the run.
- **Git auto-deploy (until it is turned off):** every merge to `main` deploys to production with no approval. Turn it off with `vercel git disconnect` in a clone linked to the project, after the gated workflow has passed once.

Setup that the owner does in GitHub and Vercel (values are never written in the repository):

| Where                           | Name                | What it holds                                                 |
| ------------------------------- | ------------------- | ------------------------------------------------------------- |
| GitHub environment `production` | required reviewer   | the person who approves deploys                               |
| GitHub secret                   | `VERCEL_TOKEN`      | a Vercel access token, scoped to the one project              |
| GitHub secret                   | `VERCEL_ORG_ID`     | the team's ID, from `.vercel/project.json`                    |
| GitHub secret                   | `VERCEL_PROJECT_ID` | the project's ID, from `.vercel/project.json`                 |
| GitHub variable                 | `PRODUCTION_URL`    | the production address, with `https://` and no trailing slash |

The Vercel token expires. Make a new one before its expiry date, then update the `VERCEL_TOKEN` secret.

The post-deploy check (`.github/workflows/post-deploy-check.yml`) also runs after every Vercel deployment status. It skips every status except a successful Production deployment, so the runs shown as skipped in the Actions list are expected.
