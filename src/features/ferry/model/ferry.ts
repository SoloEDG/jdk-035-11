import { addCell, cellKey, directions, sameCell, type Cell } from "@/shared/grid";
import type { FerryRider, FerryRoute, Level } from "@/shared/world";
import { isWalkable, landComponents } from "@/features/map/lib/layout";

/**
 * The ferry shuttles back and forth along its track at a steady pace: every
 * round it glides from the stop where it is docked at the start of the round
 * (`index`) to the next track cell, which it reaches by the end of the round.
 * It carries at most one character plus one object (the secured core).
 */
export interface Ferry {
  readonly route: FerryRoute;
  readonly index: number;
  readonly direction: 1 | -1;
  readonly rider: FerryRider | null;
}

export function createFerry(route: FerryRoute): Ferry {
  return { route, index: 0, direction: 1, rider: null };
}

/** Stop where the ferry is docked at the start of the round. */
export function ferryStop(ferry: Ferry): Cell {
  return ferry.route.track[ferry.index];
}

/** Stop the ferry glides to during the round, reached at the end of it. */
export function ferryNext(ferry: Ferry): Cell {
  return ferry.route.track[ferry.index + ferry.direction];
}

export function isTrackCell(level: Level, cell: Cell) {
  return level.ferry.track.some((stop) => sameCell(stop, cell));
}

/** Advance the ferry one track cell, reversing direction at either end. */
export function transitFerry(ferry: Ferry): Ferry {
  const index = ferry.index + ferry.direction;
  const direction = index <= 0 ? 1 : index >= ferry.route.track.length - 1 ? -1 : ferry.direction;
  return { ...ferry, index, direction };
}

/** Walkable shore cells next to a track stop (the places one can step on/off). */
export function banksOf(level: Level, stop: Cell) {
  return Object.values(directions)
    .map((direction) => addCell(stop, direction))
    .filter((cell) => isWalkable(level, cell) && !isTrackCell(level, cell));
}

/** The track stop that lies next to the exit, if any (where the ferry brushes past it). */
export function exitStop(level: Level): Cell | null {
  return level.ferry.track.find((stop) =>
    Object.values(directions).some((direction) => sameCell(addCell(stop, direction), level.exit))) ?? null;
}

/**
 * The shore cell a rider heading for `destination` should step onto when the
 * ferry docks at `stop`: a bank of that stop that lies in the destination's
 * land component (so the rest of the way can be walked). Returns null when the
 * destination cannot be reached from this stop without riding on.
 */
export function bestLanding(level: Level, stop: Cell, destination: Cell, blocked: readonly Cell[]): Cell | null {
  const components = landComponents(level);
  const targetComponent = components.get(cellKey(destination));
  if (targetComponent === undefined) return null;
  const taken = new Set(blocked.map(cellKey));
  const options = banksOf(level, stop)
    .filter((bank) => components.get(cellKey(bank)) === targetComponent && !taken.has(cellKey(bank)));
  if (!options.length) return null;
  const distance = (cell: Cell) => Math.abs(cell.x - destination.x) + Math.abs(cell.y - destination.y);
  return options.reduce((best, cell) => (distance(cell) < distance(best) ? cell : best));
}
