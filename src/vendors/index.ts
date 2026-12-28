import type { GenericConnector } from "../connector.js";
import { VENDOR_MODULES } from "./registry.js";
import type { VendorModule } from "./types.js";

export interface VendorRouter {
  /** The connector the service runs: a vendor's connector for its capabilities, the manifest connector for the rest. */
  readonly connector: GenericConnector;
  /**
   * The environment variable that holds the credential for a capability, or null when the vendor
   * needs none or the capability is not served.
   */
  credentialVariableFor(capability: string): string | null;
}

export interface VendorRouterOptions {
  readonly fetch?: typeof fetch;
  /** Non-secret settings, such as a vendor's organization id. */
  readonly env?: NodeJS.ProcessEnv;
  /** The vendors to serve. Defaults to every module in the registry. */
  readonly modules?: readonly VendorModule[];
}

/**
 * Routes each capability to the vendor that serves it. A vendor that is not configured, or is
 * not in the list, serves nothing and its capabilities are refused as unknown. A vendor's removal
 * changes only its own capabilities.
 */
export function buildVendorRouter(
  manifestConnector: GenericConnector,
  manifestCredentialVariable: string,
  options: VendorRouterOptions = {},
): VendorRouter {
  const context = { ...(options.fetch ? { fetch: options.fetch } : {}), env: options.env ?? {} };
  const served = new Map<string, { connector: GenericConnector; credentialVariable: string | null }>();

  for (const module of options.modules ?? VENDOR_MODULES) {
    const connector = module.create(context);
    if (connector === undefined) continue;
    for (const capability of module.capabilities) {
      if (manifestConnector.capabilities.includes(capability) || served.has(capability)) {
        throw new Error(`capability ${capability} is served twice (vendor ${module.id})`);
      }
      served.set(capability, { connector, credentialVariable: module.credentialVariable });
    }
  }

  const connector: GenericConnector = {
    system: manifestConnector.system,
    capabilities: Object.freeze([...manifestConnector.capabilities, ...served.keys()]),
    execute(request, context) {
      return (served.get(request.capability)?.connector ?? manifestConnector).execute(request, context);
    },
  };

  return {
    connector,
    credentialVariableFor(capability: string): string | null {
      const vendor = served.get(capability);
      if (vendor !== undefined) return vendor.credentialVariable;
      if (manifestConnector.capabilities.includes(capability)) return manifestCredentialVariable;
      return null;
    },
  };
}
