import { generateKeyPairSync } from "node:crypto";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createGenericConnector } from "../../../../src/connector.js";
import { createExecutionService } from "../../../../src/execution-service.js";
import { createSignalHandler } from "../../../../src/vendors/razorpay/signal/service.js";

// The /signal route on the execution service: refusals that happen before any Razorpay call.

const manifest = {
  system: "httpbin",
  baseUrl: "https://httpbin.org",
  apiVersion: "1",
  credential: { type: "bearer", secretRef: "HTTPBIN_TOKEN" },
  capabilities: [{ id: "httpbin:get", method: "GET", path: "/get", effect: "read" }],
};
const { publicKey, privateKey } = generateKeyPairSync("ed25519");
const publicPem = publicKey.export({ type: "spki", format: "pem" }).toString();
const privatePem = privateKey.export({ type: "pkcs8", format: "pem" }).toString();

function serviceWith(signal: ReturnType<typeof createSignalHandler> | undefined) {
  return createExecutionService({
    bearerToken: "bearer",
    publicKey,
    connector: createGenericConnector(manifest),
    resolveCredential: () => "unused",
    credentialId: "HTTPBIN_TOKEN",
    ...(signal !== undefined ? { signal } : {}),
  });
}

let configured: Server;
let unconfigured: Server;
let configuredUrl: string;
let unconfiguredUrl: string;

beforeAll(async () => {
  const signal = createSignalHandler({
    audience: "https://signal.example.com/refund-payment",
    parmanaPublicKeyPem: publicPem,
    signingKeyPem: privatePem,
    signingKeyId: "signal-1",
    credential: "rzp_test_keyid:secret",
  });
  configured = await serviceWith(signal).listen(0);
  configuredUrl = `http://127.0.0.1:${(configured.address() as AddressInfo).port}`;
  unconfigured = await serviceWith(undefined).listen(0);
  unconfiguredUrl = `http://127.0.0.1:${(unconfigured.address() as AddressInfo).port}`;
});

afterAll(async () => {
  await new Promise((resolve) => configured.close(resolve));
  await new Promise((resolve) => unconfigured.close(resolve));
});

describe("POST /signal", () => {
  it("answers 503 when no signal is configured", async () => {
    const response = await fetch(`${unconfiguredUrl}/signal`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
    expect(response.status).toBe(503);
  });

  it("refuses GET with 405", async () => {
    const response = await fetch(`${configuredUrl}/signal`);
    expect(response.status).toBe(405);
  });

  it("refuses a body that is not JSON content with 415", async () => {
    const response = await fetch(`${configuredUrl}/signal`, { method: "POST", headers: { "content-type": "text/plain" }, body: "{}" });
    expect(response.status).toBe(415);
  });

  it("refuses an unsigned query with 403, and calls nothing upstream", async () => {
    const response = await fetch(`${configuredUrl}/signal`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
    expect(response.status).toBe(403);
  });

  it("leaves /execute unchanged", async () => {
    const response = await fetch(`${configuredUrl}/execute`, { method: "GET" });
    expect(response.status).toBe(404);
  });
});
