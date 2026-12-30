# Proposal: register the executor as the Razorpay signal source in core

- **Status:** Approved by the owner. Not yet submitted in core. Submitting it needs a maker-checker approval by a second person, who is not the owner and holds their own step-up key.
- **Scope:** configuration only. No change to core's code is proposed here.

## What core needs

Core stores each business signal source with these fields, set through its maker-checker flow:

| Field | Value for the executor |
| --- | --- |
| `name` | `razorpay-payments`, the name policies use |
| `endpointUrl` | The executor's `/signal` URL, exactly as `PARMANA_SIGNAL_AUDIENCE` is set |
| `timeoutMs` | Between 1000 and 30000. Recommended: 10000 |
| `publicKey` | The executor's answer-key public key, PEM. Public, safe to register |
| `keyId` | The key id the executor signs answers with. Recommended: `signal-1` |

Core sends each query signed with its own key, version 1. The executor checks it. The executor answers in version 2: the answer with a `signatures` list, and core verifies each signature against the registered public key.

## Steps

1. Create the executor's answer key on the owner's machine. Keep the private key in the executor's environment only.
2. Set the executor's signal variables in Vercel, as the runbook describes.
3. Submit the source registration in core through maker-checker, with the fields above. A second person approves it. The approver is not the proposer.
4. Add a policy condition that uses source `razorpay-payments` and claim `payment.refundable`. Policy changes also go through maker-checker.
5. Check end to end in test mode: a refundable payment returns `observed` with `value: true`, a payment that cannot cover the amount returns `value: false`, and an unknown payment returns `not_found`.

## What is not verified

- The executor's answer format is checked against core's verification logic by reading it, and by a test that verifies with the same canonical serializer. Core's own verifier has not run against the executor. Step 5 is that check.
- The query check (core's signature over the query) is tested with core's serializer, not with a live core.

## Decisions

1. **Approved by the owner** to proceed with the registration in core (step 3). Core's approval still needs a second person.
2. Answer-key id and timeout: the recommended values are the ones to use.
