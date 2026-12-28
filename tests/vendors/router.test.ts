import { describe, expect, it } from "vitest";

import { createGenericConnector, type CredentialHandle } from "../../src/connector.js";
import { buildVendorRouter } from "../../src/vendors/index.js";
import { VENDOR_MODULES } from "../../src/vendors/registry.js";
import type { VendorModule } from "../../src/vendors/types.js";

const manifest = {
  system: "httpbin",
  baseUrl: "https://httpbin.org",
  apiVersion: "1",
  credential: { type: "bearer", secretRef: "HTTPBIN_TOKEN" },
  capabilities: [{ id: "httpbin:get", method: "GET", path: "/get", effect: "read" }],
};
const credential: CredentialHandle = { providerId: "test", credentialId: "x", value: "v" };

/** A fake vendor that answers with its own id, so a test can see which vendor ran. */
function fakeVendor(id: string, capabilities: string[], credentialVariable: string | null, configured = true): VendorModule {
  return {
    id,
    capabilities,
    credentialVariable,
    create: () =>
      configured
        ? {
            system: id,
            capabilities,
            execute: async () => ({ success: true, metadata: { status: 200, body: { vendor: id } } }),
          }
        : undefined,
  };
}

const generic = () => createGenericConnector(manifest);

describe("buildVendorRouter", () => {
  it("sends each capability to its own vendor and the rest to the manifest connector", async () => {
    const router = buildVendorRouter(generic(), "HTTPBIN_TOKEN", { modules: [fakeVendor("alpha", ["alpha:do"], "ALPHA_TOKEN")] });

    const alpha = await router.connector.execute({ capability: "alpha:do", parameters: {} }, { credential, timeoutMs: 1000 });
    expect(alpha.metadata.body).toEqual({ vendor: "alpha" });
    expect(router.connector.capabilities).toEqual(["httpbin:get", "alpha:do"]);
  });

  it("names each capability's credential variable", () => {
    const router = buildVendorRouter(generic(), "HTTPBIN_TOKEN", {
      modules: [fakeVendor("alpha", ["alpha:do"], "ALPHA_TOKEN"), fakeVendor("beta", ["beta:read"], null)],
    });
    expect(router.credentialVariableFor("httpbin:get")).toBe("HTTPBIN_TOKEN");
    expect(router.credentialVariableFor("alpha:do")).toBe("ALPHA_TOKEN");
    expect(router.credentialVariableFor("beta:read")).toBeNull();
    expect(router.credentialVariableFor("nobody:here")).toBeNull();
  });

  it("refuses a capability that two vendors serve", () => {
    expect(() =>
      buildVendorRouter(generic(), "HTTPBIN_TOKEN", {
        modules: [fakeVendor("alpha", ["shared:do"], "A"), fakeVendor("beta", ["shared:do"], "B")],
      }),
    ).toThrow("served twice");
  });

  it("serves nothing from a vendor that is not configured", () => {
    const router = buildVendorRouter(generic(), "HTTPBIN_TOKEN", { modules: [fakeVendor("alpha", ["alpha:do"], "A", false)] });
    expect(router.connector.capabilities).toEqual(["httpbin:get"]);
    expect(router.credentialVariableFor("alpha:do")).toBeNull();
  });

  it("removing one vendor leaves every other vendor exactly as it was", async () => {
    const alpha = fakeVendor("alpha", ["alpha:do"], "A");
    const beta = fakeVendor("beta", ["beta:do"], "B");
    const without = buildVendorRouter(generic(), "HTTPBIN_TOKEN", { modules: [beta] });

    const ran = await without.connector.execute({ capability: "beta:do", parameters: {} }, { credential, timeoutMs: 1000 });
    expect(ran.metadata.body).toEqual({ vendor: "beta" });
    expect(without.credentialVariableFor("beta:do")).toBe("B");
    await expect(without.connector.execute({ capability: "alpha:do", parameters: {} }, { credential, timeoutMs: 1000 })).rejects.toMatchObject({
      code: "unknown_capability",
    });
    expect(buildVendorRouter(generic(), "HTTPBIN_TOKEN", { modules: [alpha, beta] }).connector.capabilities).toContain("alpha:do");
  });

  it("registers each vendor once and no capability twice", () => {
    const ids = VENDOR_MODULES.map((module) => module.id);
    expect(new Set(ids).size).toBe(ids.length);
    const capabilities = VENDOR_MODULES.flatMap((module) => module.capabilities);
    expect(new Set(capabilities).size).toBe(capabilities.length);
  });
});
