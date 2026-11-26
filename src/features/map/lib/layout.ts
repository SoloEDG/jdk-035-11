import { addCell, cellKey, directions, type Cell } from "@/shared/grid";
import type { Level } from "@/shared/world";
import { terrainRules } from "../model/terrain";

export function terrainAt(level: Level, cell: Cell) {
  if (cell.x < 0 || cell.y < 0 || cell.x >= level.columns || cell.y >= level.rows) return "wall";
  return level.tiles[cell.y * level.columns + cell.x] ?? "wall";
}

export function isWalkable(level: Level, cell: Cell) {
  return terrainRules[terrainAt(level, cell)].passable;
}

export function neighbors(level: Level, cell: Cell) {
  return Object.values(directions)
    .map((direction) => addCell(cell, direction))
    .filter((candidate) => isWalkable(level, candidate));
}

/**
 * Connected components of walkable cells (4-directional). Water and the ferry
 * track are not walkable, so isolated pockets (such as the exit shore) get
 * their own component id. Guards use this to tell whether a destination can be
 * reached from a ferry stop on foot, without riding the platform.
 */
export function landComponents(level: Level) {
  const componentOf = new Map<string, number>();
  let next = 0;
  for (let y = 0; y < level.rows; y++) {
    for (let x = 0; x < level.columns; x++) {
      const start = { x, y };
      if (!isWalkable(level, start) || componentOf.has(cellKey(start))) continue;
      const id = next++;
      const queue: Cell[] = [start];
      componentOf.set(cellKey(start), id);
      for (let i = 0; i < queue.length; i++) {
        for (const neighbor of neighbors(level, queue[i])) {
          const key = cellKey(neighbor);
          if (componentOf.has(key)) continue;
          componentOf.set(key, id);
          queue.push(neighbor);
        }
      }
    }
  }
  return componentOf;
}
