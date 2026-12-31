import { describe, expect, it } from "vitest";

import { SignalUnavailableError } from "../../../src/vendors/razorpay/signal/razorpay-payment-signal.js";
import { parseConditionalRefundCap, razorpayRefundableConditionChecker } from "../../../src/vendors/razorpay/signal/refundable-condition-checker.js";
import type { ReleaseCondition } from "../../../src/release-conditions.js";

const NOW = new Date("2026-10-29T06:00:00.000Z");
const CREDENTIAL = "rzp_read_test_key:secret-value";
const PAYMENT = "pay_AbCdEf123456";

const condition: ReleaseCondition = {
  signalKey: "payment.refundable",
  source: "razorpay",
  claim: "payment.refundable",
  subject: PAYMENT,
  value: true,
  validUntil: "2026-10-29T06:01:00.000Z",
};
const context = { parameters: { amount: 500 }, businessTransactionId: "t-1", action: "razorpay:refund" };

function razorpay(status: number, body: unknown): typeof fetch {
  return (async () =>
    new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } })) as typeof fetch;
}

function checkerWith(fetchImpl: typeof fetch) {
  return razorpayRefundableConditionChecker({ credential: CREDENTIAL, source: "razorpay", fetch: fetchImpl, now: () => NOW, maxAmountMinor: 100_000 });
}

describe("razorpayRefundableConditionChecker", () => {
  it("holds for a captured payment with enough left to refund", async () => {
    const checker = checkerWith(razorpay(200, { status: "captured", amount: 1000, amount_refunded: 0 }));
    expect(await checker.check(condition, context)).toEqual({ holds: true });
  });

  it("does not hold when the unrefunded amount does not cover the refund", async () => {
    const checker = checkerWith(razorpay(200, { status: "captured", amount: 1000, amount_refunded: 700 }));
    const outcome = await checker.check(condition, context);
    expect(outcome.holds).toBe(false);
  });

  it("does not hold when the payment is not captured", async () => {
    const checker = checkerWith(razorpay(200, { status: "failed", amount: 1000, amount_refunded: 0 }));
    expect((await checker.check(condition, context)).holds).toBe(false);
  });

  it("does not hold when Razorpay has no such payment", async () => {
    const checker = checkerWith(razorpay(404, { error: { code: "BAD_REQUEST_ERROR" } }));
    expect((await checker.check(condition, context)).holds).toBe(false);
  });

  it("throws, so the release is refused as unverifiable, when Razorpay cannot be read", async () => {
    const checker = checkerWith(razorpay(500, { error: "server" }));
    await expect(checker.check(condition, context)).rejects.toBeInstanceOf(SignalUnavailableError);
  });

  it("never puts the credential in a thrown error", async () => {
    const checker = checkerWith(razorpay(500, {}));
    try {
      await checker.check(condition, context);
      throw new Error("expected a throw");
    } catch (err) {
      expect(String((err as Error).message)).not.toContain("secret-value");
    }
  });
});

describe("conditional refund cap", () => {
  it("refuses a refund over the cap as unverifiable, before any read of Razorpay", async () => {
    let read = false;
    const checker = razorpayRefundableConditionChecker({
      credential: CREDENTIAL,
      source: "razorpay",
      now: () => NOW,
      maxAmountMinor: 1000,
      fetch: (async () => {
        read = true;
        return new Response("{}", { status: 200 });
      }) as typeof fetch,
    });
    await expect(checker.check(condition, { ...context, parameters: { amount: 5000 } })).rejects.toBeInstanceOf(SignalUnavailableError);
    expect(read).toBe(false);
  });

  it("refuses a refund that is not a whole positive amount", async () => {
    const checker = checkerWith(razorpay(200, { status: "captured", amount: 1000, amount_refunded: 0 }));
    for (const amount of [0, -5, 1.5, "500" as unknown as number]) {
      await expect(checker.check(condition, { ...context, parameters: { amount } })).rejects.toBeInstanceOf(SignalUnavailableError);
    }
  });

  it("reads the cap from PARMANA_CONDITIONAL_REFUND_MAX_MINOR, and refuses anything that is not a positive whole number", () => {
    expect(parseConditionalRefundCap(undefined)).toBeUndefined();
    expect(parseConditionalRefundCap("")).toBeUndefined();
    expect(parseConditionalRefundCap("50000")).toBe(50000);
    for (const bad of ["0", "-1", "1.5", "5e4", "abc"]) {
      expect(() => parseConditionalRefundCap(bad)).toThrow(/PARMANA_CONDITIONAL_REFUND_MAX_MINOR/);
    }
  });
});

