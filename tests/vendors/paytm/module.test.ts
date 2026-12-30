import { describe, expect, it } from "vitest";

import { paytmModule } from "../../../src/vendors/paytm/module.js";

describe("Paytm module", () => {
  it("serves its capabilities and names its credential", () => {
    expect(paytmModule.id).toBe("paytm");
    expect(paytmModule.capabilities).toEqual(["paytm:refund"]);
    expect(paytmModule.credentialVariable).toBe("PAYTM_MERCHANT_CREDENTIAL");
  });

  it("builds a connector that serves its capabilities", () => {
    const connector = paytmModule.create({ env: {} });
    expect(connector).toBeDefined();
    expect(connector?.capabilities).toEqual(["paytm:refund"]);
  });
});
