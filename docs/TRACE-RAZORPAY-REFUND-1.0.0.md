# Trace: razorpay-refund 1.0.0

- **Date of trace:** 2026-12-29
- **Gate:** from DECISION-POLICY-GOVERNANCE.md. Nothing that depends on `razorpay-refund` 1.0.0 is approved until this trace is recorded.
- **Status:** partly traced. Who approved it and when are established. Whether it is live, and what its content is, are not.

## What the governance log shows

Source: `parmana-core` `governance/policy-approvals.jsonl`, seq 48 (read from `main`, commit `92409f8`).

| Field | Value |
| --- | --- |
| policyChangeApprovalRecordId | 8cc1e645-0cae-466c-9478-840245d00d78 |
| pendingPolicyChangeId | f4455669-40a6-4249-b997-beeb9f214728 |
| policyVersion | 1.0.0 |
| proposedBy | maker-pavan |
| proposedAt | 2026-10-14T07:43:07.019Z |
| approvedBy | checker-pavan |
| approvedAt | 2026-10-14T07:47:17.853Z |
| contentHashAfter | 19ac591a4aa2e25a6512bc171c9c903e9a74d60b42e14e7bd1ec57cb3c29b38b |

The approval took four minutes, and the proposer and approver are two callerIds that appear to belong to one person. Under the person check (parmana-core PR #1118, merged as `587c8aa`), that approval would now be refused with `SAME_PERSON_CANNOT_APPROVE`. The log records it as approved.

## Other facts

- The governance log has a second `razorpay-refund` record: seq 53, `1.1.0`, proposed by `pavancharak` on 2026-11-08 and approved by `mamta-checker`. Its contentHashAfter is `a0914ac4c8b9c25ae2b1b7be1086102ef4fbb84ec9432d1bc8d9cf2b2be20e25`. This is the one approval that follows the rule.
- `parmana-core/policies/` contains no `razorpay-refund` directory. Only `refund-authorization` and `release-with-approval` are in the repository.
- Our draft proposal for `razorpay-refund` `1.0.0` (change `e129caf2-41cc-46b8-a76d-ee08ec4f7c34`) was refused at approval with "already exists with different content". That refusal confirms that core holds a `1.0.0` with a different content hash from our draft. It does not show what that content is.

## Not yet known

1. **The content of `1.0.0`.** We have its hash, not its text. Comparing the hash with the stored policy needs a read of core's stored versions. The read route we tried does not exist, and the storage table name is not yet confirmed.
2. **Whether `1.0.0` is live.** The in-effect route answers per capability, not per version. Nothing has checked which version a Razorpay refund is evaluated against.
3. **Whether anything uses `1.0.0`.** No consumer has been checked.
4. **Whether the two approvers are one person.** Only the owner can confirm this.

## Conclusion

`razorpay-refund` `1.0.0` was approved on 2026-10-14 in a flow where the proposer and approver appear to be one person. It is recorded in the governance log, but its content is not in the repository. Under the governance decision, it must not be relied on, and no change that depends on it is approved, until items 1 to 3 above are answered.

`1.1.0` is the approved version with a correct maker-checker record. The open question is whether `1.1.0` is the Razorpay refund policy you want, and whether its content matches our draft.

## Next steps

1. Owner: confirm `maker-pavan` and `checker-pavan` are the same person.
2. Owner, with `parmana_ci_reader` (never the owner role), read the stored `razorpay-refund` versions and compare their content hashes with `19ac591a…` (1.0.0) and `a0914ac4…` (1.1.0). The table name needs confirming first.
3. Find which policy version Razorpay refunds are evaluated against.
4. Record the answers in this file, dated, without rewriting the entries above.

## Note, 2026-12-29: owner statement on use

The owner (Pavan Charak) states that nothing uses `razorpay-refund` 1.0.0. This answers "whether anything uses it" from the owner's knowledge. It has not been checked against logs or consumers from here.

Still open: the content of `1.0.0`, and whether core would evaluate a refund against it. Those two are not answered by the statement above. Because nothing uses `1.0.0`, no change that depends on it is needed, and the gate in the governance decision is met for this version.
