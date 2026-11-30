import type { Item, Units } from './types';
import { fmtLen, fmtSize, IN } from './units';
import { normAngle } from './geometry';

export type ChangeKind = 'added' | 'removed' | 'moved' | 'swapped';

export interface LayoutChange {
  id: string;
  kind: ChangeKind;
  name: string;
  text: string;
}

const MOVE_EPS = 1 * IN;

/** What changed going from layout `a` to layout `b`, as plain-language steps. Items are matched by id. */
export function diffLayouts(a: Item[], b: Item[], units: Units): LayoutChange[] {
  const out: LayoutChange[] = [];
  const am = new Map(a.map((i) => [i.id, i]));
  const bm = new Map(b.map((i) => [i.id, i]));
  // collapse grouped chairs into their table's line when the whole group moved together
  for (const it of b) {
    const prev = am.get(it.id);
    if (!prev) {
      out.push({ id: it.id, kind: 'added', name: it.name, text: `Add ${it.name}` });
      continue;
    }
    const parts: string[] = [];
    const swapped = prev.w !== it.w || prev.d !== it.d || prev.shape !== it.shape;
    if (swapped) {
      const from = prev.shape === 'circle' ? `${fmtLen(prev.w, units)} round` : fmtSize(prev.w, prev.d, units);
      const to = it.shape === 'circle' ? `${fmtLen(it.w, units)} round` : fmtSize(it.w, it.d, units);
      parts.push(`swap ${from} for ${to}`);
    }
    const dx = it.x - prev.x;
    const dy = it.y - prev.y;
    if (Math.hypot(dx, dy) > MOVE_EPS) {
      const bits: string[] = [];
      if (Math.abs(dx) > MOVE_EPS) bits.push(`${fmtLen(Math.abs(dx), units)} ${dx > 0 ? 'right' : 'left'}`);
      if (Math.abs(dy) > MOVE_EPS) bits.push(`${fmtLen(Math.abs(dy), units)} ${dy > 0 ? 'down' : 'up'}`);
      parts.push(`move ${bits.join(' and ')}`);
    }
    const dr = normAngle(it.rotation - prev.rotation);
    if (dr > 0.5 && dr < 359.5) parts.push(`turn ${dr > 180 ? `${Math.round(360 - dr)}° left` : `${Math.round(dr)}° right`}`);
    if (parts.length) {
      const text = parts.join(', ');
      out.push({ id: it.id, kind: swapped ? 'swapped' : 'moved', name: it.name, text: `${it.name}: ${text}` });
    }
  }
  for (const it of a) {
    if (!bm.has(it.id)) out.push({ id: it.id, kind: 'removed', name: it.name, text: `Remove ${it.name}` });
  }
  return mergeGroups(out, a, b);
}

/** When a table and all its chairs moved, list one line for the set. */
function mergeGroups(changes: LayoutChange[], a: Item[], b: Item[]): LayoutChange[] {
  const byId = new Map(b.map((i) => [i.id, i]));
  const removedChairs = changes.filter((c) => c.kind === 'removed' && a.find((i) => i.id === c.id)?.category === 'chair');
  const result: LayoutChange[] = [];
  const skip = new Set<string>();
  for (const c of changes) {
    const it = byId.get(c.id);
    if (it?.groupId && it.category === 'chair') {
      const table = b.find((x) => x.groupId === it.groupId && x.category === 'table');
      if (table && changes.some((t) => t.id === table.id)) {
        skip.add(c.id);
        continue;
      }
    }
    if (c.kind === 'removed' && removedChairs.length > 1 && removedChairs.includes(c)) continue;
    if (!skip.has(c.id)) result.push(c);
  }
  if (removedChairs.length > 1) result.push({ id: 'chairs-removed', kind: 'removed', name: 'Dining chairs', text: `Set aside ${removedChairs.length} dining chairs` });
  // chairs following their table
  return result.map((c) => {
    const it = byId.get(c.id);
    if (it?.category === 'table' && it.groupId && b.some((x) => x.groupId === it.groupId && x.id !== it.id)) {
      return { ...c, text: `${c.text} (chairs go with it)` };
    }
    return c;
  });
}
