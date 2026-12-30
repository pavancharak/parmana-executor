import { describe, expect, it } from "vitest";

import { razorpayModule } from "../../../src/vendors/razorpay/module.js";

describe("Razorpay module", () => {
  it("serves its capabilities and names its credential", () => {
    expect(razorpayModule.id).toBe("razorpay");
    expect(razorpayModule.capabilities).toEqual(["payments:refund"]);
    expect(razorpayModule.credentialVariable).toBe("RAZORPAY_AUTHORIZATION");
  });

  it("builds a connector that serves its capabilities", () => {
    const connector = razorpayModule.create({ env: {} });
    expect(connector).toBeDefined();
    expect(connector?.capabilities).toEqual(["payments:refund"]);
  });
});
