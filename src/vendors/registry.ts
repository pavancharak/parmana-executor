import type { VendorModule } from "./types.js";
import { razorpayModule } from "./razorpay/module.js";
import { zerodhaModule } from "./zerodha/module.js";
import { hubspotModule } from "./hubspot/module.js";
import { paytmModule } from "./paytm/module.js";
import { slackModule } from "./slack/module.js";
import { zohoModule } from "./zoho/module.js";
import { githubModule } from "./github/module.js";

/**
 * Every vendor the service can run. To remove a vendor: delete its folder and its line here.
 * Nothing else changes, and the other vendors are unaffected.
 */
export const VENDOR_MODULES: readonly VendorModule[] = [
  razorpayModule,
  zerodhaModule,
  hubspotModule,
  paytmModule,
  slackModule,
  zohoModule,
  githubModule,
];
