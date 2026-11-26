import { sameCell, type Cell } from "@/shared/grid";
import type { Level, MissionPhase } from "@/shared/world";

export interface Objective {
  readonly phase: MissionPhase;
  readonly securedAt: number | null;
}

/**
 * Only cells the player actually sets foot on count. Riding the ferry past the
 * exit — even right by it — is not "coming ashore", so the core keeps its
 * pending-extraction state until the player truly steps onto the exit.
 */
export function markObjective(level: Level, current: Objective, ashore: readonly Cell[], caught: boolean, turn: number): Objective {
  if (caught) return { ...current, phase: "caught" };
  let next = current;
  for (const cell of ashore) {
    if (next.phase === "retrieve" && sameCell(cell, level.objective)) next = { phase: "extract", securedAt: turn };
    if (next.phase === "extract" && sameCell(cell, level.exit)) return { ...next, phase: "escaped" };
  }
  return next;
}

export const phaseLabels: Record<MissionPhase, string> = {
  retrieve: "目标待取得", extract: "前往撤离点", escaped: "撤离成功", caught: "行动中止"
};
