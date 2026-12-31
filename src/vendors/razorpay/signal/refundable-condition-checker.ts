import type { ConditionChecker, ConditionContext, ReleaseCondition } from "../../../release-conditions.js";

import { answerPaymentRefundable, PAYMENT_REFUNDABLE_CLAIM, SignalUnavailableError } from "./razorpay-payment-signal.js";
import type { SignalQueryMessage } from "./protocol.js";

/**
 * A release condition checker for "payment.refundable" on a Razorpay refund (ADR-0013 §3). It reads the
 * payment from Razorpay's own record with the read-only key, immediately before the refund runs, using the
 * same evaluation the signal service uses. The release's own parameters are not trusted for the payment's
 * state, only for the amount the refund asks for.
 *
 * Outcomes: observed true holds; observed false, or a payment Razorpay does not have, is not holding; a read
 * that fails throws, which the release handler reports as unverifiable and refuses. Nothing runs on a throw.
 */
export function razorpayRefundableConditionChecker(options: {
  readonly credential: string;
  readonly source: string;
  readonly fetch?: typeof fetch;
  readonly now?: () => Date;
  /**
   * The largest refund, in minor units (paise), that a conditional release may make. A larger
   * refund is refused as unverifiable before anything runs. Without a cap, no conditional refund runs.
   */
  readonly maxAmountMinor: number;
}): ConditionChecker {
  return {
    signalKey: PAYMENT_REFUNDABLE_CLAIM,
    source: options.source,
    async check(condition: ReleaseCondition, context: ConditionContext) {
      const now = options.now ?? (() => new Date());
      // Over the cap, or not a whole amount: refused before any read, so the release is not used up.
      const amount = context.parameters.amount;
      if (typeof amount !== "number" || !Number.isInteger(amount) || amount <= 0 || amount > options.maxAmountMinor) {
        throw new SignalUnavailableError("the refund amount is not a whole positive amount within the conditional refund cap");
      }
      const issued = now().toISOString();
      const query: SignalQueryMessage = {
        version: 1,
        source: options.source,
        audience: "",
        signalKey: condition.signalKey,
        claim: condition.claim,
        subject: condition.subject,
        action: context.action,
        businessTransactionId: context.businessTransactionId,
        nonce: context.businessTransactionId,
        issuedAt: issued,
        expiresAt: issued,
        parameters: { amount: context.parameters.amount },
      };
      const answer = await answerPaymentRefundable(query, {
        credential: options.credential,
        ...(options.fetch !== undefined && { fetch: options.fetch }),
        now,
      });
      if (answer.status === "observed") {
        return answer.value
          ? { holds: true as const }
          : { holds: false as const, reason: "the payment is not captured, or the unrefunded amount does not cover the refund" };
      }
      if (answer.status === "not_found") {
        return { holds: false as const, reason: "Razorpay has no such payment" };
      }
      // conflicting: the record cannot establish the fact, so it is not checked.
      throw new SignalUnavailableError("Razorpay's record conflicts; the fact cannot be established");
    },
  };
}

/** PARMANA_CONDITIONAL_REFUND_MAX_MINOR: a positive whole number of minor units, or unset. Anything else refuses to start. */
export function parseConditionalRefundCap(raw: string | undefined): number | undefined {
  if (raw === undefined || raw.trim() === "") return undefined;
  if (!/^[1-9][0-9]*$/.test(raw.trim())) {
    throw new Error("PARMANA_CONDITIONAL_REFUND_MAX_MINOR must be a positive whole number of minor units (paise)");
  }
  return Number(raw.trim());
}
