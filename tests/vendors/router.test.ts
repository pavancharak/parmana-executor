import { describe, expect, it } from "vitest";
import { createGenericConnector, type ConnectorRequest, type CredentialHandle } from "../../src/connector.js";
import { buildVendorRouter } from "../../src/vendors/index.js";

const credential: CredentialHandle = { providerId: "test", credentialId: "cred", value: "rzp_test_abc123:secret" };

const manifest = {
  system: "httpbin",
  baseUrl: "https://httpbin.org",
  apiVersion: "1",
  credential: { type: "bearer", secretRef: "HTTPBIN_TOKEN" },
  capabilities: [{ id: "httpbin:get", method: "GET", path: "/get", effect: "read" }],
};

describe("buildVendorRouter", () => {
  it("serves the manifest capabilities and the vendor capability together", () => {
    const router = buildVendorRouter(createGenericConnector(manifest), "HTTPBIN_TOKEN", { env: {} }).connector;
    expect(router.capabilities).toEqual(["httpbin:get", "payments:refund", "zerodha:place-order", "hubspot:deal-fetch", "hubspot:deal-update", "github:pr-fetch", "github:pr-merge", "github:comment", "paytm:refund", "slack:post-message"]);
  });

  it("names each capability's own credential variable", () => {
    const vendors = buildVendorRouter(createGenericConnector(manifest), "HTTPBIN_TOKEN", { env: { ZOHO_ORGANIZATION_ID: "12345" } });
    expect(vendors.credentialVariableFor("httpbin:get")).toBe("HTTPBIN_TOKEN");
    expect(vendors.credentialVariableFor("payments:refund")).toBe("RAZORPAY_AUTHORIZATION");
    expect(vendors.credentialVariableFor("zerodha:place-order")).toBeNull();
    expect(vendors.credentialVariableFor("hubspot:deal-update")).toBe("HUBSPOT_PRIVATE_APP_TOKEN");
    expect(vendors.credentialVariableFor("paytm:refund")).toBe("PAYTM_MERCHANT_CREDENTIAL");
    expect(vendors.credentialVariableFor("slack:post-message")).toBe("SLACK_BOT_TOKEN");
  });


  it("refuses a live key without calling Razorpay", async () => {
    const router = buildVendorRouter(createGenericConnector(manifest), "HTTPBIN_TOKEN", { env: {} }).connector;
    const request: ConnectorRequest = {
      capability: "payments:refund",
      parameters: { amount: 100 },
      target: "pay_TestPayment01",
      businessTransactionId: "txn-router-1",
    };
    const live = { ...credential, value: "rzp_live_abc123:secret" };
    await expect(router.execute(request, { credential: live, timeoutMs: 1000 })).rejects.toMatchObject({
      code: "credential_invalid",
    });
  });

  it("serves Zoho only when its organization id is set", () => {
    const without = buildVendorRouter(createGenericConnector(manifest), "HTTPBIN_TOKEN", { env: {} });
    const withId = buildVendorRouter(createGenericConnector(manifest), "HTTPBIN_TOKEN", { env: { ZOHO_ORGANIZATION_ID: "12345" } });
    expect(without.connector.capabilities).not.toContain("zoho:invoice-create");
    expect(withId.connector.capabilities).toContain("zoho:invoice-create");
    expect(withId.credentialVariableFor("zoho:invoice-create")).toBe("ZOHO_ACCESS_TOKEN");
  });

  it("names the GitHub App credential for each GitHub capability", () => {
    const vendors = buildVendorRouter(createGenericConnector(manifest), "HTTPBIN_TOKEN", { env: {} });
    expect(vendors.credentialVariableFor("github:pr-merge")).toBe("GITHUB_APP_CREDENTIAL");
  });
});
