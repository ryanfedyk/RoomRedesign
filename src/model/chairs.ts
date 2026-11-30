import type { Item } from './types';
import { IN } from './units';
import { localToWorld, normAngle } from './geometry';

const TUCK = 4 * IN; // how far a seated chair sits under the table edge

/** How many chairs a dining table comfortably seats. */
export function seatCapacity(table: Pick<Item, 'shape' | 'w' | 'd'>): number {
  if (table.shape === 'circle') {
    const D = Math.max(table.w, table.d);
    return Math.max(2, Math.floor((Math.PI * D) / (30 * IN) + 1e-6));
  }
  const L = Math.max(table.w, table.d);
  const W = Math.min(table.w, table.d);
  const perSide = Math.max(1, Math.floor((L - 6 * IN) / (22 * IN) + 1e-6));
  const ends = W >= 30 * IN ? 2 : 0;
  return perSide * 2 + ends;
}

/**
 * Local placements (relative to the table centre, table rotation 0) for n chairs.
 * Chair "front" is local -y, so rotation 0 means the chair sits below the table facing up.
 */
export function chairSlots(table: Pick<Item, 'shape' | 'w' | 'd'>, n: number, chair: { w: number; d: number }) {
  const slots: { x: number; y: number; rotation: number }[] = [];
  if (n <= 0) return slots;
  if (table.shape === 'circle') {
    const r = Math.max(table.w, table.d) / 2 + chair.d / 2 - TUCK;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 2 * Math.PI + Math.PI / 2; // first chair at the bottom
      // chair faces the centre: front (-y local) points to centre
      slots.push({ x: Math.cos(a) * r, y: Math.sin(a) * r, rotation: normAngle((a * 180) / Math.PI - 90) });
    }
    return slots;
  }
  const longIsX = table.w >= table.d;
  const L = longIsX ? table.w : table.d;
  const W = longIsX ? table.d : table.w;
  let ends = 0;
  if (n >= 3 && W >= 30 * IN) ends = Math.min(2, n - 2);
  if (n === 1) ends = 0;
  const sides = n - ends;
  const sideA = Math.ceil(sides / 2);
  const sideB = sides - sideA;
  const off = W / 2 + chair.d / 2 - TUCK;
  const place = (count: number, sign: 1 | -1) => {
    for (let i = 0; i < count; i++) {
      const t = (L * (i + 1)) / (count + 1) - L / 2;
      // sign +1: below the long edge (faces up, rotation 0); -1: above (rotation 180)
      slots.push({ x: t, y: sign * off, rotation: sign === 1 ? 0 : 180 });
    }
  };
  place(sideA, 1);
  place(sideB, -1);
  const endOff = L / 2 + chair.d / 2 - TUCK;
  if (ends >= 1) slots.push({ x: -endOff, y: 0, rotation: 90 });
  if (ends >= 2) slots.push({ x: endOff, y: 0, rotation: 270 });
  if (!longIsX) {
    // rotate the layout 90° so the long side runs along y
    return slots.map((s) => ({ x: -s.y, y: s.x, rotation: normAngle(s.rotation + 90) }));
  }
  return slots;
}

/** Re-space chairs around a table, returning updated copies. */
export function arrangeChairs(table: Item, chairs: Item[]): Item[] {
  if (chairs.length === 0) return [];
  const slots = chairSlots(table, chairs.length, chairs[0]);
  return chairs.map((c, i) => {
    const s = slots[i];
    const p = localToWorld(table, { x: s.x, y: s.y });
    return { ...c, x: p.x, y: p.y, rotation: normAngle(s.rotation + table.rotation) };
  });
}
