import { sameCell, type Cell } from "@/shared/grid";
import type { Command, GuardPerception, RunEvent } from "@/shared/world";
import { archive } from "@/features/map";
import { createActor, resolveCommand, stances, type Actor, type Movement } from "@/features/player";
import { advanceGuards, createGuards, respondToClues, type Guard } from "@/features/patrol";
import { createFerry, exitStop, ferryStop, transitFerry, type Ferry } from "@/features/ferry/model/ferry";
import { measure } from "@/features/alert";
import { describeTurn, initialEvent, markObjective, type Objective } from "@/features/mission";

export interface Session {
  readonly turn: number;
  readonly actor: Actor;
  readonly guards: readonly Guard[];
  readonly ferry: Ferry;
  readonly readings: readonly GuardPerception[];
  readonly objective: Objective;
  readonly log: readonly RunEvent[];
}

export interface TurnOutcome {
  readonly session: Session;
  readonly plan: Movement;
  /** True when a guard and the player reached for the same far-shore cell at once. */
  readonly contested: boolean;
}

export function startSession(): Session {
  return {
    turn: 0,
    actor: createActor(archive.start),
    guards: createGuards(archive),
    ferry: createFerry(archive.ferry),
    readings: [],
    objective: { phase: "retrieve", securedAt: null },
    log: [initialEvent]
  };
}

export function applyCommand(session: Session, command: Command): Session {
  if (session.objective.phase === "escaped" || session.objective.phase === "caught") return session;
  return resolveTurn(session, command)?.session ?? session;
}

export function resolveTurn(session: Session, command: Command): TurnOutcome | null {
  const movement = resolveCommand(archive, session.actor, command, session.guards.map((guard) => guard.cell), session.ferry);
  if (!movement) return null;

  const turn = session.turn + 1;
  const stopBefore = ferryStop(session.ferry);

  // The player's move decides who rides the platform into its glide.
  let rider = session.ferry.rider;
  if (movement.ferry.type === "board") rider = { kind: "player" };
  else if (movement.ferry.type === "alight" && movement.ferry.timing === "start") rider = null;

  // The platform glides to the next stop, carrying its rider.
  let ferry = transitFerry({ ...session.ferry, rider });
  const dock = ferryStop(ferry);
  let actor = movement.actor;
  let guards = session.guards.map((guard) =>
    ferry.rider?.kind === "guard" && ferry.rider.id === guard.route.id ? { ...guard, cell: dock } : guard);

  // Guards move: riders may step off at the dock, others may board there.
  const advance = advanceGuards(archive, guards, ferry, movement.pendingLanding);
  guards = advance.guards;
  ferry = advance.ferry;

  // Settle a far-shore landing contested by a guard: both keep their last legal cells.
  let { crossed, ashore, footsteps } = movement;
  const contested = movement.pendingLanding !== null && advance.contestedLanding;
  if (movement.pendingLanding) {
    if (contested) {
      actor = { ...actor, cell: dock };
      ferry = { ...ferry, rider: { kind: "player" } };
      crossed = [stopBefore, dock];
      ashore = [];
      footsteps = [];
    } else {
      ferry = { ...ferry, rider: null };
    }
  }

  const contactBefore = session.guards.some((guard) => sameCell(guard.cell, actor.cell));
  const sensors = guards.map((guard) => ({ id: guard.route.id, cell: guard.cell, facing: guard.facing }));
  const trace = crossed.length ? crossed : [actor.cell];
  const readings = measure(archive, sensors, trace, footsteps, session.readings, stances[actor.stance].sightGain);
  guards = respondToClues(archive, guards, readings);
  const caught = contactBefore || guards.some((guard) => sameCell(guard.cell, actor.cell))
    || readings.some((reading) => reading.points >= 100);
  const objective = markObjective(archive, session.objective, ashore, caught, turn);
  const identified = guards.filter((guard, index) => guard.mode === "investigate" && advance.guards[index].mode !== guard.mode)
    .map((guard) => guard.route.id);
  const events = describeTurn({ turn, before: session.objective, after: objective, observations: readings, identified });
  const log = [...session.log, ...ferryEvents(session, movement, ferry, contested, objective, turn, crossed), ...events].slice(-24);
  return { session: { turn, actor, guards, ferry, readings, objective, log }, plan: movement, contested };
}

function ferryEvents(session: Session, movement: Movement, ferry: Ferry, contested: boolean,
  objective: Objective, turn: number, crossed: readonly Cell[]): RunEvent[] {
  const events: RunEvent[] = [];
  const push = (tone: RunEvent["tone"], text: string) => events.push({ turn, tone, text });
  const effect = movement.ferry;
  if (effect.type === "board") push("neutral", "玩家登上渡台");
  if (effect.type === "alight") push("neutral", effect.noisy ? "玩家离渡上岸，金属地面作响" : "玩家离渡上岸");
  if (effect.type === "blocked") push("alert", "渡台已被占用，玩家未能登台");
  if (effect.type === "ride" && effect.stymied) push("alert", "靠岸受阻，玩家留在渡台");
  if (contested) push("alert", "与守卫同时抵岸，玩家留在渡台");
  const before = session.ferry.rider;
  const after = ferry.rider;
  if (before?.kind === "guard" && (after?.kind !== "guard" || after.id !== before.id)) push("neutral", `守卫 ${before.id} 离渡上岸`);
  if (after?.kind === "guard" && (before?.kind !== "guard" || before.id !== after.id)) push("neutral", `守卫 ${after.id} 登上渡台`);
  // The core riding past the exit without a true landing keeps its pending state.
  const brush = exitStop(archive);
  if (brush && objective.phase === "extract" && crossed.some((cell) => sameCell(cell, brush)))
    push("objective", "核心随渡台擦过撤离点，仍未登岸");
  return events;
}
