import { addCell, directions, facingBetween, sameCell, type Cell, type Direction } from "@/shared/grid";
import type { Command, Footstep, Level, Stance } from "@/shared/world";
import { isWalkable, terrainAt, terrainRules } from "@/features/map";
import { ferryNext, ferryStop, isTrackCell, type Ferry } from "@/features/ferry/model/ferry";
import { stances } from "./stances";

export interface Actor {
  readonly cell: Cell;
  readonly facing: Direction;
  readonly stance: Stance;
}

/** How the player's action interacts with the ferry this round. */
export type FerryMove =
  | { readonly type: "none" }
  | { readonly type: "board" }
  | { readonly type: "ride"; readonly stymied: boolean }
  | { readonly type: "alight"; readonly timing: "start" | "end"; readonly noisy: boolean }
  | { readonly type: "blocked" };

export interface Movement {
  readonly actor: Actor;
  /** Every cell the player occupies this round (used for guard vision). */
  readonly crossed: readonly Cell[];
  /** Cells the player actually sets foot on (used for the objective: boarding a ferry is not "ashore"). */
  readonly ashore: readonly Cell[];
  readonly footsteps: readonly Footstep[];
  readonly ferry: FerryMove;
  /** Far-shore landing that is only settled once guards have moved (contest possible). */
  readonly pendingLanding: Cell | null;
}

export function createActor(start: Cell): Actor {
  return { cell: start, facing: "east", stance: "crouch" };
}

function rideMovement(actor: Actor, ferry: Ferry, stymied: boolean): Movement {
  const stop = ferryStop(ferry);
  const next = ferryNext(ferry);
  return {
    actor: { ...actor, cell: next, facing: facingBetween(stop, next) },
    crossed: [stop, next],
    ashore: [],
    footsteps: [],
    ferry: { type: "ride", stymied },
    pendingLanding: null
  };
}

function alightMovement(level: Level, actor: Actor, ferry: Ferry, landing: Cell, direction: Direction,
  timing: "start" | "end", occupied: readonly Cell[]): Movement {
  // Contesting a cell a guard already holds fails: the player stays on the platform.
  if (occupied.some((position) => sameCell(position, landing))) return rideMovement(actor, ferry, true);
  const noise = terrainRules[terrainAt(level, landing)].noise;
  // Stepping off the platform is no ground footstep — only landing back on metal rings out.
  const footsteps: Footstep[] = noise > 0 ? [{ cell: landing, volume: noise }] : [];
  const crossed = timing === "start"
    ? [ferryStop(ferry), landing]
    : [ferryStop(ferry), ferryNext(ferry), landing];
  return {
    actor: { ...actor, cell: landing, facing: direction },
    crossed,
    ashore: [landing],
    footsteps,
    ferry: { type: "alight", timing, noisy: noise > 0 },
    pendingLanding: timing === "end" ? landing : null
  };
}

/** The player is riding the platform: step off at either shore, or keep riding. */
function leaveOrRide(level: Level, actor: Actor, direction: Direction, occupied: readonly Cell[], ferry: Ferry): Movement | null {
  const stop = ferryStop(ferry);
  const next = ferryNext(ferry);
  if (direction === facingBetween(stop, next)) return rideMovement(actor, ferry, false);
  const atStart = addCell(stop, directions[direction]);
  if (isWalkable(level, atStart) && !isTrackCell(level, atStart))
    return alightMovement(level, actor, ferry, atStart, direction, "start", occupied);
  const atEnd = addCell(next, directions[direction]);
  if (isWalkable(level, atEnd) && !isTrackCell(level, atEnd))
    return alightMovement(level, actor, ferry, atEnd, direction, "end", occupied);
  return null;
}

/** The player is on foot: walk, or step onto the platform at its stop or as it comes in. */
function walkOrBoard(level: Level, actor: Actor, command: Command & { type: "move" },
  occupied: readonly Cell[], ferry: Ferry): Movement | null {
  const stance = stances[actor.stance];
  const stop = ferryStop(ferry);
  const next = ferryNext(ferry);
  const crossed: Cell[] = [];
  const ashore: Cell[] = [];
  const footsteps: Footstep[] = [];
  let cell = actor.cell;
  for (let step = 0; step < stance.stride; step++) {
    const target = addCell(cell, directions[command.direction]);
    if (isTrackCell(level, target)) {
      // Only the docked stop (board at the endpoint) or the stop the ferry is
      // gliding to (hop on halfway) may be stepped onto; anything else is open water.
      if (!sameCell(target, stop) && !sameCell(target, next)) break;
      if (ferry.rider) {
        // The platform is already taken: the boarding attempt fails but the round is spent.
        return { actor: { ...actor, cell, facing: command.direction }, crossed, ashore, footsteps,
          ferry: { type: "blocked" }, pendingLanding: null };
      }
      crossed.push(target);
      if (sameCell(target, stop)) crossed.push(next);
      return { actor: { ...actor, cell: next, facing: command.direction }, crossed, ashore, footsteps,
        ferry: { type: "board" }, pendingLanding: null };
    }
    if (!isWalkable(level, target)) break;
    cell = target;
    crossed.push(cell);
    ashore.push(cell);
    const volume = Math.max(0, stance.volume + terrainRules[terrainAt(level, cell)].noise);
    if (volume > 0) footsteps.push({ cell, volume });
    if (occupied.some((position) => sameCell(position, cell))) break;
  }
  if (!crossed.length) return null;
  return { actor: { ...actor, cell, facing: command.direction }, crossed, ashore, footsteps,
    ferry: { type: "none" }, pendingLanding: null };
}

export function resolveCommand(level: Level, actor: Actor, command: Command,
  occupied: readonly Cell[], ferry: Ferry): Movement | null {
  const riding = ferry.rider?.kind === "player";
  if (command.type === "wait") {
    if (riding) return rideMovement(actor, ferry, false);
    return { actor, crossed: [], ashore: [], footsteps: [], ferry: { type: "none" }, pendingLanding: null };
  }
  if (riding) return leaveOrRide(level, actor, command.direction, occupied, ferry);
  return walkOrBoard(level, actor, command, occupied, ferry);
}
