import type { VendorModule } from "../types.js";
import { fetchOption } from "../types.js";
import { createPaytmConnector, PAYTM_REFUND_CAPABILITY } from "./paytm-connector.js";

/** The environment variable that holds the Paytm merchant credential, "<merchant id>:<merchant key>". */
export const PAYTM_CREDENTIAL_VARIABLE = "PAYTM_MERCHANT_CREDENTIAL";

export const paytmModule: VendorModule = {
  id: "paytm",
  capabilities: [PAYTM_REFUND_CAPABILITY],
  credentialVariable: PAYTM_CREDENTIAL_VARIABLE,
  // Staging by default. The connector refuses production unless it is explicitly allowed.
  create: (context) => createPaytmConnector(fetchOption(context)),
};
