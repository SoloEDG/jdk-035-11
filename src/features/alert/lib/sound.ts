import { addCell, cellKey, directions, type Cell } from "@/shared/grid";
import type { Footstep, Level } from "@/shared/world";
import { terrainAt, terrainRules } from "@/features/map";

export function soundField(level: Level, origin: Footstep) {
  const best = new Map<string, number>([[cellKey(origin.cell), origin.volume]]);
  const queue: Cell[] = [origin.cell];
  for (let i = 0; i < queue.length; i++) {
    const cell = queue[i];
    const volume = best.get(cellKey(cell)) ?? 0;
    for (const direction of Object.values(directions)) {
      const neighbor = addCell(cell, direction);
      const dampening = terrainRules[terrainAt(level, neighbor)].dampening;
      if (!Number.isFinite(dampening)) continue;
      const nextVolume = volume - dampening;
      const key = cellKey(neighbor);
      if (nextVolume <= (best.get(key) ?? 0)) continue;
      best.set(key, nextVolume);
      queue.push(neighbor);
    }
  }
  return best;
}
