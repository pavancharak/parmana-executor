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
}): ConditionChecker {
  return {
    signalKey: PAYMENT_REFUNDABLE_CLAIM,
    source: options.source,
    async check(condition: ReleaseCondition, context: ConditionContext) {
      const now = options.now ?? (() => new Date());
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
