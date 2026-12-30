# Decision: long-term architecture for Parmana core and the executor

- **Status:** Proposed. Needs the owner's decision on items 2 and 6.
- **Date:** 2026-12-29
- **Builds on:** `docs/DECISION-SINGLE-EXECUTOR.md` (two services, vendor code inside the executor).

## Decision

Keep two services:

- **parmana-core** decides, checks policy, requires maker-checker approval, and signs each release.
- **parmana-executor** verifies a signed release, records it once, and calls the vendor. It holds the vendor credentials and nothing else.

Core never holds vendor credentials. The executor cannot create its own approval. Merging the two would put vendor credentials next to the signing key and remove the separation this design exists to provide, so it is rejected.

## Why it holds

- A compromised executor can misuse vendor credentials, but it cannot forge a release, because core's signature is checked before any call.
- A compromised core can sign releases, but it cannot reach vendor credentials directly.
- Each vendor is a folder inside the executor. Removing one does not affect the others.

## What is still needed before live money moves

1. **Host with durable logs (owner decision).** The Hobby plan keeps runtime logs for hours and has build rate limits. Before any live refund, move the executor to a plan or host with log retention long enough to investigate an incident.
2. **Conformance test against core's real verifier.** Today the executor's release and signal formats are checked against copies of core's logic. A CI test should run core's own verifier on the executor's output, so format drift such as the version 1 and version 2 answer mismatch fails the build.
3. **Pinned shared libraries in CI.** Core and the executor must use the same `@parmana/*` versions. The pin check added to `parmana-connectors` (PR #117) should be carried into this repo.
4. **Separate keys with a written rotation runbook.** Core's release key, the executor's answer key, and the Razorpay keys each have one owner and a documented rotation step. Rotation was needed twice during setup, so the steps should be written down.
5. **Maker-checker for every new capability and signal source.** Each registration needs a second approver who is not the proposer.
6. **Owner decision: cost of the host.** Items 1 and 2 imply a paid hosting plan. This is the owner's call.

## Not decided here

- Which hosting plan or provider to use (item 6).
- Whether signal queries use the same key as releases. This must be confirmed with core before the signal is relied on.
