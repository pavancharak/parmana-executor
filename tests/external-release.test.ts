import { mkdtempSync } from "node:fs";
import { ConnectorError } from "../src/connector.js";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { generateKeyPairSync, sign, type KeyObject } from "node:crypto";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { CanonicalSerializer } from "@parmana/crypto";

import type { GenericConnector } from "../src/connector.js";
import { createExecutionService } from "../src/execution-service.js";
import {
  checkExternalRelease,
  type ExternalRelease,
  type SignedExternalRelease,
} from "@parmana/envelope-verifier";

// A release is signed the way parmana-core signs one: Ed25519 over the
// canonical serialization of the release object, base64 in signature.value.

const AUDIENCE = "https://parmana-connect.example.com/execute";
const NOW = new Date("2026-10-29T06:00:00.000Z");

const { privateKey, publicKey } = generateKeyPairSync("ed25519");

function release(overrides: Partial<ExternalRelease> = {}): ExternalRelease {
  return {
    version: 1,
    connectorId: "ext-httpbin:get",
    audience: AUDIENCE,
    businessTransactionId: "11111111-2222-4333-8444-555555555555",
    authorizationId: "66666666-7777-4888-8999-aaaaaaaaaaaa",
    capability: "httpbin:get",
    target: "httpbin",
    parameters: {},
    policy: { name: "httpbin-read", version: "1.0.0" },
    approvedBy: [],
    issuedAt: "2026-10-29T05:59:30.000Z",
    expiresAt: "2026-10-29T06:00:30.000Z",
    ...overrides,
  };
}

function signed(
  body: ExternalRelease,
  key: KeyObject = privateKey,
  keyId = "default",
): SignedExternalRelease {
  const value = sign(
    null,
    Buffer.from(new CanonicalSerializer().serialize(body)),
    key,
  ).toString("base64");
  return { release: body, signature: { algorithm: "ed25519", keyId, value } };
}

function options() {
  return {
    publicKey,
    audience: AUDIENCE,
    capabilities: ["httpbin:get"],
    now: NOW,
  };
}

describe("checkExternalRelease", () => {
  it("accepts a correctly signed release, and does not record it as used (the ledger does that)", async () => {
    const body = signed(release());

    expect((await checkExternalRelease(body, options())).valid).toBe(true);
    expect((await checkExternalRelease(body, options())).valid).toBe(true);
  });

  it("refuses a release whose parameters were changed after signing", async () => {
    const body = signed(release());
    const tampered = {
      ...body,
      release: { ...body.release, parameters: { itemId: "999" } },
    };

    const check = await checkExternalRelease(tampered, options());
    expect(check).toEqual({
      valid: false,
      errors: ["the signature does not verify"],
    });
  });

  it("refuses a signature from another key", async () => {
    const other = generateKeyPairSync("ed25519").privateKey;

    const check = await checkExternalRelease(
      signed(release(), other),
      options(),
    );
    expect(check).toEqual({
      valid: false,
      errors: ["the signature does not verify"],
    });
  });

  it("accepts a release signed under the production key id alias/parmana-prod", async () => {
    const check = await checkExternalRelease(
      signed(release(), privateKey, "alias/parmana-prod"),
      options(),
    );
    expect(check.valid).toBe(true);
  });

  it("refuses a signature whose key id is not one parmana-core signs with", async () => {
    const check = await checkExternalRelease(
      signed(release(), privateKey, "other-key"),
      options(),
    );
    expect(check).toEqual({
      valid: false,
      errors: ["signature.keyId must be one of default, alias/parmana-prod"],
    });
  });

  it("refuses a release addressed to a different endpoint", async () => {
    const body = signed(
      release({ audience: "https://elsewhere.example.com/execute" }),
    );

    const check = await checkExternalRelease(body, options());
    expect(check.valid).toBe(false);
    expect(check.valid === false && check.errors[0]).toContain(
      "is not this endpoint",
    );
  });

  it("refuses an expired release, and allows the 30 second clock skew", async () => {
    const expired = signed(
      release({
        issuedAt: "2026-10-29T05:58:00.000Z",
        expiresAt: "2026-10-29T05:59:00.000Z",
      }),
    );
    const check = await checkExternalRelease(expired, options());
    expect(check.valid === false && check.errors[0]).toContain(
      "the release expired at",
    );

    const inSkew = signed(
      release({
        issuedAt: "2026-10-29T05:58:45.000Z",
        expiresAt: "2026-10-29T05:59:45.000Z",
      }),
    );
    expect((await checkExternalRelease(inSkew, options())).valid).toBe(true);
  });

  it("refuses a release issued in the future beyond the 30 second clock skew", async () => {
    const future = signed(
      release({
        businessTransactionId: "22222222-3333-4444-8555-666666666666",
        issuedAt: "2026-10-29T06:02:00.000Z",
        expiresAt: "2026-10-29T06:03:00.000Z",
      }),
    );
    const check = await checkExternalRelease(future, options());
    expect(check.valid === false && check.errors[0]).toContain(
      "issued in the future",
    );

    const slightlyAhead = signed(
      release({
        businessTransactionId: "33333333-4444-4555-8666-777777777777",
        issuedAt: "2026-10-29T06:00:20.000Z",
        expiresAt: "2026-10-29T06:01:20.000Z",
      }),
    );
    expect((await checkExternalRelease(slightlyAhead, options())).valid).toBe(
      true,
    );
  });

  it("refuses a release whose lifetime is longer than 60 seconds", async () => {
    const long = signed(
      release({
        businessTransactionId: "44444444-5555-4666-8777-888888888888",
        issuedAt: "2026-10-29T05:59:30.000Z",
        expiresAt: "2026-10-29T06:00:31.000Z",
      }),
    );
    const check = await checkExternalRelease(long, options());
    expect(check.valid === false && check.errors[0]).toContain(
      "the release lifetime is 61 s; the limit is 60 s",
    );
  });

  it("refuses a release whose expiresAt is not after issuedAt", async () => {
    const inverted = signed(
      release({
        businessTransactionId: "55555555-6666-4777-8888-999999999999",
        issuedAt: "2026-10-29T05:59:40.000Z",
        expiresAt: "2026-10-29T05:59:30.000Z",
      }),
    );
    const check = await checkExternalRelease(inverted, options());
    expect(check.valid === false && check.errors).toContain(
      "release.expiresAt must be after release.issuedAt",
    );
  });

  it("refuses a capability this endpoint does not serve", async () => {
    const unserved = signed(
      release({
        capability: "httpbin:delete",
        businessTransactionId: "99999999-8888-4777-8666-555555555555",
      }),
    );

    const check = await checkExternalRelease(unserved, options());
    expect(check).toEqual({
      valid: false,
      errors: [
        'release.capability "httpbin:delete" is not served by this endpoint',
      ],
    });
  });

  it("refuses a release that is not a release", async () => {
    const check = await checkExternalRelease(
      {
        release: release({ capability: "" }),
        signature: { algorithm: "ed25519", keyId: "default", value: "" },
      },
      options(),
    );
    expect(check.valid).toBe(false);
    expect(check.valid === false && check.errors).toContain(
      "release.capability must be a non-empty string",
    );
  });
});

describe("POST /execute with a signed release", () => {
  let server: Server;
  let url: string;
  const calls: unknown[] = [];

  beforeAll(async () => {
    process.env.PARMANA_POLICY_DIR ??= mkdtempSync(
      join(tmpdir(), "release-policies-"),
    );
    const connector = {
      system: "httpbin",
      capabilities: ["httpbin:get"],
      async execute(request: unknown) {
        calls.push(request);
        return { success: true, metadata: { status: 200, body: { args: {} } } };
      },
    } as unknown as GenericConnector;

    const handler = createExecutionService({
      bearerToken: "service-bearer-for-release-tests-0000",
      publicKey,
      connector,
      resolveCredential: () => "upstream-value",
      credentialId: "HTTPBIN_TOKEN",
      releaseAudience: AUDIENCE,
    });
    server = await handler.listen(0);
    url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/execute`;
  });

  afterAll(async () => {
    await new Promise((resolve) => server.close(resolve));
  });

  async function post(
    body: unknown,
  ): Promise<{ status: number; json: Record<string, unknown> }> {
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    return {
      status: response.status,
      json: (await response.json()) as Record<string, unknown>,
    };
  }

  it("refuses a release that carries conditions, runs nothing, and leaves its id unclaimed", async () => {
    const before = calls.length;
    const id = "dddddddd-eeee-4fff-8000-111111111111";
    const conditional = signed(
      release({
        businessTransactionId: id,
        ...releaseWindow(),
        conditions: [
          {
            signalKey: "payment.captured",
            source: "razorpay",
            claim: "captured",
            subject: "pay_1",
            value: true,
            validUntil: releaseWindow().expiresAt,
          },
        ],
      }),
    );

    const refused = await post(conditional);
    expect(refused.status).toBe(422);
    expect(refused.json).toMatchObject({ businessTransactionId: id });
    expect(calls).toHaveLength(before);

    // The refusal did not claim the id, so the same id without conditions still runs once.
    const plain = signed(
      release({ businessTransactionId: id, ...releaseWindow() }),
    );
    expect((await post(plain)).status).toBe(200);
    expect(calls).toHaveLength(before + 1);
  });

  it("runs the connector and answers in parmana-core's result shape, without a bearer token", async () => {
    const before = calls.length;
    const body = signed(
      release({
        businessTransactionId: "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee",
        ...releaseWindow(),
      }),
    );

    const { status, json } = await post(body);

    expect(status).toBe(200);
    expect(json).toMatchObject({
      businessTransactionId: "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee",
      capability: "httpbin:get",
      success: true,
      result: { status: 200, body: { args: {} } },
    });
    expect(calls).toHaveLength(before + 1);
  });

  it("runs a release signed under the production key id alias/parmana-prod, as parmana-core signs it", async () => {
    const before = calls.length;
    const body = signed(
      release({
        businessTransactionId: "cccccccc-dddd-4eee-8fff-000000000000",
        ...releaseWindow(),
      }),
      privateKey,
      "alias/parmana-prod",
    );

    const { status, json } = await post(body);

    expect(status).toBe(200);
    expect(json).toMatchObject({
      businessTransactionId: "cccccccc-dddd-4eee-8fff-000000000000",
      success: true,
    });
    expect(calls).toHaveLength(before + 1);
  });

  it("answers a second run of the same release with the first answer, and does not call the connector again", async () => {
    const body = signed(
      release({
        businessTransactionId: "bbbbbbbb-cccc-4ddd-8eee-ffffffffffff",
        ...releaseWindow(),
      }),
    );
    const first = await post(body);
    const before = calls.length;

    const second = await post(body);

    expect(second.status).toBe(200);
    expect(second.json).toEqual(first.json);
    expect(calls.length).toBe(before);
  });
});

/** One clock reading, so the window is exactly 60 s and never 60 s plus a millisecond. */
function releaseWindow(): { issuedAt: string; expiresAt: string } {
  const now = Date.now();
  return {
    issuedAt: new Date(now - 30_000).toISOString(),
    expiresAt: new Date(now + 30_000).toISOString(),
  };
}

describe("POST /execute with a signed release: ambiguous and oversized outcomes (D45)", () => {
  let server: Server;
  let url: string;
  let nextFailure: Error | undefined;
  let nextResult:
    | { success: boolean; metadata: { status: number; body: unknown } }
    | undefined;

  beforeAll(async () => {
    process.env.PARMANA_POLICY_DIR ??= mkdtempSync(
      join(tmpdir(), "release-policies-unknown-"),
    );
    const connector = {
      system: "httpbin",
      capabilities: ["httpbin:get"],
      async execute() {
        if (nextFailure !== undefined) throw nextFailure;
        return (
          nextResult ?? {
            success: true,
            metadata: { status: 200, body: { args: {} } },
          }
        );
      },
    } as unknown as GenericConnector;

    const handler = createExecutionService({
      bearerToken: "service-bearer-for-release-tests-0000",
      publicKey,
      connector,
      resolveCredential: () => "upstream-value",
      credentialId: "HTTPBIN_TOKEN",
      releaseAudience: AUDIENCE,
    });
    server = await handler.listen(0);
    url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/execute`;
  });

  afterAll(async () => {
    await new Promise((resolve) => server.close(resolve));
  });

  async function post(
    body: unknown,
  ): Promise<{ status: number; json: Record<string, unknown> }> {
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    return {
      status: response.status,
      json: (await response.json()) as Record<string, unknown>,
    };
  }

  it("answers 502 EXECUTION_OUTCOME_UNKNOWN when the vendor may have acted, and never success false", async () => {
    nextFailure = new ConnectorError("upstream_error", "request failed");
    nextResult = undefined;
    try {
      const id = "11111111-2222-4333-8444-555555555555";
      const { status, json } = await post(
        signed(release({ businessTransactionId: id, ...releaseWindow() })),
      );

      expect(status).toBe(502);
      expect(json).toEqual({
        error: "EXECUTION_OUTCOME_UNKNOWN",
        businessTransactionId: id,
      });
      expect(json).not.toHaveProperty("success");
    } finally {
      nextFailure = undefined;
    }
  });

  it("still answers success false for a failure that did not reach the vendor", async () => {
    nextFailure = new ConnectorError("invalid_input", "bad amount");
    nextResult = undefined;
    try {
      const { status, json } = await post(
        signed(
          release({
            businessTransactionId: "22222222-3333-4444-8555-666666666666",
            ...releaseWindow(),
          }),
        ),
      );

      expect(status).toBe(200);
      expect(json).toMatchObject({ success: false });
    } finally {
      nextFailure = undefined;
    }
  });

  it("keeps the vendor's success when the result is too large to send", async () => {
    nextFailure = undefined;
    nextResult = {
      success: true,
      metadata: { status: 200, body: { data: "x".repeat(17 * 1024) } },
    };
    try {
      const { status, json } = await post(
        signed(
          release({
            businessTransactionId: "33333333-4444-4555-8666-777777777777",
            ...releaseWindow(),
          }),
        ),
      );

      expect(status).toBe(200);
      expect(json).toMatchObject({
        success: true,
        result: { error: "result is larger than 16 KB" },
      });
    } finally {
      nextResult = undefined;
    }
  });
});
