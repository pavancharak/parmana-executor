import type { VendorModule } from "../types.js";
import { fetchOption } from "../types.js";
import { createSlackConnector, SLACK_POST_MESSAGE_CAPABILITY } from "./slack-connector.js";

/** The environment variable that holds the Slack bot token. */
export const SLACK_CREDENTIAL_VARIABLE = "SLACK_BOT_TOKEN";

export const slackModule: VendorModule = {
  id: "slack",
  capabilities: [SLACK_POST_MESSAGE_CAPABILITY],
  credentialVariable: SLACK_CREDENTIAL_VARIABLE,
  create: (context) => createSlackConnector(fetchOption(context)),
};
