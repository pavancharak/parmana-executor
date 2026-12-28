import type { VendorModule } from "../types.js";
import { fetchOption } from "../types.js";
import { createRazorpayConnector, PAYMENTS_REFUND_CAPABILITY } from "./razorpay-connector.js";

/** The environment variable that holds the Razorpay credential, "<key id>:<key secret>". */
export const RAZORPAY_CREDENTIAL_VARIABLE = "RAZORPAY_AUTHORIZATION";

export const razorpayModule: VendorModule = {
  id: "razorpay",
  capabilities: [PAYMENTS_REFUND_CAPABILITY],
  credentialVariable: RAZORPAY_CREDENTIAL_VARIABLE,
  // Live keys are refused: allowLiveKeys stays false until live use is approved for this vendor.
  create: (context) => createRazorpayConnector({ allowLiveKeys: false, ...fetchOption(context) }),
};
