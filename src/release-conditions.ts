/**
 * Business conditions on a signed release (parmana-core ADR-0013 §3, RFC-0023 phase 4).
 *
 * parmana-core attaches to a release the facts its decision rested on, each with the value its
 * source gave and the time until which it holds. The endpoint must confirm, in its own records and
 * before it acts, that each fact still holds. Three outcomes follow:
 *
 * - every condition holds: the release runs;
 * - a condition does not hold: nothing runs, and the endpoint answers success false with
 *   conditionsNotMet true, which is a known "did not act", not an unknown outcome;
 * - a condition cannot be checked (no checker for its signalKey, or the checker fails): nothing runs,
 *   and the release is refused without using up its businessTransactionId, so it may be sent again.
 *
 * A checker is registered per signalKey and source. It reads the vendor's records. It cannot make
 * the check and the action one transaction against most vendor APIs, so it must report that, and the
 * answer records the check as "check-then-act".
 */

export interface ReleaseCondition {
  readonly signalKey: string;
  readonly source: string;
  readonly claim: string;
  readonly subject: string;
  readonly value: unknown;
  readonly validUntil: string;
}

export type ConditionOutcome =
  | { readonly holds: true }
  | { readonly holds: false; readonly reason: string };

/** What the release says about the action, for a checker that needs it (the amount of a refund, for example). */
export interface ConditionContext {
  readonly parameters: Readonly<Record<string, unknown>>;
  readonly businessTransactionId: string;
  readonly action: string;
}

export interface ConditionChecker {
  /** The signalKey this checker answers for. */
  readonly signalKey: string;
  /** The source this checker answers for, as parmana-core names it in the condition. */
  readonly source: string;
  /** Reads the vendor's records and says whether the condition still holds. Throwing means "cannot check". */
  check(condition: ReleaseCondition, context: ConditionContext): Promise<ConditionOutcome>;
}

/** One condition as this endpoint checked it. Recorded in the answer, so the evidence is kept. */
export interface CheckedCondition {
  readonly signalKey: string;
  readonly source: string;
  readonly outcome: "holds" | "not-holding" | "not-checked";
  readonly reason?: string;
  readonly atomicity: "check-then-act";
}

export type ConditionEvaluation =
  | { readonly kind: "holds" }
  | { readonly kind: "not-met"; readonly conditions: readonly CheckedCondition[] }
  | { readonly kind: "unverifiable"; readonly conditions: readonly CheckedCondition[] };

/**
 * Checks every condition of a release. A release with no conditions holds. A condition that is
 * past its validUntil is not holding, without asking a checker. The first failure to check stops
 * the evaluation as unverifiable. A not-holding fact is a definite answer, so it is reported as
 * not-met, even when another condition could not be checked.
 */
export async function evaluateConditions(
  conditions: readonly ReleaseCondition[] | undefined,
  checkers: readonly ConditionChecker[],
  now: Date,
  context: ConditionContext,
): Promise<ConditionEvaluation> {
  if (conditions === undefined || conditions.length === 0) return { kind: "holds" };

  const checked: CheckedCondition[] = [];
  let unverifiable = false;

  for (const condition of conditions) {
    const validUntil = Date.parse(condition.validUntil);
    if (Number.isNaN(validUntil) || now.getTime() > validUntil) {
      checked.push({
        signalKey: condition.signalKey,
        source: condition.source,
        outcome: "not-holding",
        reason: "the fact's validUntil has passed",
        atomicity: "check-then-act",
      });
      continue;
    }

    const checker = checkers.find(
      (candidate) => candidate.signalKey === condition.signalKey && candidate.source === condition.source,
    );
    if (checker === undefined) {
      unverifiable = true;
      checked.push({
        signalKey: condition.signalKey,
        source: condition.source,
        outcome: "not-checked",
        reason: "no checker is registered for this signalKey and source",
        atomicity: "check-then-act",
      });
      continue;
    }

    try {
      const outcome = await checker.check(condition, context);
      checked.push(
        outcome.holds
          ? { signalKey: condition.signalKey, source: condition.source, outcome: "holds", atomicity: "check-then-act" }
          : { signalKey: condition.signalKey, source: condition.source, outcome: "not-holding", reason: outcome.reason, atomicity: "check-then-act" },
      );
    } catch {
      unverifiable = true;
      checked.push({
        signalKey: condition.signalKey,
        source: condition.source,
        outcome: "not-checked",
        reason: "the checker could not read the records",
        atomicity: "check-then-act",
      });
    }
  }

  if (checked.some((condition) => condition.outcome === "not-holding")) {
    return { kind: "not-met", conditions: checked };
  }
  if (unverifiable) return { kind: "unverifiable", conditions: checked };
  return { kind: "holds" };
}
