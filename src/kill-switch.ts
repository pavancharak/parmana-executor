import type { Pool } from "pg";

/**
 * Reads whether the operator kill switch is engaged. parmana-core records a trip and a reset,
 * through its maker-checker approval. This service only reads the state, on every release.
 */
export interface KillSwitch {
  isEngaged(): Promise<boolean>;
}

export const KILL_SWITCH_TABLE = "parmana_connect_kill_switch";

export const CREATE_KILL_SWITCH_SQL = `
  CREATE TABLE IF NOT EXISTS ${KILL_SWITCH_TABLE} (
    id integer PRIMARY KEY CHECK (id = 1),
    engaged boolean NOT NULL,
    changed_at timestamptz NOT NULL,
    changed_by text NOT NULL,
    reason text NOT NULL
  )`;

/** Reads the one row. No row means no trip has been recorded, so the switch is not engaged. */
export class PostgresKillSwitch implements KillSwitch {
  constructor(private readonly pool: Pool) {}

  async isEngaged(): Promise<boolean> {
    const result = await this.pool.query(`SELECT engaged FROM ${KILL_SWITCH_TABLE} WHERE id = 1`);
    const row = result.rows[0] as { engaged?: unknown } | undefined;
    return row !== undefined && row.engaged === true;
  }
}

/** One process only. For tests and the memory store. */
export class MemoryKillSwitch implements KillSwitch {
  constructor(private engaged = false) {}

  async isEngaged(): Promise<boolean> {
    return this.engaged;
  }

  engage(): void {
    this.engaged = true;
  }

  release(): void {
    this.engaged = false;
  }
}

/** Fail closed: a state that cannot be read counts as engaged. */
export async function isKillSwitchEngaged(killSwitch: KillSwitch): Promise<boolean> {
  try {
    return await killSwitch.isEngaged();
  } catch {
    return true;
  }
}
