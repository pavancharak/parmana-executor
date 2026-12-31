import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { generateKeyPairSync, sign, type KeyObject } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { CanonicalSerializer } from "@parmana/crypto";

import type { GenericConnector } from "../src/connector.js";
import { createExecutionService } from "../src/execution-service.js";
import type { ExternalRelease, SignedExternalRelease } from "@parmana/envelope-verifier";
import { evaluateConditions, type ConditionChecker, type ReleaseCondition } from "../src/release-conditions.js";

const AUDIENCE = "https://parmana-connect.example.com/execute";
const NOW = new Date("2026-10-29T06:00:00.000Z");
const { privateKey, publicKey } = generateKeyPairSync("ed25519");

const CONTEXT = { parameters: { amount: 100 }, businessTransactionId: "t-1", action: "razorpay:refund" };

const condition: ReleaseCondition = {
  signalKey: "payment.captured",
  source: "razorpay",
  claim: "captured",
  subject: "pay_1",
  value: true,
  validUntil: "2026-10-29T06:01:00.000Z",
};

function holdsChecker(holds: boolean, reason = "status is refunded"): ConditionChecker {
  return {
    signalKey: "payment.captured",
    source: "razorpay",
    async check() {
      return holds ? { holds: true } : { holds: false, reason };
    },
  };
}

const throwingChecker: ConditionChecker = {
  signalKey: "payment.captured",
  source: "razorpay",
  async check() {
    throw new Error("vendor unreachable");
  },
};

describe("evaluateConditions", () => {
  it("holds when a release has no conditions", async () => {
    expect(await evaluateConditions(undefined, [], NOW, CONTEXT)).toEqual({ kind: "holds" });
    expect(await evaluateConditions([], [], NOW, CONTEXT)).toEqual({ kind: "holds" });
  });

  it("holds when every condition's checker says it holds", async () => {
    expect(await evaluateConditions([condition], [holdsChecker(true)], NOW, CONTEXT)).toEqual({ kind: "holds" });
  });

  it("is not met when a checker says a fact no longer holds, and records why", async () => {
    const result = await evaluateConditions([condition], [holdsChecker(false)], NOW, CONTEXT);
    expect(result).toEqual({
      kind: "not-met",
      conditions: [
        {
          signalKey: "payment.captured",
          source: "razorpay",
          outcome: "not-holding",
          reason: "status is refunded",
          atomicity: "check-then-act",
        },
      ],
    });
  });

  it("is unverifiable when no checker matches the signalKey and source", async () => {
    const other: ConditionChecker = { ...holdsChecker(true), source: "paytm" };
    const result = await evaluateConditions([condition], [other], NOW, CONTEXT);
    expect(result.kind).toBe("unverifiable");
  });

  it("is unverifiable when a checker throws, because it could not read the records", async () => {
    const result = await evaluateConditions([condition], [throwingChecker], NOW, CONTEXT);
    expect(result.kind).toBe("unverifiable");
  });

  it("is not met, without asking a checker, when the fact's validUntil has passed", async () => {
    let asked = false;
    const watching: ConditionChecker = {
      ...holdsChecker(true),
      async check() {
        asked = true;
        return { holds: true };
      },
    };
    const expired = { ...condition, validUntil: "2026-10-29T05:00:00.000Z" };
    const result = await evaluateConditions([expired], [watching], NOW, CONTEXT);
    expect(result.kind).toBe("not-met");
    expect(asked).toBe(false);
  });

  it("reports a definite failure as not met, even when another condition could not be checked", async () => {
    const second: ReleaseCondition = { ...condition, signalKey: "invoice.paid", subject: "inv_9" };
    const result = await evaluateConditions([condition, second], [holdsChecker(false)], NOW, CONTEXT);
    expect(result.kind).toBe("not-met");
  });
});

describe("POST /execute with conditions", () => {
  let server: Server;
  let url: string;
  let connectorCalls = 0;
  let checkers: ConditionChecker[] = [];

  beforeAll(async () => {
    const connector = {
      system: "razorpay",
      capabilities: ["razorpay:refund"],
      async execute() {
        connectorCalls += 1;
        return { success: true, metadata: { status: 200, body: {} } };
      },
    } as unknown as GenericConnector;

    const handler = createExecutionService({
      bearerToken: "service-bearer-for-conditions-tests-0000",
      publicKey,
      connector,
      resolveCredential: () => "upstream-value",
      credentialId: "RAZORPAY_KEY",
      releaseAudience: AUDIENCE,
      get conditionCheckers() {
        return checkers;
      },
    });
    server = await handler.listen(0);
    url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/execute`;
  });

  afterAll(async () => {
    await new Promise((resolve) => server.close(resolve));
  });

  function release(overrides: Partial<ExternalRelease>): ExternalRelease {
    return {
      version: 1,
      connectorId: "ext-razorpay:refund",
      audience: AUDIENCE,
      businessTransactionId: "11111111-2222-4333-8444-555555555555",
      authorizationId: "66666666-7777-4888-8999-aaaaaaaaaaaa",
      capability: "razorpay:refund",
      target: "pay_1",
      parameters: { amount: 100 },
      policy: { name: "refund", version: "1.0.0" },
      approvedBy: [],
      issuedAt: new Date(Date.now() - 30_000).toISOString(),
      expiresAt: new Date(Date.now() + 30_000).toISOString(),
      ...overrides,
    };
  }

  function signed(body: ExternalRelease, key: KeyObject = privateKey): SignedExternalRelease {
    const value = sign(null, Buffer.from(new CanonicalSerializer().serialize(body)), key).toString("base64");
    return { release: body, signature: { algorithm: "ed25519", keyId: "default", value } };
  }

  async function post(body: unknown): Promise<{ status: number; json: Record<string, unknown> }> {
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    return { status: response.status, json: (await response.json()) as Record<string, unknown> };
  }

  const withCondition = (id: string) =>
    signed(
      release({
        businessTransactionId: id,
        conditions: [{ ...condition, validUntil: new Date(Date.now() + 30_000).toISOString() }],
      }),
    );

  it("runs the action when the condition holds", async () => {
    checkers = [holdsChecker(true)];
    const before = connectorCalls;
    const { status, json } = await post(withCondition("aaaaaaaa-0000-4000-8000-000000000001"));
    expect(status).toBe(200);
    expect(json).toMatchObject({ success: true });
    expect(connectorCalls).toBe(before + 1);
  });

  it("does not run the action when the condition no longer holds, and answers a known refusal", async () => {
    checkers = [holdsChecker(false)];
    const before = connectorCalls;
    const { status, json } = await post(withCondition("aaaaaaaa-0000-4000-8000-000000000002"));
    expect(status).toBe(200);
    expect(json).toMatchObject({
      businessTransactionId: "aaaaaaaa-0000-4000-8000-000000000002",
      capability: "razorpay:refund",
      success: false,
      conditionsNotMet: true,
    });
    expect(json.result).toMatchObject({ conditions: [{ outcome: "not-holding", atomicity: "check-then-act" }] });
    expect(connectorCalls).toBe(before);
  });

  it("leaves the id unclaimed after a not-met answer, so a later release with that id can run", async () => {
    const id = "aaaaaaaa-0000-4000-8000-000000000003";
    checkers = [holdsChecker(false)];
    await post(withCondition(id));

    checkers = [holdsChecker(true)];
    const before = connectorCalls;
    const { status, json } = await post(withCondition(id));
    expect(status).toBe(200);
    expect(json).toMatchObject({ success: true });
    expect(connectorCalls).toBe(before + 1);
  });

  it("refuses with 422, and runs nothing, when no checker is registered", async () => {
    checkers = [];
    const before = connectorCalls;
    const { status, json } = await post(withCondition("aaaaaaaa-0000-4000-8000-000000000004"));
    expect(status).toBe(422);
    expect(json).toMatchObject({ businessTransactionId: "aaaaaaaa-0000-4000-8000-000000000004" });
    expect(connectorCalls).toBe(before);
  });

  it("refuses with 422, and runs nothing, when the checker cannot read the records", async () => {
    checkers = [throwingChecker];
    const before = connectorCalls;
    const { status } = await post(withCondition("aaaaaaaa-0000-4000-8000-000000000005"));
    expect(status).toBe(422);
    expect(connectorCalls).toBe(before);
  });
});
