import { describe, expect, it } from "vitest";

import { hubspotModule } from "../../../src/vendors/hubspot/module.js";

describe("HubSpot module", () => {
  it("serves its capabilities and names its credential", () => {
    expect(hubspotModule.id).toBe("hubspot");
    expect(hubspotModule.capabilities).toEqual(["hubspot:deal-fetch", "hubspot:deal-update"]);
    expect(hubspotModule.credentialVariable).toBe("HUBSPOT_PRIVATE_APP_TOKEN");
  });

  it("builds a connector that serves its capabilities", () => {
    const connector = hubspotModule.create({ env: {} });
    expect(connector).toBeDefined();
    expect(connector?.capabilities).toEqual(["hubspot:deal-fetch", "hubspot:deal-update"]);
  });
});
