import type { VendorModule } from "../types.js";
import { fetchOption } from "../types.js";
import { createGitHubConnector, GITHUB_COMMENT_CAPABILITY, GITHUB_PR_FETCH_CAPABILITY, GITHUB_PR_MERGE_CAPABILITY } from "./github-connector.js";

/** The environment variable that holds the GitHub App credential, "<app id>:<installation id>:<private key>". */
export const GITHUB_CREDENTIAL_VARIABLE = "GITHUB_APP_CREDENTIAL";

export const githubModule: VendorModule = {
  id: "github",
  capabilities: [GITHUB_PR_FETCH_CAPABILITY, GITHUB_PR_MERGE_CAPABILITY, GITHUB_COMMENT_CAPABILITY],
  credentialVariable: GITHUB_CREDENTIAL_VARIABLE,
  create: (context) => createGitHubConnector(fetchOption(context)),
};
