import type { Item, Opening, Plan, Vec, Wall } from './types';

export type Poly = Vec[];

export const add = (a: Vec, b: Vec): Vec => ({ x: a.x + b.x, y: a.y + b.y });
export const sub = (a: Vec, b: Vec): Vec => ({ x: a.x - b.x, y: a.y - b.y });
export const mul = (a: Vec, k: number): Vec => ({ x: a.x * k, y: a.y * k });
export const dot = (a: Vec, b: Vec) => a.x * b.x + a.y * b.y;
export const len = (a: Vec) => Math.hypot(a.x, a.y);
export const dist = (a: Vec, b: Vec) => Math.hypot(a.x - b.x, a.y - b.y);
export const norm = (a: Vec): Vec => {
  const l = len(a) || 1;
  return { x: a.x / l, y: a.y / l };
};
export const deg2rad = (d: number) => (d * Math.PI) / 180;

/** Rotate a vector clockwise (screen coordinates, y down) by `deg`. */
export function rot(v: Vec, deg: number): Vec {
  const r = deg2rad(deg);
  const c = Math.cos(r);
  const s = Math.sin(r);
  return { x: v.x * c - v.y * s, y: v.x * s + v.y * c };
}

export function normAngle(deg: number): number {
  let a = deg % 360;
  if (a < 0) a += 360;
  return Math.round(a * 1000) / 1000;
}

export function localToWorld(item: Pick<Item, 'x' | 'y' | 'rotation'>, p: Vec): Vec {
  return add({ x: item.x, y: item.y }, rot(p, item.rotation));
}
export function worldToLocal(item: Pick<Item, 'x' | 'y' | 'rotation'>, p: Vec): Vec {
  return rot(sub(p, { x: item.x, y: item.y }), -item.rotation);
}

function rectLocal(cx: number, cy: number, w: number, d: number): Poly {
  return [
    { x: cx - w / 2, y: cy - d / 2 },
    { x: cx + w / 2, y: cy - d / 2 },
    { x: cx + w / 2, y: cy + d / 2 },
    { x: cx - w / 2, y: cy + d / 2 },
  ];
}

function circleLocal(r: number, n = 20): Poly {
  const pts: Poly = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    pts.push({ x: Math.cos(a) * r, y: Math.sin(a) * r });
  }
  return pts;
}

/**
 * Convex pieces of an item's footprint in world coordinates.
 * L shapes are two rectangles: the left arm (full depth) and the bottom arm (full width).
 */
export function itemPieces(item: Item, grow = 0): Poly[] {
  const { w, d } = item;
  let local: Poly[];
  if (item.shape === 'circle') {
    local = [circleLocal(Math.max(w, d) / 2 + grow)];
  } else if (item.shape === 'L') {
    const arm = Math.min(item.arm ?? Math.min(w, d) / 2, w, d);
    local = [
      rectLocal(-w / 2 + arm / 2, 0, arm + grow * 2, d + grow * 2),
      rectLocal(0, d / 2 - arm / 2, w + grow * 2, arm + grow * 2),
    ];
  } else {
    local = [rectLocal(0, 0, w + grow * 2, d + grow * 2)];
  }
  return local.map((poly) => poly.map((p) => localToWorld(item, p)));
}

/** Outline polygon for drawing (non-convex for L). */
export function itemOutlineLocal(item: Item): Poly {
  const { w, d } = item;
  if (item.shape === 'L') {
    const arm = Math.min(item.arm ?? Math.min(w, d) / 2, w, d);
    return [
      { x: -w / 2, y: -d / 2 },
      { x: -w / 2 + arm, y: -d / 2 },
      { x: -w / 2 + arm, y: d / 2 - arm },
      { x: w / 2, y: d / 2 - arm },
      { x: w / 2, y: d / 2 },
      { x: -w / 2, y: d / 2 },
    ];
  }
  return rectLocal(0, 0, w, d);
}

export function polyArea(p: Poly): number {
  let a = 0;
  for (let i = 0; i < p.length; i++) {
    const q = p[i];
    const r = p[(i + 1) % p.length];
    a += q.x * r.y - r.x * q.y;
  }
  return Math.abs(a) / 2;
}

export function itemArea(item: Item): number {
  if (item.shape === 'circle') return Math.PI * (Math.max(item.w, item.d) / 2) ** 2;
  return polyArea(itemOutlineLocal(item));
}

function project(poly: Poly, axis: Vec): [number, number] {
  let min = Infinity;
  let max = -Infinity;
  for (const p of poly) {
    const v = dot(p, axis);
    if (v < min) min = v;
    if (v > max) max = v;
  }
  return [min, max];
}

/** Separating-axis test for two convex polygons. `eps` lets touching edges count as not overlapping. */
export function convexOverlap(a: Poly, b: Poly, eps = 0.5): boolean {
  for (const poly of [a, b]) {
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i];
      const q = poly[(i + 1) % poly.length];
      const axis = norm({ x: -(q.y - p.y), y: q.x - p.x });
      const [amin, amax] = project(a, axis);
      const [bmin, bmax] = project(b, axis);
      if (amax <= bmin + eps || bmax <= amin + eps) return false;
    }
  }
  return true;
}

export function piecesOverlap(a: Poly[], b: Poly[], eps = 0.5): boolean {
  return a.some((pa) => b.some((pb) => convexOverlap(pa, pb, eps)));
}

export function pointInPoly(pt: Vec, poly: Poly): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i];
    const b = poly[j];
    if (a.y > pt.y !== b.y > pt.y && pt.x < ((b.x - a.x) * (pt.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

export function closestOnSegment(p: Vec, a: Vec, b: Vec): Vec {
  const ab = sub(b, a);
  const l2 = dot(ab, ab);
  if (l2 === 0) return a;
  const t = Math.max(0, Math.min(1, dot(sub(p, a), ab) / l2));
  return add(a, mul(ab, t));
}

function segIntersect(a: Vec, b: Vec, c: Vec, d: Vec): boolean {
  const o = (p: Vec, q: Vec, r: Vec) => (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
  const d1 = o(c, d, a);
  const d2 = o(c, d, b);
  const d3 = o(a, b, c);
  const d4 = o(a, b, d);
  return d1 * d2 < 0 && d3 * d4 < 0;
}

/** Closest pair of points between two segments. */
export function segSegClosest(a: Vec, b: Vec, c: Vec, d: Vec): { p: Vec; q: Vec; d: number } {
  if (segIntersect(a, b, c, d)) {
    // intersection point
    const r = sub(b, a);
    const s = sub(d, c);
    const t = ((c.x - a.x) * s.y - (c.y - a.y) * s.x) / (r.x * s.y - r.y * s.x);
    const p = add(a, mul(r, t));
    return { p, q: p, d: 0 };
  }
  const cands = [
    { p: a, q: closestOnSegment(a, c, d) },
    { p: b, q: closestOnSegment(b, c, d) },
    { p: closestOnSegment(c, a, b), q: c },
    { p: closestOnSegment(d, a, b), q: d },
  ];
  let best = { p: a, q: c, d: Infinity };
  for (const k of cands) {
    const dd = dist(k.p, k.q);
    if (dd < best.d) best = { ...k, d: dd };
  }
  return best;
}

/** Closest points between two polygons (0 if they overlap). */
export function polyPolyClosest(a: Poly, b: Poly): { p: Vec; q: Vec; d: number } {
  let best = { p: a[0], q: b[0], d: Infinity };
  for (let i = 0; i < a.length; i++) {
    const a1 = a[i];
    const a2 = a[(i + 1) % a.length];
    for (let j = 0; j < b.length; j++) {
      const r = segSegClosest(a1, a2, b[j], b[(j + 1) % b.length]);
      if (r.d < best.d) best = r;
    }
  }
  if (best.d > 0 && (pointInPoly(a[0], b) || pointInPoly(b[0], a))) return { ...best, d: 0 };
  return best;
}

export function piecesClosest(a: Poly[], b: Poly[]): { p: Vec; q: Vec; d: number } {
  let best = { p: { x: 0, y: 0 }, q: { x: 0, y: 0 }, d: Infinity };
  for (const pa of a) for (const pb of b) {
    const r = polyPolyClosest(pa, pb);
    if (r.d < best.d) best = r;
  }
  return best;
}

export function bbox(points: Vec[]) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const p of points) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  return { minX, minY, maxX, maxY, w: maxX - minX, h: maxY - minY };
}

// ---------- walls & openings ----------

export function wallEnds(plan: Plan, wall: Wall): [Vec, Vec] | null {
  const a = plan.vertices.find((v) => v.id === wall.a);
  const b = plan.vertices.find((v) => v.id === wall.b);
  return a && b ? [a, b] : null;
}

export function wallLength(plan: Plan, wall: Wall): number {
  const e = wallEnds(plan, wall);
  return e ? dist(e[0], e[1]) : 0;
}

/** Wall body as a rectangle polygon (centerline ± thickness/2, extended by half thickness at the ends). */
export function wallPoly(plan: Plan, wall: Wall, extend = true): Poly | null {
  const e = wallEnds(plan, wall);
  if (!e) return null;
  const [a, b] = e;
  const u = norm(sub(b, a));
  const n = { x: -u.y, y: u.x };
  const t = wall.thickness / 2;
  const ext = extend ? t : 0;
  const a2 = sub(a, mul(u, ext));
  const b2 = add(b, mul(u, ext));
  return [add(a2, mul(n, t)), add(b2, mul(n, t)), sub(b2, mul(n, t)), sub(a2, mul(n, t))];
}

export interface OpeningGeom {
  center: Vec;
  u: Vec; // along wall a→b
  n: Vec; // swing-side normal
  start: Vec; // jamb nearer a
  end: Vec; // jamb nearer b
  hinge: Vec;
  latch: Vec;
  /** Swing area polygon (doors only). */
  swing?: Poly;
  /** Open leaf end point (doors only). */
  leafTip?: Vec;
  thickness: number;
}

export function openingGeom(plan: Plan, o: Opening): OpeningGeom | null {
  const wall = plan.walls.find((w) => w.id === o.wallId);
  if (!wall) return null;
  const e = wallEnds(plan, wall);
  if (!e) return null;
  const [a, b] = e;
  const u = norm(sub(b, a));
  const left = { x: -u.y, y: u.x };
  const n = mul(left, o.side);
  const center = add(a, mul(u, o.offset));
  const start = sub(center, mul(u, o.width / 2));
  const end = add(center, mul(u, o.width / 2));
  const hinge = o.hinge === 'a' ? start : end;
  const latch = o.hinge === 'a' ? end : start;
  const g: OpeningGeom = { center, u, n, start, end, hinge, latch, thickness: wall.thickness };
  if (o.kind === 'door') {
    // hinge sits on the wall face on the swing side
    const face = mul(n, wall.thickness / 2);
    const h = add(hinge, face);
    const l = add(latch, face);
    const tip = add(h, mul(n, o.width));
    const pts: Poly = [h];
    const a0 = Math.atan2(l.y - h.y, l.x - h.x);
    const a1 = Math.atan2(tip.y - h.y, tip.x - h.x);
    let da = a1 - a0;
    while (da > Math.PI) da -= 2 * Math.PI;
    while (da < -Math.PI) da += 2 * Math.PI;
    const steps = 10;
    for (let i = 0; i <= steps; i++) {
      const ang = a0 + (da * i) / steps;
      pts.push({ x: h.x + Math.cos(ang) * o.width, y: h.y + Math.sin(ang) * o.width });
    }
    g.swing = pts;
    g.leafTip = tip;
    g.hinge = h;
    g.latch = l;
  }
  return g;
}

/** Project a point onto a wall: returns offset from a and distance. */
export function projectOnWall(plan: Plan, wall: Wall, p: Vec): { offset: number; d: number; length: number } | null {
  const e = wallEnds(plan, wall);
  if (!e) return null;
  const [a, b] = e;
  const L = dist(a, b);
  const u = norm(sub(b, a));
  const t = Math.max(0, Math.min(L, dot(sub(p, a), u)));
  const q = add(a, mul(u, t));
  return { offset: t, d: dist(p, q), length: L };
}

export function planBounds(plan: Plan) {
  if (plan.vertices.length === 0) return { minX: 0, minY: 0, maxX: 600, maxY: 400, w: 600, h: 400 };
  return bbox(plan.vertices);
}
