// Clearance rules. Each rule is a small pure function so it can be tested on its own.
import type { Item, Plan, Vec } from './types';
import { IN } from './units';
import {
  itemPieces,
  openingGeom,
  piecesClosest,
  piecesOverlap,
  wallPoly,
  localToWorld,
  type Poly,
} from './geometry';
import { isCompanion, isFloorLayer, onSurface } from './catalog';

export const WALKWAY_MIN = 30 * IN;
/** Gaps narrower than this are treated as "pushed together", not as a walkway. */
export const TUCKED_MAX = 12 * IN;
export const TREE_HEAT_MIN = 36 * IN;
export const CHAIR_PULLOUT = 12 * IN;
const TREE_TOPPER = 4 * IN;
const AGAINST_WALL = 3 * IN;

export type WarningKind = 'overlap' | 'door' | 'walkway' | 'chair' | 'heat' | 'ceiling';

export interface PlanWarning {
  id: string;
  kind: WarningKind;
  itemIds: string[];
  message: string;
  /** Line to draw (walkway gap, heat distance). */
  line?: [Vec, Vec];
  /** Area to shade (door swing, chair pull-out). */
  area?: Poly;
  value?: number;
}

const blocks = (it: Item) => !isFloorLayer(it);
const sameGroup = (a: Item, b: Item) => !!a.groupId && a.groupId === b.groupId;

export function overlapWarnings(items: Item[]): PlanWarning[] {
  const out: PlanWarning[] = [];
  const list = items.filter(blocks);
  const pieces = list.map((it) => itemPieces(it));
  for (let i = 0; i < list.length; i++) {
    for (let j = i + 1; j < list.length; j++) {
      const a = list[i];
      const b = list[j];
      if (sameGroup(a, b)) continue; // chairs tuck under their own table
      if (a.fixed && b.fixed) continue; // built-ins are allowed to nest
      if (onSurface(a, b)) continue; // a sink or cooktop sits on an island or counter
      if (piecesOverlap(pieces[i], pieces[j], 1)) {
        out.push({ id: `overlap:${a.id}:${b.id}`, kind: 'overlap', itemIds: [a.id, b.id], message: `${a.name} overlaps ${b.name}` });
      }
    }
  }
  return out;
}

export function wallOverlapWarnings(plan: Plan, items: Item[]): PlanWarning[] {
  const out: PlanWarning[] = [];
  const walls = plan.walls.map((w) => wallPoly(plan, w, false)).filter(Boolean) as Poly[];
  for (const it of items.filter(blocks)) {
    const pcs = itemPieces(it);
    if (walls.some((w) => piecesOverlap(pcs, [w], 1))) {
      out.push({ id: `wall:${it.id}`, kind: 'overlap', itemIds: [it.id], message: `${it.name} goes through a wall` });
    }
  }
  return out;
}

export function doorWarnings(plan: Plan, items: Item[]): PlanWarning[] {
  const out: PlanWarning[] = [];
  for (const o of plan.openings) {
    if (o.kind !== 'door') continue;
    const g = openingGeom(plan, o);
    if (!g?.swing) continue;
    // the swing polygon is a fan (convex), so SAT works
    const hit = items.filter((it) => blocks(it) && piecesOverlap(itemPieces(it), [g.swing!], 1));
    for (const it of hit) {
      out.push({
        id: `door:${o.id}:${it.id}`,
        kind: 'door',
        itemIds: [it.id],
        message: `${it.name} blocks the ${o.label ?? 'door'} swing`,
        area: g.swing,
      });
    }
  }
  return out;
}

/** Gaps between 12 and 30 in between big pieces, or between a big piece and a wall. */
export function walkwayWarnings(plan: Plan, items: Item[]): PlanWarning[] {
  const out: PlanWarning[] = [];
  const list = items.filter((it) => blocks(it) && !isCompanion(it));
  const pcs = list.map((it) => itemPieces(it));
  const wallPolys = plan.walls.map((w) => ({ id: w.id, poly: wallPoly(plan, w, false) })).filter((w) => w.poly) as { id: string; poly: Poly }[];
  // Which walls each item is pushed against. Two pieces along the same wall, or a piece in a corner,
  // leave a gap that isn't a walkway, so those are skipped.
  const against = pcs.map((p) => new Set(wallPolys.filter((w) => piecesClosest(p, [w.poly]).d < AGAINST_WALL).map((w) => w.id)));
  const check = (r: { p: Vec; q: Vec; d: number }, ids: string[], label: string, id: string) => {
    if (r.d > TUCKED_MAX && r.d < WALKWAY_MIN) {
      out.push({ id, kind: 'walkway', itemIds: ids, message: label, line: [r.p, r.q], value: r.d });
    }
  };
  for (let i = 0; i < list.length; i++) {
    for (let j = i + 1; j < list.length; j++) {
      const a = list[i];
      const b = list[j];
      if (sameGroup(a, b)) continue;
      if (a.fixed && b.fixed) continue; // nothing you can move
      if ([...against[i]].some((id) => against[j].has(id))) continue;
      const r = piecesClosest(pcs[i], pcs[j]);
      check(r, [a.id, b.id], `Tight walkway between ${a.name} and ${b.name}`, `walk:${a.id}:${b.id}`);
    }
  }
  for (let i = 0; i < list.length; i++) {
    if (list[i].fixed || against[i].size > 0) continue;
    // report only the nearest wall per item
    let best: { p: Vec; q: Vec; d: number; id: string } | null = null;
    for (const w of wallPolys) {
      const r = piecesClosest(pcs[i], [w.poly]);
      if (!best || r.d < best.d) best = { ...r, id: w.id };
    }
    if (best) check(best, [list[i].id], `Tight walkway between ${list[i].name} and the wall`, `walkw:${list[i].id}:${best.id}`);
  }
  return out;
}

/** A dining chair needs about 12 in behind it to pull out. */
export function chairWarnings(plan: Plan, items: Item[]): PlanWarning[] {
  const out: PlanWarning[] = [];
  const walls = plan.walls.map((w) => wallPoly(plan, w, false)).filter(Boolean) as Poly[];
  for (const c of items) {
    if (c.kind !== 'dining-chair' || !c.groupId) continue;
    const zoneLocal = [
      { x: -c.w / 2, y: c.d / 2 },
      { x: c.w / 2, y: c.d / 2 },
      { x: c.w / 2, y: c.d / 2 + CHAIR_PULLOUT },
      { x: -c.w / 2, y: c.d / 2 + CHAIR_PULLOUT },
    ];
    const zone = zoneLocal.map((p) => localToWorld(c, p));
    const others = items.filter((o) => o.id !== c.id && blocks(o) && !sameGroup(o, c));
    const blocked = walls.some((w) => piecesOverlap([zone], [w], 1)) || others.some((o) => piecesOverlap([zone], itemPieces(o), 1));
    if (blocked) {
      out.push({ id: `chair:${c.id}`, kind: 'chair', itemIds: [c.id], message: `No room to pull out a ${c.name.toLowerCase()}`, area: zone });
    }
  }
  return out;
}

export function treeWarnings(plan: Plan, items: Item[]): PlanWarning[] {
  const out: PlanWarning[] = [];
  const trees = items.filter((i) => i.category === 'tree');
  const heat = items.filter((i) => i.heat);
  for (const t of trees) {
    const tp = itemPieces(t);
    for (const h of heat) {
      const r = piecesClosest(tp, itemPieces(h));
      if (r.d < TREE_HEAT_MIN) {
        out.push({
          id: `heat:${t.id}:${h.id}`,
          kind: 'heat',
          itemIds: [t.id, h.id],
          message: `${t.name} is within 3 ft of the ${h.name.toLowerCase()}`,
          line: [r.p, r.q],
          value: r.d,
        });
      }
    }
    if (t.h + TREE_TOPPER > plan.ceilingHeight) {
      out.push({ id: `ceiling:${t.id}`, kind: 'ceiling', itemIds: [t.id], message: `${t.name} plus topper won't fit under the ceiling` });
    }
  }
  return out;
}

export function allWarnings(plan: Plan, items: Item[]): PlanWarning[] {
  return [
    ...overlapWarnings(items),
    ...wallOverlapWarnings(plan, items),
    ...doorWarnings(plan, items),
    ...treeWarnings(plan, items),
    ...chairWarnings(plan, items),
    ...walkwayWarnings(plan, items),
  ];
}
