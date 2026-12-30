import { describe, expect, it } from "vitest";

import { zohoModule } from "../../../src/vendors/zoho/module.js";

describe("Zoho module", () => {
  it("serves its capabilities and names its credential", () => {
    expect(zohoModule.id).toBe("zoho");
    expect(zohoModule.capabilities).toEqual(["zoho:invoice-fetch", "zoho:invoice-create"]);
    expect(zohoModule.credentialVariable).toBe("ZOHO_ACCESS_TOKEN");
  });

  it("is not configured without ZOHO_ORGANIZATION_ID, and serves its capabilities with it", () => {
    expect(zohoModule.create({ env: {} })).toBeUndefined();
    const connector = zohoModule.create({ env: { ZOHO_ORGANIZATION_ID: "12345" } });
    expect(connector?.capabilities).toEqual(["zoho:invoice-fetch", "zoho:invoice-create"]);
  });
});
