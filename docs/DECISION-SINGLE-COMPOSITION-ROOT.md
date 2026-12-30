# Decision: one composition root for parmana-core, and a wiring test

- **Status:** Proposed. Not yet approved. Nothing in parmana-core has been built.
- **Date:** 2026-12-29
- **Owner:** Pavan Charak

## Context

Core builds its application in two places:

- `packages/api/src/startServer.ts`, used for local runs and tests.
- `api/index.ts`, the Vercel entry point, used in production.

Each safety option has to be passed into `createApp` in both places by hand. Four times it has been missed in one of them:

1. The checker scope (`POLICY_CHANGE_CHECKERS`) was not passed on Vercel, which the audit recorded as G-123.
2. The person index (`callerPersonIndex`) was added to `startServer.ts` and tests, but not to `api/index.ts`. On 2026-12-29 every approval and review on production was refused as `PERSON_NOT_RECORDED`. PR #1120 fixes it.
3. The Vercel build command ran the type-check before the packages were built. The repository's own `typecheck` script built them first. PR #1119 fixes it.
4. PR #1119 was merged with no approving review.

Tests pass in each case, because the tests start the app through `startServer.ts`, not through the production entry.

## Decision

1. **One composition root.** A single function builds the `createApp` options from config and environment. `startServer.ts` and `api/index.ts` both call it. Neither file lists options by hand.
2. **A wiring test that fails CI.** The test builds the options through the production path and through the local path, and asserts that both produce the same governance options: checker scope, person index, step-up verifier and approval service. A new option added to only one path fails the build.
3. **A smoke test after every production deploy.** It checks `/health`, and that an unauthenticated call to `/policies/pending-changes` is refused with 401. A failing smoke test blocks the release from being marked as promoted.
4. **Required review enforced by the repository.** A change to `main` needs one approving review from someone other than the author. The rule is set in branch protection, so it applies to the owner's own merges too. The owner's bypass is removed or limited to a recorded emergency.

## Not decided here

- **A staging core project** with its own keys and people, where approval tests run. This needs a new Vercel project, so it is a separate decision for the owner.

## Build order, after approval

1. Items 1 and 2, in one pull request, with a review.
2. Item 4, in repository settings, by the owner.
3. Item 3, after the staging decision.
