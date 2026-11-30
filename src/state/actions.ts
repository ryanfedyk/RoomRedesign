import type { Doc, Item, Opening, Plan, Vec } from '../model/types';
import { activeLayout, groupMembers, useStore } from './store';
import { itemFromEntry, type CatalogEntry } from '../model/catalog';
import { arrangeChairs, seatCapacity } from '../model/chairs';
import { uid } from '../model/id';
import {
  add,
  dist,
  itemPieces,
  localToWorld,
  mul,
  norm,
  normAngle,
  pointInPoly,
  projectOnWall,
  rot,
  sub,
  wallEnds,
  wallLength,
  bbox,
  piecesOverlap,
  planBounds,
  wallPoly,
  type Poly,
} from '../model/geometry';
import { IN, fmtArea } from '../model/units';

const S = () => useStore.getState();

export function viewCenter(): Vec {
  const { view } = S().ui;
  const el = document.querySelector('[data-plan-canvas]') as HTMLElement | null;
  const w = el?.clientWidth ?? 800;
  const h = el?.clientHeight ?? 600;
  return { x: view.x + w / 2 / view.scale, y: view.y + h / 2 / view.scale };
}

/** Find a clear spot near `at` (spiralling outwards) so new pieces don't land on top of others. */
export function freeSpot(item: Item, at: Vec): Vec {
  const doc = S().doc;
  const others = activeLayout(doc).items.filter((i) => i.category !== 'rug');
  const walls = doc.plan.walls.map((w) => wallPoly(doc.plan, w, false)).filter(Boolean) as Poly[];
  const b = planBounds(doc.plan);
  const fits = (p: Vec) => {
    const cand = { ...item, x: p.x, y: p.y };
    const pcs = itemPieces(cand, item.ring ?? 0);
    const bb = bbox(pcs.flat());
    if (bb.minX < b.minX || bb.maxX > b.maxX || bb.minY < b.minY || bb.maxY > b.maxY) return false;
    if (walls.some((w) => piecesOverlap(pcs, [w], 0.5))) return false;
    return !others.some((o) => piecesOverlap(pcs, itemPieces(o), 0.5));
  };
  const step = 6 * IN;
  if (fits(at)) return at;
  for (let r = 1; r < 60; r++) {
    const n = Math.max(8, Math.round(r * 6));
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2;
      const p = { x: at.x + Math.cos(a) * r * step, y: at.y + Math.sin(a) * r * step };
      if (fits(p)) return p;
    }
  }
  return at;
}

export function addFromCatalog(e: CatalogEntry) {
  // pieces you add yourself start unlocked so you can drag them into place (scanned built-ins stay locked)
  const proto = { ...itemFromEntry(e, viewCenter()), fixed: false };
  const item = { ...proto, ...freeSpot(proto, viewCenter()) };
  S().change((d) => {
    activeLayout(d).items.push(item);
  });
  S().setUI({ selection: { kind: 'item', id: item.id }, sheet: null, tool: 'select', ghost: null });
  S().toast(`Added ${item.name}. Drag it into place.`);
}

export function addCustom(spec: { name: string; shape: Item['shape']; w: number; d: number; h: number; arm?: number }) {
  const at = viewCenter();
  const item0: Item = {
    id: uid('it'),
    name: spec.name || 'Custom item',
    category: 'custom',
    kind: 'custom',
    shape: spec.shape,
    w: spec.w,
    d: spec.shape === 'circle' ? spec.w : spec.d,
    h: spec.h,
    arm: spec.arm,
    x: at.x,
    y: at.y,
    rotation: 0,
    fixed: false,
  };
  const item = { ...item0, ...freeSpot(item0, at) };
  S().change((d) => {
    activeLayout(d).items.push(item);
  });
  S().setUI({ selection: { kind: 'item', id: item.id }, sheet: null, tool: 'select' });
}

export function updateItem(id: string, patch: Partial<Item>) {
  S().change((d) => {
    const it = activeLayout(d).items.find((i) => i.id === id);
    if (it) Object.assign(it, patch);
  });
}

export function deleteItem(id: string, withGroup = false) {
  S().change((d) => {
    const lay = activeLayout(d);
    const ids = new Set(withGroup ? groupMembers(lay.items, id).map((i) => i.id) : [id]);
    lay.items = lay.items.filter((i) => !ids.has(i.id));
  });
  S().setUI({ selection: null, ghost: null });
}

export function duplicateItem(id: string) {
  const items = activeLayout(S().doc).items;
  const members = groupMembers(items, id);
  const off = 24 * IN;
  const gid = members.length > 1 ? uid('grp') : undefined;
  const copies = members.map((m) => ({ ...m, id: uid('it'), x: m.x + off, y: m.y + off, groupId: gid, fixed: false }));
  S().change((d) => {
    activeLayout(d).items.push(...copies);
  });
  const main = copies[members.findIndex((m) => m.id === id)];
  S().setUI({ selection: { kind: 'item', id: main.id } });
}

/** Rotate an item (and its group) around the group's centre. */
export function rotateBy(id: string, deg: number, live = false) {
  const fn = (d: Doc) => {
    const lay = activeLayout(d);
    const members = groupMembers(lay.items, id);
    if (members.length === 1) {
      members[0].rotation = normAngle(members[0].rotation + deg);
      return;
    }
    const c = groupCenter(members);
    for (const m of members) {
      const p = add(c, rot(sub(m, c), deg));
      m.x = p.x;
      m.y = p.y;
      m.rotation = normAngle(m.rotation + deg);
    }
  };
  if (live) S().live(fn);
  else S().change(fn);
}

export function groupCenter(members: Item[]): Vec {
  const anchor = members.find((m) => m.category === 'table') ?? members[0];
  return { x: anchor.x, y: anchor.y };
}

export function ungroup(id: string) {
  S().change((d) => {
    const lay = activeLayout(d);
    for (const m of groupMembers(lay.items, id)) delete m.groupId;
  });
}

/** Group a table with the chairs nearest to it. */
export function groupChairsWithTable(tableId: string) {
  S().change((d) => {
    const lay = activeLayout(d);
    const t = lay.items.find((i) => i.id === tableId);
    if (!t) return;
    const gid = t.groupId ?? uid('grp');
    t.groupId = gid;
    const reach = Math.max(t.w, t.d) / 2 + 30 * IN;
    for (const c of lay.items) {
      if (c.kind === 'dining-chair' && !c.groupId && dist(c, t) < reach) c.groupId = gid;
    }
  });
}

export function chairsOf(items: Item[], table: Item): Item[] {
  if (!table.groupId) return [];
  return items.filter((i) => i.groupId === table.groupId && i.id !== table.id && i.category === 'chair');
}

export function setChairCount(tableId: string, n: number) {
  S().change((d) => {
    const lay = activeLayout(d);
    const t = lay.items.find((i) => i.id === tableId);
    if (!t) return;
    if (!t.groupId) t.groupId = uid('grp');
    let chairs = chairsOf(lay.items, t);
    if (n < chairs.length) {
      const drop = new Set(chairs.slice(n).map((c) => c.id));
      lay.items = lay.items.filter((i) => !drop.has(i.id));
      chairs = chairs.slice(0, n);
    } else {
      const template = chairs[0];
      while (chairs.length < n) {
        const c: Item = template
          ? { ...template, id: uid('it') }
          : { id: uid('it'), catalogId: 'dining-chair', name: 'Dining chair', category: 'chair', kind: 'dining-chair', shape: 'rect', w: 18 * IN, d: 21 * IN, h: 36 * IN, x: t.x, y: t.y, rotation: 0, fixed: false, groupId: t.groupId };
        lay.items.push(c);
        chairs.push(c);
      }
    }
    const placed = arrangeChairs(t, chairs);
    for (const p of placed) Object.assign(lay.items.find((i) => i.id === p.id)!, p);
  });
}

/** Approximate area covered by `a` but not `b` (sampling on a 2 in grid). */
export function freedArea(a: Poly[], b: Poly[]): number {
  const all = a.flat();
  if (!all.length) return 0;
  const bb = bbox(all);
  const step = 2 * IN;
  let n = 0;
  for (let x = bb.minX + step / 2; x < bb.maxX; x += step) {
    for (let y = bb.minY + step / 2; y < bb.maxY; y += step) {
      const p = { x, y };
      if (a.some((poly) => pointInPoly(p, poly)) && !b.some((poly) => pointInPoly(p, poly))) n++;
    }
  }
  return n * step * step;
}

/** Swap an item for a different size or shape, keeping its position and rotation. */
export function swapItem(id: string, spec: { name: string; shape: Item['shape']; w: number; d: number; h: number; catalogId?: string; arm?: number }) {
  const before = activeLayout(S().doc).items;
  const target = before.find((i) => i.id === id);
  if (!target) return;
  const oldMembers = groupMembers(before, id);
  const oldPolys = oldMembers.flatMap((m) => itemPieces(m));
  const oldChairs = target.category === 'table' ? chairsOf(before, target).length : 0;
  let removed = 0;
  S().change((d) => {
    const lay = activeLayout(d);
    const t = lay.items.find((i) => i.id === id)!;
    Object.assign(t, { name: spec.name, shape: spec.shape, w: spec.w, d: spec.shape === 'circle' ? spec.w : spec.d, h: spec.h, catalogId: spec.catalogId, arm: spec.arm });
    if (t.category === 'table' && t.groupId) {
      let chairs = chairsOf(lay.items, t);
      const cap = seatCapacity(t);
      if (chairs.length > cap) {
        removed = chairs.length - cap;
        const drop = new Set(chairs.slice(cap).map((c) => c.id));
        lay.items = lay.items.filter((i) => !drop.has(i.id));
        chairs = chairs.slice(0, cap);
      }
      for (const p of arrangeChairs(t, chairs)) Object.assign(lay.items.find((i) => i.id === p.id)!, p);
    }
  });
  const after = activeLayout(S().doc).items;
  const newPolys = groupMembers(after, id).flatMap((m) => itemPieces(m));
  const freed = freedArea(oldPolys, newPolys) - freedArea(newPolys, oldPolys);
  const units = S().doc.units;
  const label = freed >= 0 ? `${fmtArea(freed, units)} of floor freed` : `${fmtArea(-freed, units)} more floor used`;
  S().setUI({ ghost: { old: oldPolys, now: newPolys, freed, label }, sheet: null });
  S().toast(
    removed > 0
      ? `Swapped. The new table seats ${oldChairs - removed}, so ${removed} chair${removed > 1 ? 's were' : ' was'} set aside. ${label}.`
      : `Swapped. ${label}.`,
  );
}

// ---------- walls ----------

export function splitWall(plan: Plan, wallId: string, at?: number): string | null {
  const wall = plan.walls.find((w) => w.id === wallId);
  if (!wall) return null;
  const e = wallEnds(plan, wall);
  if (!e) return null;
  const L = dist(e[0], e[1]);
  const t = at ?? L / 2;
  const u = norm(sub(e[1], e[0]));
  const p = add(e[0], mul(u, t));
  const vid = uid('v');
  plan.vertices.push({ id: vid, x: p.x, y: p.y });
  const newWall = { id: uid('w'), a: vid, b: wall.b, thickness: wall.thickness };
  wall.b = vid;
  plan.walls.push(newWall);
  for (const o of plan.openings) {
    if (o.wallId === wall.id && o.offset > t) {
      o.wallId = newWall.id;
      o.offset -= t;
    }
  }
  return vid;
}

export function deleteWall(wallId: string) {
  S().change((d) => {
    const p = d.plan;
    p.walls = p.walls.filter((w) => w.id !== wallId);
    p.openings = p.openings.filter((o) => o.wallId !== wallId);
    const used = new Set(p.walls.flatMap((w) => [w.a, w.b]));
    p.vertices = p.vertices.filter((v) => used.has(v.id));
  });
  S().setUI({ selection: null });
}

export function setWallLength(wallId: string, L: number) {
  S().change((d) => {
    const wall = d.plan.walls.find((w) => w.id === wallId);
    if (!wall) return;
    const a = d.plan.vertices.find((v) => v.id === wall.a)!;
    const b = d.plan.vertices.find((v) => v.id === wall.b)!;
    const u = norm(sub(b, a));
    b.x = a.x + u.x * L;
    b.y = a.y + u.y * L;
  });
}

export function addOpening(wallId: string, kind: Opening['kind']) {
  const plan = S().doc.plan;
  const wall = plan.walls.find((w) => w.id === wallId);
  if (!wall) return;
  const L = wallLength(plan, wall);
  const width = Math.min(kind === 'window' ? 36 * IN : kind === 'slider' ? 72 * IN : 32 * IN, L - 4 * IN);
  const o: Opening = { id: uid('o'), wallId, kind, offset: L / 2, width, hinge: 'a', side: 1 };
  S().change((d) => {
    d.plan.openings.push(o);
  });
  S().setUI({ selection: { kind: 'opening', id: o.id } });
}

export function updateOpening(id: string, patch: Partial<Opening>) {
  S().change((d) => {
    const o = d.plan.openings.find((x) => x.id === id);
    if (o) Object.assign(o, patch);
  });
}

export function deleteOpening(id: string) {
  S().change((d) => {
    d.plan.openings = d.plan.openings.filter((o) => o.id !== id);
  });
  S().setUI({ selection: null });
}

/** Keep an opening on its wall and inside the wall's length. */
export function clampOpening(plan: Plan, o: Opening, p: Vec) {
  const wall = plan.walls.find((w) => w.id === o.wallId);
  if (!wall) return;
  const pr = projectOnWall(plan, wall, p);
  if (!pr) return;
  o.offset = Math.max(o.width / 2, Math.min(pr.length - o.width / 2, pr.offset));
}

/** Scale the whole plan (walls, openings, zones and every layout's furniture) by k around the origin. */
export function scaleEverything(d: Doc, k: number) {
  const p = d.plan;
  for (const v of p.vertices) {
    v.x *= k;
    v.y *= k;
  }
  for (const w of p.walls) w.thickness *= k;
  for (const o of p.openings) {
    o.offset *= k;
    o.width *= k;
  }
  for (const z of p.zones) {
    z.x *= k;
    z.y *= k;
  }
  p.ceilingHeight *= k;
  for (const l of d.layouts) {
    for (const it of l.items) {
      it.x *= k;
      it.y *= k;
      it.w *= k;
      it.d *= k;
      it.h *= k;
      if (it.arm) it.arm *= k;
      if (it.ring) it.ring *= k;
    }
  }
}

export { localToWorld };

// ---------- several pieces at once ----------

/** All items moved together with the picked ones (their groups included). */
export function withGroups(items: Item[], ids: string[]): Item[] {
  const out = new Map<string, Item>();
  for (const id of ids) for (const m of groupMembers(items, id)) out.set(m.id, m);
  return [...out.values()];
}

export function rotateMany(ids: string[], deg: number) {
  S().change((d) => {
    const lay = activeLayout(d);
    const members = withGroups(lay.items, ids).filter((m) => !m.fixed);
    if (!members.length) return;
    const bb = bbox(members.flatMap((m) => itemPieces(m).flat()));
    const c = { x: (bb.minX + bb.maxX) / 2, y: (bb.minY + bb.maxY) / 2 };
    for (const m of members) {
      const p = add(c, rot(sub(m, c), deg));
      m.x = p.x;
      m.y = p.y;
      m.rotation = normAngle(m.rotation + deg);
    }
  });
}

export function deleteMany(ids: string[]) {
  S().change((d) => {
    const lay = activeLayout(d);
    const drop = new Set(withGroups(lay.items, ids).map((m) => m.id));
    lay.items = lay.items.filter((i) => !drop.has(i.id));
  });
  S().setUI({ selection: null, multi: [], ghost: null });
}

export function duplicateMany(ids: string[]) {
  const items = activeLayout(S().doc).items;
  const members = withGroups(items, ids);
  const off = 24 * IN;
  const gmap = new Map<string, string>();
  const copies = members.map((m) => {
    let g: string | undefined;
    if (m.groupId) {
      if (!gmap.has(m.groupId)) gmap.set(m.groupId, uid('grp'));
      g = gmap.get(m.groupId);
    }
    return { ...m, id: uid('it'), x: m.x + off, y: m.y + off, groupId: g, fixed: false };
  });
  S().change((d) => {
    activeLayout(d).items.push(...copies);
  });
  const newIds = copies.map((c) => c.id);
  S().setUI({ selection: { kind: 'item', id: newIds[0] }, multi: newIds });
}

/** Keep the picked pieces together from now on (one tap selects them all). */
export function groupMany(ids: string[]) {
  const gid = uid('grp');
  S().change((d) => {
    const lay = activeLayout(d);
    for (const m of withGroups(lay.items, ids)) m.groupId = gid;
  });
}

export function setFixedMany(ids: string[], fixed: boolean) {
  S().change((d) => {
    const lay = activeLayout(d);
    for (const m of withGroups(lay.items, ids)) m.fixed = fixed;
  });
}
