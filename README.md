# Parmana Executor

The executor carries out actions that Parmana Core has approved. It checks each signed release, records it as used, and then calls the vendor. It is the only service that holds vendor credentials.

Core decides and signs, the executor acts. See [docs/DECISION-SINGLE-EXECUTOR.md](docs/DECISION-SINGLE-EXECUTOR.md) for the design.

## Status

- Accepted design. Renaming from `parmana-connect` is still to do.
- Razorpay refunds are in `src/vendors/razorpay/`, moved from `parmana-connectors`. Their duplicate protection and checks are tested.
- Not yet run end to end with a signed release from Parmana Core.
- Live use is off. Live keys are refused unless approved for that vendor.

## Running

```bash
npm ci
npm run build
npm test
```

Settings, the vendor credential rules and the Vercel deployment are in [docs/VERCEL.md](docs/VERCEL.md). Do not put credentials in the repository or in chat.
