# Runbook: first Razorpay refund in test mode

This runs one refund against Razorpay's test mode, through a new Vercel project for this repository. The owner does every step that needs a secret. No secret goes in chat, in the repository, or in a file.

## Before you start

- A Razorpay test-mode key pair, from the Razorpay dashboard in test mode.
- A test-mode payment id (`pay_...`) that has not been refunded.
- A Postgres database for the executor's shared nonce store, with a runtime role. Do not use the owner role, and do not use the CI reader role.
- Core is registered for `payments:refund` in test mode only, through the maker-checker flow. Not yet done.

## Step 1: create the Vercel project

In the Vercel dashboard, choose **Add New → Project**, import `pavancharak/parmana-executor`, and keep the defaults. The build command is `npm run build`. Do not add a framework preset.

## Step 2: set the environment variables

Set these in the project's Production environment. The names are exact.

| Name | Value | Secret? |
| --- | --- | --- |
| `PARMANA_PUBLIC_KEY` | The PEM public key core signs releases with | No |
| `PARMANA_EXPECTED_KEY_FINGERPRINT` | The fingerprint that matches that key | No |
| `PARMANA_RELEASE_AUDIENCE` | This deployment's URL, exactly as core registers it | No |
| `PARMANA_CONNECTOR_MANIFEST_JSON` | The contents of `manifests/razorpay.json` | No |
| `PARMANA_RELEASE_ONLY` | `true` | No |
| `PARMANA_DATABASE_URL` | The runtime role's connection string | **Yes** |
| `PARMANA_SERVICE_BEARER_TOKEN` | A random value you generate | **Yes** |
| `RAZORPAY_AUTHORIZATION` | `Basic <base64 of key_id:key_secret>`, built on your machine at a `Read-Host` prompt | **Yes** |

Do not set `PARMANA_ALLOW_UNPINNED_KEY`. Do not set `PARMANA_NONCE_STORE`, so the default (`postgres`) applies.

## Step 3: deploy and check

1. Deploy from `main`.
2. Check `/health` returns `200` with `{"status":"UP"}`.
3. Check an unsigned `POST /execute` is refused with `403`.

## Step 4: run the refund

Core sends one signed release for one test-mode payment, for a small amount.

Expected result: one refund on the payment, with the receipt set to the release's `businessTransactionId`.

Then send the same release again. Expected result: the same answer, and no second refund.

Check the refund count in the Razorpay test dashboard. It must be one.

## Stop if

- Razorpay returns an error that says a refund may have been created. Check the dashboard before any other action.
- The health check or the signed-release check fails.
- A refund appears that you did not expect.
