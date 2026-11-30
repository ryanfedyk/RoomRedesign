import { describe, expect, it } from 'vitest';
import { parseLen, fmtLen, IN, FT } from '../src/model/units';
import { seatCapacity, chairSlots, arrangeChairs } from '../src/model/chairs';
import { allWarnings, doorWarnings, walkwayWarnings, treeWarnings, chairWarnings, overlapWarnings } from '../src/model/clearance';
import { sampleDoc } from '../src/model/sample';
import { entry, itemFromEntry } from '../src/model/catalog';
import { diffLayouts } from '../src/model/compare';
import { convexOverlap, itemPieces, polyPolyClosest } from '../src/model/geometry';
import type { Item } from '../src/model/types';

describe('units', () => {
  it('parses imperial lengths people type', () => {
    expect(parseLen('63', 'imperial')).toBeCloseTo(63 * IN);
    expect(parseLen(`5' 3"`, 'imperial')).toBeCloseTo(63 * IN);
    expect(parseLen('5ft 3in', 'imperial')).toBeCloseTo(63 * IN);
    expect(parseLen('5 3', 'imperial')).toBeCloseTo(63 * IN);
    expect(parseLen('5.25ft', 'imperial')).toBeCloseTo(63 * IN);
    expect(parseLen('160cm', 'imperial')).toBeCloseTo(160);
    expect(parseLen('1.6m', 'metric')).toBeCloseTo(160);
    expect(parseLen('160', 'metric')).toBeCloseTo(160);
    expect(parseLen('abc', 'metric')).toBeNull();
  });
  it('formats feet and inches', () => {
    expect(fmtLen(63 * IN, 'imperial')).toBe('5 ft 3 in');
    expect(fmtLen(6 * FT, 'imperial')).toBe('6 ft');
    expect(fmtLen(10 * IN, 'imperial')).toBe('10 in');
    expect(fmtLen(150, 'metric')).toBe('1.50 m');
  });
});

describe('chairs', () => {
  it('knows typical seating', () => {
    expect(seatCapacity({ shape: 'rect', w: 60 * IN, d: 36 * IN })).toBe(6);
    expect(seatCapacity({ shape: 'rect', w: 48 * IN, d: 30 * IN })).toBe(4);
    expect(seatCapacity({ shape: 'circle', w: 42 * IN, d: 42 * IN })).toBe(4);
    expect(seatCapacity({ shape: 'rect', w: 72 * IN, d: 40 * IN })).toBe(8);
  });
  it('spaces chairs so they do not overlap each other', () => {
    const table = itemFromEntry(entry('table-round-42'), { x: 0, y: 0 });
    const chairs = Array.from({ length: 4 }, () => itemFromEntry(entry('dining-chair'), { x: 0, y: 0 }));
    const placed = arrangeChairs(table, chairs);
    for (let i = 0; i < placed.length; i++)
      for (let j = i + 1; j < placed.length; j++) expect(convexOverlap(itemPieces(placed[i])[0], itemPieces(placed[j])[0])).toBe(false);
  });
  it('faces chairs toward the table', () => {
    const slots = chairSlots({ shape: 'rect', w: 60 * IN, d: 36 * IN }, 6, { w: 18 * IN, d: 21 * IN });
    const below = slots.find((s) => s.y > 0 && Math.abs(s.x) < 30 * IN)!;
    expect(below.rotation).toBe(0);
    const above = slots.find((s) => s.y < 0)!;
    expect(above.rotation).toBe(180);
  });
});

describe('clearance rules', () => {
  const doc = sampleDoc();
  const plan = doc.plan;
  const items = doc.layouts[0].items;
  const at = (id: string, x: number, y: number, extra: Partial<Item> = {}) => ({ ...itemFromEntry(entry(id), { x: x * IN, y: y * IN }), ...extra });

  it('flags furniture in a door swing', () => {
    // front door is on the bottom wall around x=330in, swinging up into the entry
    const chair = at('armchair', 330, 335);
    const w = doorWarnings(plan, [...items, chair]);
    expect(w.some((x) => x.itemIds.includes(chair.id) && x.message.includes('front door'))).toBe(true);
  });

  it('flags a walkway narrower than 30 in but not pieces pushed together', () => {
    const a = at('cabinet', 400, 250);
    const tight = at('cabinet', 400 + 36 + 20, 250); // 20 in gap
    const touching = at('cabinet', 400 - 36 - 2, 250); // 2 in gap
    const w = walkwayWarnings(plan, [a, tight, touching]);
    const pairs = w.map((x) => x.itemIds.sort().join());
    expect(pairs).toContain([a.id, tight.id].sort().join());
    expect(pairs).not.toContain([a.id, touching.id].sort().join());
    const gap = w.find((x) => x.itemIds.includes(tight.id))!;
    expect(gap.value! / IN).toBeCloseTo(20, 0);
  });

  it('flags a tree too close to the fireplace and a 9 ft tree under an 8 ft ceiling', () => {
    const tree = at('tree-75', 60, 125);
    expect(treeWarnings(plan, [...items, tree]).some((w) => w.kind === 'heat')).toBe(true);
    const far = at('tree-75', 300, 300);
    expect(treeWarnings(plan, [...items, far]).length).toBe(0);
    const tall = at('tree-9', 300, 300);
    expect(treeWarnings(plan, [tall]).some((w) => w.kind === 'ceiling')).toBe(true);
  });

  it('flags a dining chair with a wall right behind it', () => {
    const table = at('table-rect-48', 100, 30, { groupId: 'g' });
    const chairs = arrangeChairs(table, [at('dining-chair', 0, 0, { groupId: 'g' }), at('dining-chair', 0, 0, { groupId: 'g' }), at('dining-chair', 0, 0, { groupId: 'g' })]);
    const w = chairWarnings(plan, [table, ...chairs]);
    expect(w.length).toBeGreaterThan(0);
  });

  it('flags overlapping furniture but not chairs under their own table', () => {
    const w = overlapWarnings(items);
    expect(w).toEqual([]);
    const sofa2 = at('sofa-84', 165, 125);
    expect(overlapWarnings([...items, sofa2]).length).toBeGreaterThan(0);
  });

  it('the sample plan starts clean', () => {
    expect(allWarnings(plan, items).map((w) => w.message)).toEqual([]);
  });

  it('measures the distance between shapes', () => {
    const a = [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }];
    const b = a.map((p) => ({ x: p.x + 25, y: p.y }));
    expect(polyPolyClosest(a, b).d).toBeCloseTo(15);
  });
});

describe('compare', () => {
  it('describes moves, swaps, additions and removals', () => {
    const a = [itemFromEntry(entry('sofa-84'), { x: 0, y: 0 }), itemFromEntry(entry('armchair'), { x: 0, y: 0 })];
    const b = [
      { ...a[0], x: 3 * FT },
      { ...itemFromEntry(entry('tree-75'), { x: 0, y: 0 }) },
    ];
    const d = diffLayouts(a, b, 'imperial');
    expect(d.find((c) => c.kind === 'moved')?.text).toBe('Sofa 84 in: move 3 ft right');
    expect(d.some((c) => c.kind === 'added' && c.text.includes('Christmas tree'))).toBe(true);
    expect(d.some((c) => c.kind === 'removed' && c.text.includes('Armchair'))).toBe(true);
  });
});

import { chooseOnSignIn, shouldApplyRemote } from '../src/cloud/merge';

describe('cloud sync decisions', () => {
  const local = (updatedAt?: number) => ({ ...sampleDoc(), updatedAt });
  it('uploads when the cloud is empty', () => {
    expect(chooseOnSignIn(local(5), null)).toBe('push');
  });
  it('a device that never edited takes the cloud copy', () => {
    expect(chooseOnSignIn(local(undefined), { doc: local(3), updatedAt: 3, clientId: 'x' })).toBe('pull');
  });
  it('the newer copy wins', () => {
    expect(chooseOnSignIn(local(10), { doc: local(3), updatedAt: 3, clientId: 'x' })).toBe('push');
    expect(chooseOnSignIn(local(3), { doc: local(10), updatedAt: 10, clientId: 'x' })).toBe('pull');
    expect(chooseOnSignIn(local(7), { doc: local(7), updatedAt: 7, clientId: 'x' })).toBe('same');
  });
  it('ignores its own echoes and older remote changes', () => {
    expect(shouldApplyRemote(local(5), { doc: local(9), updatedAt: 9, clientId: 'me' }, 'me')).toBe(false);
    expect(shouldApplyRemote(local(5), { doc: local(4), updatedAt: 4, clientId: 'other' }, 'me')).toBe(false);
    expect(shouldApplyRemote(local(5), { doc: local(9), updatedAt: 9, clientId: 'other' }, 'me')).toBe(true);
  });
});

describe('countertop fixtures', () => {
  it('a sink or cooktop can sit on the island without warnings', () => {
    const doc = sampleDoc();
    const items = doc.layouts[0].items;
    const island = items.find((i) => i.kind === 'island')!;
    const sink = { ...itemFromEntry(entry('sink'), { x: island.x - 18 * IN, y: island.y }), fixed: false };
    const cook = { ...itemFromEntry(entry('cooktop'), { x: island.x + 19 * IN, y: island.y }), fixed: false };
    expect(allWarnings(doc.plan, [...items, sink, cook]).map((w) => w.message)).toEqual([]);
  });
  it('still warns when a sink lands on the sofa', () => {
    const doc = sampleDoc();
    const items = doc.layouts[0].items;
    const couch = items.find((i) => i.name === 'Couch')!;
    const sink = { ...itemFromEntry(entry('sink'), { x: couch.x, y: couch.y }), fixed: false };
    expect(overlapWarnings([...items, sink]).length).toBeGreaterThan(0);
  });
});
