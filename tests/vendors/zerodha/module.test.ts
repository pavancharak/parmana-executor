import { describe, expect, it } from "vitest";

import { zerodhaModule } from "../../../src/vendors/zerodha/module.js";

describe("Zerodha module", () => {
  it("serves its capabilities and names its credential", () => {
    expect(zerodhaModule.id).toBe("zerodha");
    expect(zerodhaModule.capabilities).toEqual(["zerodha:place-order"]);
    expect(zerodhaModule.credentialVariable).toBe(null);
  });

  it("builds a connector that serves its capabilities", () => {
    const connector = zerodhaModule.create({ env: {} });
    expect(connector).toBeDefined();
    expect(connector?.capabilities).toEqual(["zerodha:place-order"]);
  });
});
