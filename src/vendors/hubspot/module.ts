import type { VendorModule } from "../types.js";
import { fetchOption } from "../types.js";
import { createHubSpotConnector, HUBSPOT_DEAL_FETCH_CAPABILITY, HUBSPOT_DEAL_UPDATE_CAPABILITY } from "./hubspot-connector.js";

/** The environment variable that holds the HubSpot Private App token. */
export const HUBSPOT_CREDENTIAL_VARIABLE = "HUBSPOT_PRIVATE_APP_TOKEN";

export const hubspotModule: VendorModule = {
  id: "hubspot",
  capabilities: [HUBSPOT_DEAL_FETCH_CAPABILITY, HUBSPOT_DEAL_UPDATE_CAPABILITY],
  credentialVariable: HUBSPOT_CREDENTIAL_VARIABLE,
  create: (context) => createHubSpotConnector(fetchOption(context)),
};
