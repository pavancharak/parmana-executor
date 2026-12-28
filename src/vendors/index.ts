import type { GenericConnector } from "../connector.js";
import { createRazorpayConnector, PAYMENTS_REFUND_CAPABILITY } from "./razorpay/razorpay-connector.js";

/**
 * Vendor modules are code for actions a manifest cannot express. Each one serves
 * the capabilities listed here, and the router sends a request for any of them
 * to the module instead of the manifest connector.
 *
 * Live keys are refused: the Razorpay module is built with allowLiveKeys false.
 * Enabling live use is a separate decision, per vendor, in the design record.
 */
export function withVendorModules(
  manifestConnector: GenericConnector,
  options: { readonly fetch?: typeof fetch } = {},
): GenericConnector {
  const modules = new Map<string, GenericConnector>([
    [PAYMENTS_REFUND_CAPABILITY, createRazorpayConnector({ allowLiveKeys: false, ...(options.fetch ? { fetch: options.fetch } : {}) })],
  ]);

  for (const capability of modules.keys()) {
    if (manifestConnector.capabilities.includes(capability)) {
      throw new Error(`capability ${capability} is served by both the manifest and a vendor module`);
    }
  }

  return {
    system: manifestConnector.system,
    capabilities: Object.freeze([...manifestConnector.capabilities, ...modules.keys()]),
    execute(request, context) {
      const module = modules.get(request.capability);
      return (module ?? manifestConnector).execute(request, context);
    },
  };
}
