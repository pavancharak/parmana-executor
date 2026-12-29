# Parmana Executor

The executor carries out actions that Parmana Core has approved. It checks each signed release, records it as used, and then calls the vendor. It is the only service that holds vendor credentials.

The executor is one of three repositories. [parmana-core](https://github.com/pavancharak/parmana-core) decides and signs. [parmana-verifier](https://github.com/pavancharak/parmana-verifier) checks signed records offline.

Core decides and signs, the executor acts. See [docs/DECISION-SINGLE-EXECUTOR.md](docs/DECISION-SINGLE-EXECUTOR.md) for the design.

## Status

- Accepted design. This repository replaces `parmana-connect`, which is archived.
- Vendors are in `src/vendors/`: Razorpay, Paytm, Slack and GitHub. Razorpay refunds were moved from the archived `parmana-connectors` repository, and their duplicate protection and checks are tested. The Paytm, Slack and GitHub connectors are present, and their test coverage is not described in this README.
- End to end, tested with parmana-core's signer and a fake Razorpay: an approved refund runs once, a repeat does not refund again, a changed amount and a live key create nothing.
- Not yet tested against Razorpay's test mode or a deployed parmana-core.
- Live use is off. Live keys are refused unless approved for that vendor.

## Running

```bash
npm ci
npm run build
npm test
```

The first test-mode Razorpay refund is in [docs/RAZORPAY-TEST-RUN.md](docs/RAZORPAY-TEST-RUN.md). Do not put credentials in the repository or in chat.

## Razorpay signal (optional)

`POST /signal` answers whether a Razorpay payment is refundable, for parmana-core's policy. It is off unless `PARMANA_SIGNAL_AUDIENCE` is set. A partial setup refuses to start. Names only, no values:

- `PARMANA_SIGNAL_AUDIENCE`: the https URL core queries, exactly as core registers it.
- `PARMANA_SIGNAL_PARMANA_PUBLIC_KEY_PEM`: core's public key, which signs each query.
- `PARMANA_SIGNAL_SIGNING_KEY_PEM`: this service's private key, which signs each answer. Secret.
- `RAZORPAY_CORE_READ_KEY`: a read-only Razorpay key, separate from the refund key. Secret.
- Optional: `PARMANA_SIGNAL_PARMANA_KEY_ID`, `PARMANA_SIGNAL_SIGNING_KEY_ID`, `PARMANA_SIGNAL_SOURCE_NAME`.

