# Parmana Executor

The executor carries out actions that Parmana Core has approved. It checks each signed release, records it as used, and then calls the vendor. It is the only service that holds vendor credentials.

The executor is one of three repositories. [parmana-core](https://github.com/pavancharak/parmana-core) decides and signs. [parmana-verifier](https://github.com/pavancharak/parmana-verifier) checks signed records offline.

Core decides and signs, the executor acts. See [docs/DECISION-SINGLE-EXECUTOR.md](docs/DECISION-SINGLE-EXECUTOR.md) for the design.

The npm package is still named `parmana-connect` (version 2.0.0) in `package.json`. The repository is named `parmana-executor`. Renaming the package is not done.

## Status

- Accepted design. This repository replaces `parmana-connect`, which is archived.
- Seven vendor modules are registered in `src/vendors/registry.ts`: Razorpay, Zerodha, HubSpot, Paytm, Slack, Zoho and GitHub.
- Razorpay refunds were moved from the archived `parmana-connectors` repository. Their duplicate protection and checks are tested. The tests for the other six vendors are not described in this README.
- End to end, tested with parmana-core's signer and a fake Razorpay: an approved refund runs once, a repeat does not refund again, a changed amount and a live key create nothing.
- Not yet tested against Razorpay's test mode or a deployed parmana-core.
- Live use is off. Live keys are refused unless approved for that vendor.
- Core's full-system journey (FSAT) runs this executor with core and the verifier. On the owner's machine it passed 15 of 15 tests. That run does not validate the system. See `docs/product/FSAT-PLAN.md` in parmana-core.

## What a release returns

The answer to a release depends on what happened:

- **Refused before anything ran** (`403`, `{"error":"release refused","errors":[...]}`). The signature, the expiry, the audience or the content did not check out. The release is not claimed, so nothing ran and a corrected request can be sent again.
- **Ambiguous failure** (`502`, `{"error":"EXECUTION_OUTCOME_UNKNOWN","businessTransactionId":"..."}`). The vendor timed out or failed after the request may have reached it. The action may have happened. No answer is stored, so a repeat gets `409` and nothing runs again. Check the vendor before doing anything else.
- **Known answer** (`200`). The vendor answered. A repeat of the same release gets the first answer back, and nothing runs again.

A `200` with `success: false` is a known failure from the vendor. It is not used for an ambiguous failure, because it would hide a refund that may exist at the vendor.

Core records the `403` as a refusal and the `502` as an unknown outcome (parmana-core, pull request #1194).

## Running

Needs Node.js 24 or later.

```bash
npm ci
npm run build
npm test
```

Other scripts in `package.json`:

- `npm run typecheck`: type-checks without building.
- `npm run test:core-e2e`: runs the end-to-end suite against parmana-core's built packages.
- `npm start`: starts the HTTP service from `dist/main.js`. This needs `npm run build` first.
- `npm run migrate`: creates the tables the service needs (nonce, release ledger and kill switch). It reads `PARMANA_DATABASE_URL`. Run it before a database-backed start. The service fails closed if its kill-switch table cannot be read, and it refuses new releases with `503`.
- `npm run mcp` and `npm run mcp:http`: the MCP server, over stdio and over HTTP.
- `npm run doctor`: checks the configuration and, when `PARMANA_DATABASE_URL` is set, the database.

The first test-mode Razorpay refund is in [docs/RAZORPAY-TEST-RUN.md](docs/RAZORPAY-TEST-RUN.md). Do not put credentials in the repository or in chat.

### Configuration

- `PARMANA_CONNECTOR_TIMEOUT_MS`: how long one vendor call may take, in milliseconds. The default is 10000. The minimum is 100. `npm run doctor` checks it.
- `PARMANA_DATABASE_URL`: the Postgres database for the nonce, release ledger and kill switch.

## Razorpay signal (optional)

`POST /signal` answers whether a Razorpay payment is refundable, for parmana-core's policy. It is off unless `PARMANA_SIGNAL_AUDIENCE` is set. A partial setup refuses to start. Names only, no values:

- `PARMANA_SIGNAL_AUDIENCE`: the https URL core queries, exactly as core registers it.
- `PARMANA_SIGNAL_PARMANA_PUBLIC_KEY_PEM`: core's public key, which signs each query.
- `PARMANA_SIGNAL_SIGNING_KEY_PEM`: this service's private key, which signs each answer. Secret.
- `RAZORPAY_CORE_READ_KEY`: a read-only Razorpay key, separate from the refund key. Secret.
- Optional: `PARMANA_SIGNAL_PARMANA_KEY_ID`, `PARMANA_SIGNAL_SIGNING_KEY_ID`, `PARMANA_SIGNAL_SOURCE_NAME`.
