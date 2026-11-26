import { addCell, cellLabel, directions, sameCell, type Cell, type Direction } from "@/shared/grid";
import type { Command } from "@/shared/world";
import { ferryNext, ferryStop } from "@/features/ferry/model/ferry";
import { resolveTurn, type Session } from "./session";

export type PreviewKind = "board" | "ride" | "alight" | "walk" | "wait" | "blocked" | "invalid";

export interface ActionPreview {
  readonly command: Command;
  readonly key: string;
  readonly kind: PreviewKind;
  readonly ferryRelated: boolean;
  /** 端点可达 — the action completes and the player arrives. */
  readonly reachable: boolean;
  /** 途中会相撞 — the attempt collapses into a contest or a capture. */
  readonly collides: boolean;
  readonly noisy: boolean;
  readonly destination: Cell | null;
  readonly label: string;
}

const arrows: Record<Direction, string> = { north: "↑", east: "→", south: "↓", west: "←" };

function previewCommand(session: Session, command: Command, key: string): ActionPreview {
  const base = { command, key, ferryRelated: false, noisy: false, destination: null as Cell | null };
  const outcome = resolveTurn(session, command);
  if (!outcome) return { ...base, kind: "invalid", reachable: false, collides: false, label: "不可行" };
  const { plan, contested, session: result } = outcome;
  const caught = result.objective.phase === "caught";
  const destination = result.actor.cell;
  const effect = plan.ferry;
  const collides = caught || contested || effect.type === "blocked" || (effect.type === "ride" && effect.stymied);
  const where = cellLabel(destination);

  if (effect.type === "board")
    return { ...base, kind: "board", ferryRelated: true, reachable: true, collides: false, destination, label: `登渡 · 乘至 ${where}` };
  if (effect.type === "ride")
    return effect.stymied
      ? { ...base, kind: "ride", ferryRelated: true, reachable: false, collides: true, destination, label: "靠岸受阻 · 留在渡台" }
      : { ...base, kind: "ride", ferryRelated: true, reachable: true, collides: false, destination, label: `随台滑行 · 至 ${where}` };
  if (effect.type === "alight") {
    const noisy = effect.noisy;
    if (contested) return { ...base, kind: "alight", ferryRelated: true, reachable: false, collides: true, noisy, destination, label: "抵岸相撞 · 留在渡台" };
    if (caught) return { ...base, kind: "alight", ferryRelated: true, reachable: false, collides: true, noisy, destination, label: `离渡 → ${where} · 会被截获` };
    return { ...base, kind: "alight", ferryRelated: true, reachable: true, collides: false, noisy, destination,
      label: noisy ? `离渡 → ${where} · 金属作响` : `离渡 → ${where}` };
  }
  if (effect.type === "blocked")
    return { ...base, kind: "blocked", ferryRelated: true, reachable: false, collides: true, destination, label: "渡台被占用 · 登台相撞" };
  if (command.type === "wait")
    return { ...base, kind: "wait", reachable: !caught, collides: caught, destination, label: caught ? "等待 · 会被截获" : "等待" };
  return caught
    ? { ...base, kind: "walk", reachable: false, collides: true, destination, label: `步行 → ${where} · 会被截获` }
    : { ...base, kind: "walk", reachable: true, collides: false, destination, label: `步行 → ${where}` };
}

export interface FerryPreview {
  readonly stop: Cell;
  readonly next: Cell;
  readonly rider: "player" | "guard" | null;
  readonly guardId: string | null;
  readonly engaged: boolean;
  readonly actions: readonly ActionPreview[];
}

export function previewFerry(session: Session): FerryPreview {
  const stop = ferryStop(session.ferry);
  const next = ferryNext(session.ferry);
  const rider = session.ferry.rider;
  const player = session.actor.cell;
  const riding = rider?.kind === "player";
  const adjacent = [stop, next].some((cell) =>
    Object.values(directions).some((direction) => sameCell(addCell(cell, direction), player)));
  const engaged = riding || adjacent;
  const commands: { command: Command; key: string }[] = [
    { command: { type: "move", direction: "north" }, key: arrows.north },
    { command: { type: "move", direction: "east" }, key: arrows.east },
    { command: { type: "move", direction: "south" }, key: arrows.south },
    { command: { type: "move", direction: "west" }, key: arrows.west },
    { command: { type: "wait" }, key: "等" }
  ];
  const actions = engaged ? commands.map(({ command, key }) => previewCommand(session, command, key)) : [];
  return {
    stop,
    next,
    rider: rider ? rider.kind : null,
    guardId: rider?.kind === "guard" ? rider.id : null,
    engaged,
    actions
  };
}
