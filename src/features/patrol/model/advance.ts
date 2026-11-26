import { cellKey, facingBetween, sameCell, type Cell, type Direction } from "@/shared/grid";
import type { GuardPerception, Level } from "@/shared/world";
import { isWalkable } from "@/features/map";
import { banksOf, bestLanding, ferryStop, isTrackCell, type Ferry } from "@/features/ferry/model/ferry";
import type { Guard } from "./guards";
import { nextStep } from "../lib/path";

const sweep: readonly Direction[] = ["north", "east", "south", "west"];

function destinationOf(guard: Guard): Cell {
  return (guard.mode === "investigate" ? guard.target : guard.route.points[guard.nextPoint]) ?? guard.cell;
}

function arrive(level: Level, guard: Guard, cell: Cell): Guard {
  const facing = sameCell(guard.cell, cell) ? guard.facing : facingBetween(guard.cell, cell);
  const investigating = guard.mode === "investigate";
  const patrolling = guard.mode === "patrol";
  if (!sameCell(cell, destinationOf(guard))) return { ...guard, cell, facing };
  if (investigating) return { ...guard, cell, facing, mode: "search", searchLeft: 2 };
  return { ...guard, cell, facing, mode: "patrol", nextPoint: (guard.nextPoint + 1) % guard.route.points.length,
    target: patrolling ? guard.target : null };
}

/** A guard on foot moves one step; a docked, empty ferry may be boarded to cross. */
function advanceOne(level: Level, guard: Guard, occupied: Set<string>, ferry: Ferry): { guard: Guard; boarded: boolean } {
  if (guard.mode === "search") {
    const facing = sweep[(sweep.indexOf(guard.facing) + 1) % sweep.length];
    if (guard.searchLeft > 1) return { guard: { ...guard, facing, searchLeft: guard.searchLeft - 1 }, boarded: false };
    return { guard: { ...guard, mode: "return", facing, target: null, searchLeft: 0 }, boarded: false };
  }
  const cell = nextStep(level, guard.cell, destinationOf(guard), occupied);
  if (isTrackCell(level, cell)) {
    // The ferry only works as a bridge while docked here and unoccupied; otherwise
    // the guard waits at the shore rather than wading into the water.
    if (!sameCell(cell, ferryStop(ferry)) || ferry.rider) return { guard, boarded: false };
    return { guard: { ...guard, cell, facing: facingBetween(guard.cell, cell) }, boarded: true };
  }
  return { guard: arrive(level, guard, cell), boarded: false };
}

/** A riding guard steps off at the docked stop if their destination lies on that shore. */
function disembark(level: Level, guard: Guard, ferry: Ferry, blocked: readonly Cell[]): Guard {
  const landing = bestLanding(level, ferryStop(ferry), destinationOf(guard), blocked);
  if (!landing) return guard;
  return arrive(level, guard, landing);
}

export interface GuardAdvance {
  readonly guards: Guard[];
  readonly ferry: Ferry;
  /** True when a guard and the player reached for the same far-shore cell at once. */
  readonly contestedLanding: boolean;
}

export function advanceGuards(level: Level, guards: readonly Guard[], ferry: Ferry,
  pendingLanding: Cell | null): GuardAdvance {
  let current = ferry;
  let contestedLanding = false;
  const occupied = new Set(guards.map((guard) => cellKey(guard.cell)));
  const moved = guards.map((guard) => {
    occupied.delete(cellKey(guard.cell));
    let next: Guard;
    const riding = current.rider?.kind === "guard" && current.rider.id === guard.route.id;
    if (riding) {
      // Other guards block a landing cell; the player does not — stepping off onto
      // them is a catch, just like walking into them on the ground.
      const blocked = [...occupied].map((key) => {
        const [x, y] = key.split(",").map(Number);
        return { x, y };
      });
      const stepped = disembark(level, guard, current, blocked);
      if (!sameCell(stepped.cell, guard.cell)) current = { ...current, rider: null };
      next = stepped;
    } else {
      const advanced = advanceOne(level, guard, occupied, current);
      if (advanced.boarded) current = { ...current, rider: { kind: "guard", id: guard.route.id } };
      next = advanced.guard;
    }
    // Two parties reaching for the same cell at the same moment both keep their
    // last legal positions: the guard stays put and the player's landing fails.
    if (pendingLanding && !sameCell(guard.cell, pendingLanding) && sameCell(next.cell, pendingLanding)) {
      next = guard;
      contestedLanding = true;
    }
    occupied.add(cellKey(next.cell));
    return next;
  });
  return { guards: moved, ferry: current, contestedLanding };
}

export function respondToClues(level: Level, guards: readonly Guard[], readings: readonly GuardPerception[]): Guard[] {
  return guards.map((guard) => {
    const clue = readings.find((reading) => reading.id === guard.route.id)?.clue;
    if (!clue || (guard.mode === "search" && sameCell(guard.cell, clue.cell))) return guard;
    // A sighting on the water cannot be reached directly; head for the nearest shore.
    const target = isWalkable(level, clue.cell) ? clue.cell : nearestBank(level, clue.cell, guard.cell);
    if (!target) return guard;
    return { ...guard, mode: "investigate", target, searchLeft: 0 };
  });
}

function nearestBank(level: Level, cell: Cell, from: Cell): Cell | null {
  const stop = level.ferry.track.find((track) => sameCell(track, cell));
  if (!stop) return null;
  const options = banksOf(level, stop);
  if (!options.length) return null;
  const distance = (candidate: Cell) => Math.abs(candidate.x - from.x) + Math.abs(candidate.y - from.y);
  return options.reduce((best, candidate) => (distance(candidate) < distance(best) ? candidate : best));
}
