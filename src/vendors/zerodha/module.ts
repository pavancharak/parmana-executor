import type { VendorModule } from "../types.js";
import { createZerodhaPaperConnector, ZERODHA_PLACE_ORDER_CAPABILITY } from "./zerodha-connector.js";

export const zerodhaModule: VendorModule = {
  id: "zerodha",
  capabilities: [ZERODHA_PLACE_ORDER_CAPABILITY],
  // Paper mode: makes no network call and needs no credential.
  credentialVariable: null,
  create: () => createZerodhaPaperConnector(),
};
