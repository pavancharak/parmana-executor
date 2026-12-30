import { readFileSync } from "node:fs";

import { Pool } from "pg";

import { ConfigError, loadServiceConfig } from "./config.js";
import { createGenericConnector } from "./connector.js";
import { buildVendorRouter } from "./vendors/index.js";
import { createExecutionService } from "./execution-service.js";
import { PostgresReleaseLedger } from "./release-ledger.js";
import { PostgresKillSwitch } from "./kill-switch.js";
import { PostgresNonceStore } from "./postgres-nonce-store.js";
import { createSignalHandler } from "./vendors/razorpay/signal/service.js";
import { loadSignalConfig } from "./vendors/razorpay/signal/config.js";
import { parseConditionalRefundCap, razorpayRefundableConditionChecker } from "./vendors/razorpay/signal/refundable-condition-checker.js";

/**
 * Builds the execution service from environment variables. Used by the
 * long-running process (main.ts) and by the Vercel function (serverless.ts), so
 * both run the same code. Throws a ConfigError, naming the variable, if a
 * required setting is missing or invalid.
 */
export function buildService(env: NodeJS.ProcessEnv) {
  const config = loadServiceConfig(env, {
    readFile: (path) => readFileSync(path, "utf8"),
  });

  const router = buildVendorRouter(createGenericConnector(config.manifest), config.credentialVariable, { env });
  const signalConfig = loadSignalConfig(env);
  const signal = signalConfig !== undefined ? createSignalHandler(signalConfig) : undefined;
  // The release's payment.refundable condition is checked with the same read-only key the signal service
  // uses, and only when that service is configured. Without it, a release with that condition is refused.
  // The cap is required: a conditional refund is allowed only up to an amount the operator has chosen,
  // in minor units. Unset, or without the signal service, no conditional refund runs.
  const conditionalRefundCap = parseConditionalRefundCap(env.PARMANA_CONDITIONAL_REFUND_MAX_MINOR);
  const conditionCheckers =
    signalConfig !== undefined && conditionalRefundCap !== undefined
      ? [razorpayRefundableConditionChecker({ credential: signalConfig.credential, source: signalConfig.source ?? "razorpay", maxAmountMinor: conditionalRefundCap })]
      : [];
  const readCredential = (variable: string): string => {
    const value = env[variable];
    if (value === undefined || value === "") {
      throw new ConfigError(`${variable} is not set`);
    }
    return value;
  };
  const pool =
    config.nonceStore === "postgres" && config.databaseUrl !== undefined
      ? new Pool({ connectionString: config.databaseUrl, max: 2 })
      : undefined;
  const nonceStore = pool !== undefined ? new PostgresNonceStore(pool) : undefined;
  const releaseLedger = pool !== undefined ? new PostgresReleaseLedger(pool) : undefined;
  const killSwitch = pool !== undefined ? new PostgresKillSwitch(pool) : undefined;

  return {
    config,
    service: createExecutionService({
      bearerToken: config.bearerToken,
      releaseAudience: config.releaseAudience,
      releaseOnly: config.releaseOnly,
      publicKey: config.publicKey,
      connector: router.connector,
      signal,
      resolveCredential: () => readCredential(config.credentialVariable),
      credentialId: config.credentialVariable,
      resolveCredentialFor: (capability) => {
        const variable = router.credentialVariableFor(capability);
        if (variable === null) return { credentialId: "", value: "" };
        return { credentialId: variable, value: readCredential(variable) };
      },
      timeoutMs: config.timeoutMs,
      nonceStore,
      releaseLedger,
      conditionCheckers,
      killSwitch,
    }),
  };
}
