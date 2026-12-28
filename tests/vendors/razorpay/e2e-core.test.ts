import { generateKeyPairSync } from "node:crypto";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { AuthorizationSigner, CryptoBootstrap, TrustRecordHasher } from "@parmana/crypto";
import { MemoryNonceStore } from "@parmana/envelope-verifier";
import { HttpExecutionSystem, type ExecutionRequest } from "@parmana/execution-system";
import { toExecutableContent } from "@parmana/shared";

import { createGenericConnector } from "../../../src/connector.js";
import { createExecutionService } from "../../../src/execution-service.js";
import { buildVendorRouter } from "../../../src/vendors/index.js";

// End to end for a refund: the approval is signed by parmana-core's
// AuthorizationSigner and sent by its HttpExecutionSystem. The Razorpay call is
// answered by a fake, which records each refund created on the payment.

const BEARER = "service-bearer-razorpay-e2e";
const ACTION = "payments:refund";
const TARGET = "pay_TestPayment01";
const TRANSACTION = "txn-razorpay-e2e-1";
const TEST_KEY = "rzp_test_abc123:secretvalue";
const LIVE_KEY = "rzp_live_abc123:secretvalue";

const crypto = CryptoBootstrap.create();
const trustHasher = new TrustRecordHasher(crypto);
const { privateKey, publicKey } = generateKeyPairSync("ed25519");

interface FakeRefund {
  id: string;
  amount: number;
  status: string;
  payment_id: string;
  receipt: string | null;
}

let refunds: FakeRefund[] = [];
let creates = 0;
let service: Server;
let serviceUrl: string;
let liveService: Server;
let liveUrl: string;

/** A fake Razorpay for one payment: lists refunds and creates them, as the real API does. */
const fakeRazorpay: typeof fetch = async (input, init) => {
  const url = new URL(String(input));
  if (init?.method === "GET" && url.pathname === `/v1/payments/${TARGET}/refunds`) {
    return Response.json({ entity: "collection", items: refunds });
  }
  if (init?.method === "POST" && url.pathname === `/v1/payments/${TARGET}/refund`) {
    creates += 1;
    const body = JSON.parse(String(init.body)) as { amount: number; receipt: string };
    const refund: FakeRefund = {
      id: `rfnd_${creates}`,
      amount: body.amount,
      status: "processed",
      payment_id: TARGET,
      receipt: body.receipt,
    };
    refunds.push(refund);
    return Response.json(refund);
  }
  return new Response("not found", { status: 404 });
};

const manifest = {
  system: "httpbin",
  baseUrl: "https://httpbin.org",
  apiVersion: "1",
  credential: { type: "bearer", secretRef: "HTTPBIN_TOKEN" },
  capabilities: [{ id: "httpbin:get", method: "GET", path: "/get", effect: "read" }],
};

function serviceFor(credentialValue: string) {
  const router = buildVendorRouter(createGenericConnector(manifest), "HTTPBIN_TOKEN", { fetch: fakeRazorpay });
  return createExecutionService({
    bearerToken: BEARER,
    publicKey,
    connector: router.connector,
    resolveCredential: () => credentialValue,
    credentialId: "RAZORPAY_AUTHORIZATION",
    resolveCredentialFor: (capability) => ({
      credentialId: router.credentialVariableFor(capability) ?? "",
      value: credentialValue,
    }),
    nonceStore: new MemoryNonceStore(),
  });
}

beforeAll(async () => {
  service = await serviceFor(TEST_KEY).listen(0);
  serviceUrl = `http://127.0.0.1:${(service.address() as AddressInfo).port}`;
  liveService = await serviceFor(LIVE_KEY).listen(0);
  liveUrl = `http://127.0.0.1:${(liveService.address() as AddressInfo).port}`;
});

afterAll(async () => {
  await new Promise((resolve) => service.close(resolve));
  await new Promise((resolve) => liveService.close(resolve));
});

beforeEach(() => {
  refunds = [];
  creates = 0;
});

/** Signs an approval the way parmana-core does, then builds the request it would send. */
async function approvedRefund(amount: number, transaction: string = TRANSACTION): Promise<ExecutionRequest> {
  const parameters = { amount };
  const content = toExecutableContent({ businessTransactionId: transaction, action: ACTION, target: TARGET, parameters });
  const authorization = await new AuthorizationSigner(crypto).sign(
    {
      decisionId: `decision-${transaction}-${Math.random()}`,
      decisionOutcome: "APPROVED",
      businessTransactionId: transaction,
      policyName: "policy-refund",
      policyVersion: "1.0.0",
      policyContentHash: await trustHasher.hash({ policy: "policy-refund" }),
      signalsHash: await trustHasher.hash({ signals: {} }),
      executableContent: content,
      grantedCapability: ACTION,
    },
    privateKey,
    "key-1",
    60,
  );
  return { businessTransactionId: transaction, action: ACTION, target: TARGET, parameters, authorization };
}

const executionSystem = (url: string = serviceUrl) =>
  new HttpExecutionSystem({ baseUrl: url, headers: { Authorization: `Bearer ${BEARER}` }, timeout: 10_000 });

describe("parmana-core HttpExecutionSystem -> executor -> Razorpay refund", () => {
  it("refunds an approved payment once and returns the refund", async () => {
    const result = await executionSystem().execute(await approvedRefund(100));

    expect(result.success).toBe(true);
    expect(result.businessTransactionId).toBe(TRANSACTION);
    expect(creates).toBe(1);
    expect(refunds[0]?.receipt).toBe(TRANSACTION);
  });

  it("does not refund again when the same transaction is approved and sent a second time", async () => {
    const first = await executionSystem().execute(await approvedRefund(100, "txn-razorpay-e2e-repeat"));
    // A new approval for the same transaction: a new nonce, so the ledger answers.
    const second = await executionSystem().execute(await approvedRefund(100, "txn-razorpay-e2e-repeat"));

    expect(first.success).toBe(true);
    expect(second.success).toBe(true);
    expect(creates).toBe(1);
  });

  it("refuses a refund whose amount was changed after approval, and creates nothing", async () => {
    const request = await approvedRefund(100, "txn-razorpay-e2e-tamper");
    const tampered = { ...request, parameters: { amount: 999999 } };

    await expect(executionSystem().execute(tampered)).rejects.toThrow("Execution System returned HTTP 403.");
    expect(creates).toBe(0);
  });

  it("refuses a live key and creates nothing", async () => {
    const request = await approvedRefund(100, "txn-razorpay-e2e-live");

    await expect(executionSystem(liveUrl).execute(request)).rejects.toThrow();
    expect(creates).toBe(0);
  });
});
