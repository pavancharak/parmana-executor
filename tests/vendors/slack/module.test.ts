import { describe, expect, it } from "vitest";

import { slackModule } from "../../../src/vendors/slack/module.js";

describe("Slack module", () => {
  it("serves its capabilities and names its credential", () => {
    expect(slackModule.id).toBe("slack");
    expect(slackModule.capabilities).toEqual(["slack:post-message"]);
    expect(slackModule.credentialVariable).toBe("SLACK_BOT_TOKEN");
  });

  it("builds a connector that serves its capabilities", () => {
    const connector = slackModule.create({ env: {} });
    expect(connector).toBeDefined();
    expect(connector?.capabilities).toEqual(["slack:post-message"]);
  });
});
