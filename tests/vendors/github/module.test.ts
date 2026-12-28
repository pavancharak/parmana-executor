import { describe, expect, it } from "vitest";

import { githubModule } from "../../../src/vendors/github/module.js";

describe("GitHub module", () => {
  it("serves its capabilities and names its credential", () => {
    expect(githubModule.id).toBe("github");
    expect(githubModule.capabilities).toEqual(["github:pr-fetch", "github:pr-merge", "github:comment"]);
    expect(githubModule.credentialVariable).toBe("GITHUB_APP_CREDENTIAL");
  });

  it("builds a connector that serves its capabilities", () => {
    const connector = githubModule.create({ env: {} });
    expect(connector).toBeDefined();
    expect(connector?.capabilities).toEqual(["github:pr-fetch", "github:pr-merge", "github:comment"]);
  });
});
