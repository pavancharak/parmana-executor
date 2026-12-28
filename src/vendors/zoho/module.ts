import type { VendorModule } from "../types.js";
import { fetchOption } from "../types.js";
import { createZohoConnector, ZOHO_INVOICE_CREATE_CAPABILITY, ZOHO_INVOICE_FETCH_CAPABILITY } from "./zoho-connector.js";

/** The environment variable that holds the Zoho access token. */
export const ZOHO_CREDENTIAL_VARIABLE = "ZOHO_ACCESS_TOKEN";
/** The environment variable that holds the Zoho Books organization id. Digits only. */
export const ZOHO_ORGANIZATION_VARIABLE = "ZOHO_ORGANIZATION_ID";

export const zohoModule: VendorModule = {
  id: "zoho",
  capabilities: [ZOHO_INVOICE_FETCH_CAPABILITY, ZOHO_INVOICE_CREATE_CAPABILITY],
  credentialVariable: ZOHO_CREDENTIAL_VARIABLE,
  // Not configured without the organization id: the capabilities are then not served at all.
  create: (context) => {
    const organizationId = context.env[ZOHO_ORGANIZATION_VARIABLE];
    if (organizationId === undefined || organizationId === "") return undefined;
    return createZohoConnector({ organizationId, ...fetchOption(context) });
  },
};
