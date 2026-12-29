# Decision: how policy versions, checker scope and approvals are governed

- **Status:** Approved by the owner (Pavan Charak), 2026-12-29. The changes are in parmana-core and are not yet built.
- **Date:** 2026-12-29
- **Context:** While proposing `razorpay-refund`, core refused approval because `razorpay-refund` `1.0.0` already existed with different content. Its origin is unknown: it is not in core's repository, and the pending-change list shows no approved proposal for it. Checker scope was also set by hand in an environment variable and took effect only after a redeploy.

## Problems

1. **Policy versions can exist outside the repository.** A version in storage that the repository does not contain cannot be traced to a reviewed change.
2. **Conflicts surface too late.** A proposal for an existing version is accepted, and the refusal appears only at approval, after the checker has signed.
3. **Checker scope is changed by hand.** `POLICY_CHANGE_CHECKERS` is an environment variable. A change needs a redeploy and leaves no approved record.
4. **Approval is manual and time-limited.** A step-up envelope expires after 120 seconds and is copied by hand between two windows.

## Decision

1. **The repository is the source of truth for policies.** Each version is `policies/<name>/<version>/policy.json`, merged through a reviewed pull request. Core accepts only versions that match the repository. A version found in storage without a matching file is refused and reported, not used.
2. **A proposal for an existing version is refused at submission.** The proposal route returns a clear error naming the existing version, before any checker sees the change.
3. **Checker scope becomes a recorded, approved change.** Scope moves out of the environment variable into a governed record. Changing who may approve a policy goes through the same maker-checker flow, is audited, and takes effect without a redeploy.
4. **Approval is one scripted step.** A checker tool signs the envelope and submits it immediately. The step-up private key stays on the checker's machine and is never copied.

## Immediate actions

- Trace `razorpay-refund` `1.0.0`: who wrote it, when, and whether anything uses it. Use core's audit trail. Until then, do not approve any change that depends on it.
- Propose `razorpay-refund` `1.0.1` as the working version, as already drafted. Do not approve `1.0.0`.

## Decisions

1. **Approved by the owner:** the four decisions above.
2. **Approved by the owner:** `razorpay-refund` `1.0.0` must be traced before `1.0.1` is approved.
3. **Approved by the owner:** Pavan Charak (`pavancharak`) proposes checker-scope changes, and Mamta (`mamta-checker`) approves them. The approver must be a different person from the proposer. Until this is built in core, the rule is enforced by who signs, not by the code.
