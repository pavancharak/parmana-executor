import { describe, expect, it } from "vitest";
import { createGenericConnector, type ConnectorRequest, type CredentialHandle } from "../../src/connector.js";
import { withVendorModules } from "../../src/vendors/index.js";

const credential: CredentialHandle = { providerId: "test", credentialId: "cred", value: "rzp_test_abc123:secret" };

describe("withVendorModules", () => {
  it("serves the manifest capabilities and the vendor capability together", () => {
    const manifest = {
      system: "httpbin",
      baseUrl: "https://httpbin.org",
      apiVersion: "1",
      credential: { type: "bearer", secretRef: "HTTPBIN_TOKEN" },
      capabilities: [{ id: "httpbin:get", method: "GET", path: "/get", effect: "read" }],
    };
    const router = withVendorModules(createGenericConnector(manifest));
    expect(router.capabilities).toEqual(["httpbin:get", "payments:refund"]);
  });

  it("refuses a live key without calling Razorpay", async () => {
    const manifest = {
      system: "httpbin",
      baseUrl: "https://httpbin.org",
      apiVersion: "1",
      credential: { type: "bearer", secretRef: "HTTPBIN_TOKEN" },
      capabilities: [{ id: "httpbin:get", method: "GET", path: "/get", effect: "read" }],
    };
    const router = withVendorModules(createGenericConnector(manifest));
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
});
