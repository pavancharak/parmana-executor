import type { GenericConnector } from "../connector.js";
import { createRazorpayConnector, PAYMENTS_REFUND_CAPABILITY } from "./razorpay/razorpay-connector.js";
import { createZerodhaPaperConnector, ZERODHA_PLACE_ORDER_CAPABILITY } from "./zerodha/zerodha-connector.js";
import { createHubSpotConnector, HUBSPOT_DEAL_FETCH_CAPABILITY, HUBSPOT_DEAL_UPDATE_CAPABILITY } from "./hubspot/hubspot-connector.js";
import { createPaytmConnector, PAYTM_REFUND_CAPABILITY } from "./paytm/paytm-connector.js";
import { createSlackConnector, SLACK_POST_MESSAGE_CAPABILITY } from "./slack/slack-connector.js";
import { createZohoConnector, ZOHO_INVOICE_CREATE_CAPABILITY, ZOHO_INVOICE_FETCH_CAPABILITY } from "./zoho/zoho-connector.js";
import { createGitHubConnector, GITHUB_COMMENT_CAPABILITY, GITHUB_PR_FETCH_CAPABILITY, GITHUB_PR_MERGE_CAPABILITY } from "./github/github-connector.js";

/** The environment variable that holds the Razorpay credential. */
export const RAZORPAY_CREDENTIAL_VARIABLE = "RAZORPAY_AUTHORIZATION";
/** The environment variable that holds the HubSpot Private App token. */
export const HUBSPOT_CREDENTIAL_VARIABLE = "HUBSPOT_PRIVATE_APP_TOKEN";
/** The environment variable that holds the Paytm merchant credential, "<merchant id>:<merchant key>". */
export const PAYTM_CREDENTIAL_VARIABLE = "PAYTM_MERCHANT_CREDENTIAL";
/** The environment variable that holds the Slack bot token. */
export const SLACK_CREDENTIAL_VARIABLE = "SLACK_BOT_TOKEN";
/** The environment variables that hold the Zoho access token and the Zoho Books organization id. */
export const ZOHO_CREDENTIAL_VARIABLE = "ZOHO_ACCESS_TOKEN";
export const ZOHO_ORGANIZATION_VARIABLE = "ZOHO_ORGANIZATION_ID";
/** The environment variable that holds the GitHub App credential, "<app id>:<installation id>:<private key>". */
export const GITHUB_CREDENTIAL_VARIABLE = "GITHUB_APP_CREDENTIAL";

export interface VendorRouter {
  /** The connector the service runs: a vendor module for its capabilities, the manifest connector for the rest. */
  readonly connector: GenericConnector;
  /** The environment variable that holds the credential for a capability's vendor, or null when the vendor needs none. */
  credentialVariableFor(capability: string): string | null;
}

/** GitHub serves three capabilities from one connector. Its merge sends the expected head SHA, so a stale merge is refused. */
function githubEntries(options: { readonly fetch?: typeof fetch }): Array<[string, { connector: GenericConnector; credentialVariable: string | null }]> {
  const connector = createGitHubConnector(options.fetch ? { fetch: options.fetch } : {});
  return [GITHUB_PR_FETCH_CAPABILITY, GITHUB_PR_MERGE_CAPABILITY, GITHUB_COMMENT_CAPABILITY].map((capability) => [
    capability,
    { connector, credentialVariable: GITHUB_CREDENTIAL_VARIABLE },
  ]);
}

/**
 * Zoho needs its organization id as well as its token. Without the id its capabilities are
 * not served, so they fail as unknown rather than sending calls with no organization.
 */
function zohoEntries(options: { readonly fetch?: typeof fetch; readonly env?: NodeJS.ProcessEnv }): Array<[string, { connector: GenericConnector; credentialVariable: string | null }]> {
  const organizationId = options.env?.[ZOHO_ORGANIZATION_VARIABLE];
  if (organizationId === undefined || organizationId === "") return [];
  const connector = createZohoConnector({ organizationId, ...(options.fetch ? { fetch: options.fetch } : {}) });
  return [ZOHO_INVOICE_FETCH_CAPABILITY, ZOHO_INVOICE_CREATE_CAPABILITY].map((capability) => [
    capability,
    { connector, credentialVariable: ZOHO_CREDENTIAL_VARIABLE },
  ]);
}

/** HubSpot serves two capabilities from one connector, so both entries share it. */
function hubspotEntries(options: { readonly fetch?: typeof fetch }): Array<[string, { connector: GenericConnector; credentialVariable: string | null }]> {
  const connector = createHubSpotConnector(options.fetch ? { fetch: options.fetch } : {});
  return [HUBSPOT_DEAL_FETCH_CAPABILITY, HUBSPOT_DEAL_UPDATE_CAPABILITY].map((capability) => [
    capability,
    { connector, credentialVariable: HUBSPOT_CREDENTIAL_VARIABLE },
  ]);
}

/**
 * Vendor modules are code for actions a manifest cannot express. Each one serves
 * the capabilities listed here, with its own credential variable. The router sends
 * a request to the module for its capability, and to the manifest connector otherwise.
 *
 * Live keys are refused: the Razorpay module is built with allowLiveKeys false.
 * Enabling live use is a separate decision, per vendor, in the design record.
 */
export function buildVendorRouter(
  manifestConnector: GenericConnector,
  manifestCredentialVariable: string,
  options: { readonly fetch?: typeof fetch; readonly env?: NodeJS.ProcessEnv } = {},
): VendorRouter {
  const modules = new Map<string, { connector: GenericConnector; credentialVariable: string | null }>([
    [
      PAYMENTS_REFUND_CAPABILITY,
      {
        connector: createRazorpayConnector({ allowLiveKeys: false, ...(options.fetch ? { fetch: options.fetch } : {}) }),
        credentialVariable: RAZORPAY_CREDENTIAL_VARIABLE,
      },
    ],
    [
      // Paper mode: makes no network call and needs no credential.
      ZERODHA_PLACE_ORDER_CAPABILITY,
      { connector: createZerodhaPaperConnector(), credentialVariable: null },
    ],
    ...hubspotEntries(options),
    ...zohoEntries(options),
    ...githubEntries(options),
    // Staging by default. Production is refused by the connector unless it is explicitly allowed.
    [PAYTM_REFUND_CAPABILITY, { connector: createPaytmConnector(options.fetch ? { fetch: options.fetch } : {}), credentialVariable: PAYTM_CREDENTIAL_VARIABLE }],
    // Duplicate protection looks for the transaction id in the channel before posting.
    [SLACK_POST_MESSAGE_CAPABILITY, { connector: createSlackConnector(options.fetch ? { fetch: options.fetch } : {}), credentialVariable: SLACK_CREDENTIAL_VARIABLE }],
  ]);

  for (const capability of modules.keys()) {
    if (manifestConnector.capabilities.includes(capability)) {
      throw new Error(`capability ${capability} is served by both the manifest and a vendor module`);
    }
  }

  const variables = new Map<string, string | null>();
  for (const capability of manifestConnector.capabilities) variables.set(capability, manifestCredentialVariable);
  for (const [capability, module] of modules) variables.set(capability, module.credentialVariable);

  const connector: GenericConnector = {
    system: manifestConnector.system,
    capabilities: Object.freeze([...manifestConnector.capabilities, ...modules.keys()]),
    execute(request, context) {
      const module = modules.get(request.capability);
      return (module?.connector ?? manifestConnector).execute(request, context);
    },
  };

  return {
    connector,
    credentialVariableFor(capability: string): string | null {
      // A vendor that needs no credential maps to null. A missing key falls back to the manifest's.
      return variables.has(capability) ? (variables.get(capability) ?? null) : manifestCredentialVariable;
    },
  };
}
