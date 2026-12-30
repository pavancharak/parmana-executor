import type { GenericConnector } from "../connector.js";

/** Settings a vendor may read when it is built. Secrets are never here: they are resolved per call. */
export interface VendorContext {
  readonly fetch?: typeof fetch;
  readonly env: NodeJS.ProcessEnv;
}

/**
 * One vendor, described in its own folder. The router uses only this shape, so a vendor can be
 * removed by deleting its folder and its line in registry.ts. No other vendor is affected.
 */
export interface VendorModule {
  /** Name used in error messages. Unique across modules. */
  readonly id: string;
  /** Every capability this vendor serves. No two modules may serve the same capability. */
  readonly capabilities: readonly string[];
  /** The environment variable that holds this vendor's credential, or null when it needs none. */
  readonly credentialVariable: string | null;
  /** Builds the connector, or returns undefined when the vendor is not configured. */
  create(context: VendorContext): GenericConnector | undefined;
}

/** Passes the test fetch through only when one was given. */
export function fetchOption(context: VendorContext): { fetch?: typeof fetch } {
  return context.fetch ? { fetch: context.fetch } : {};
}
