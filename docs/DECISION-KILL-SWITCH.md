# Decision: a live operator kill switch for core and the executor

- **Status:** Approved by the owner (Pavan Charak), 2026-12-29, with approvers named. Not yet built.
- **Date:** 2026-12-29
- **Closes:** audit gap G-122 (no operator kill switch, no fresh check that a stop is in force), and the stop-side part of G-145 (probe key handling).

## Problem

- Core's kill switch is turned on by the `KILL_SWITCH_ENABLED` environment variable, read at startup. A trip therefore needs a restart or redeploy.
- The executor has no stop check. It verifies signed releases and calls vendors, so a stop in core does not stop a release core has already signed, nor any release the executor accepts after the trip.
- A release already made cannot be recalled. The fix limits new releases; it does not undo completed ones.

## Decision

1. **Store the stop state in the database.** One row records whether the switch is on, when, and who tripped it. Core and the executor both read it on every release. A trip then takes effect within seconds, with no redeploy. The executor already keeps a database for its nonce store, so this reuses that store.
2. **Make trip and reset a maker-checker action.** Trip and reset go through the same approval as any governance change. A second person approves, with their own step-up key. Both actions are audited. Nobody can stop or restart the system alone, and nobody can approve their own stop.
3. **Check the stop state in the executor before every vendor call.** A release that core signed before the trip can't be recalled, so the executor checks the stop state at the point of action. After a trip, it refuses every new call, including ones with a valid signature.
4. **Fail closed.** If the executor cannot read the stop state, it refuses the call. An unreadable state is treated as stopped, not as running.
5. **Test it end to end in CI.** The test trips the switch, then confirms that a release sent afterwards is refused by both core and the executor, and that the trip is audited.

## Probe key (G-145)

The probe key is read from one managed secret and checked at startup, so the repository secret and the production key list cannot drift apart. The startup check that already exists stays in place.

## What this does not do

- It does not recall releases already completed. Recalling a completed payment is a vendor action, handled outside this design.
- It does not replace the existing stop controls (policy version, connector revocation, key removal). They stay in place.

## Decisions

1. **Approved by the owner:** the design above.
2. **Approvers, named by the owner, 2026-12-29:**
   - **Trip:** pavancharak approves a trip. Someone other than pavancharak must propose it.
   - **Reset:** mamta-checker approves a reset. Someone other than mamta-checker must propose it.
   The approver must always be a different person from the proposer.
3. **Approved with item 1:** fail closed when the stop state cannot be read.
