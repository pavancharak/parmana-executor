import { describe, expect, it } from "vitest";

import { isKillSwitchEngaged, MemoryKillSwitch, PostgresKillSwitch } from "../src/kill-switch.js";

describe("kill switch state", () => {
  it("is not engaged until a trip is recorded, and clears on reset", async () => {
    const killSwitch = new MemoryKillSwitch();
    expect(await killSwitch.isEngaged()).toBe(false);
    killSwitch.engage();
    expect(await killSwitch.isEngaged()).toBe(true);
    killSwitch.release();
    expect(await killSwitch.isEngaged()).toBe(false);
  });

  it("counts an unreadable state as engaged", async () => {
    const broken = { isEngaged: async () => Promise.reject(new Error("database unreachable")) };
    expect(await isKillSwitchEngaged(broken)).toBe(true);
  });

  it("reads the engaged flag from Postgres, and treats a missing row as not engaged", async () => {
    const rows: Record<string, unknown>[][] = [[], [{ engaged: false }], [{ engaged: true }]];
    const pool = { query: async () => ({ rows: rows.shift() ?? [] }) };
    const killSwitch = new PostgresKillSwitch(pool as never);
    expect(await killSwitch.isEngaged()).toBe(false);
    expect(await killSwitch.isEngaged()).toBe(false);
    expect(await killSwitch.isEngaged()).toBe(true);
  });
});
