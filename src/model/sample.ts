// A hand-made sample ground floor (open-plan kitchen / dining / living, den, powder room, entry),
// used until scanning exists. Authored in inches, stored in cm.
import type { Doc, Item, Opening, Plan, Vertex, Wall } from './types';
import { IN } from './units';
import { entry, itemFromEntry } from './catalog';
import { arrangeChairs } from './chairs';
import { uid } from './id';

const v = (id: string, x: number, y: number): Vertex => ({ id, x: x * IN, y: y * IN });
const w = (id: string, a: string, b: string, t = 4.5): Wall => ({ id, a, b, thickness: t * IN });
const o = (id: string, wallId: string, kind: Opening['kind'], offset: number, width: number, extra: Partial<Opening> = {}): Opening => ({
  id,
  wallId,
  kind,
  offset: offset * IN,
  width: width * IN,
  hinge: 'a',
  side: 1,
  ...extra,
});

export function samplePlan(): Plan {
  const EXT = 6;
  return {
    source: 'sample',
    ceilingHeight: 96 * IN,
    vertices: [
      v('v1', 0, 0), v('v2', 520, 0), v('v3', 520, 360), v('v4', 0, 360),
      v('v5', 0, 250), v('v6', 240, 250), v('v7', 170, 250), v('v8', 170, 360), v('v9', 240, 360),
    ],
    walls: [
      w('w-top', 'v1', 'v2', EXT),
      w('w-right', 'v2', 'v3', EXT),
      w('w-bot-entry', 'v3', 'v9', EXT),
      w('w-bot-powder', 'v9', 'v8', EXT),
      w('w-bot-den', 'v8', 'v4', EXT),
      w('w-left-den', 'v4', 'v5', EXT),
      w('w-left', 'v5', 'v1', EXT),
      w('w-den', 'v5', 'v7'),
      w('w-powder-n', 'v7', 'v6'),
      w('w-powder-w', 'v7', 'v8'),
      w('w-powder-e', 'v6', 'v9'),
    ],
    openings: [
      o('o-patio', 'w-top', 'slider', 170, 72, { label: 'patio door' }),
      o('o-win-living', 'w-top', 'window', 50, 48),
      o('o-win-sink', 'w-top', 'window', 410, 48),
      o('o-win-kitchen', 'w-right', 'window', 190, 48),
      o('o-back', 'w-right', 'door', 300, 36, { label: 'back door' }),
      o('o-front', 'w-bot-entry', 'door', 190, 36, { label: 'front door' }),
      o('o-win-left', 'w-left', 'window', 210, 48),
      o('o-den', 'w-den', 'door', 130, 32, { label: 'den door' }),
      o('o-powder', 'w-powder-e', 'door', 40, 30, { label: 'powder room door' }),
      o('o-win-den', 'w-left-den', 'window', 55, 36),
    ],
    zones: [
      { id: 'z-living', name: 'Living', x: 110 * IN, y: 205 * IN },
      { id: 'z-dining', name: 'Dining', x: 285 * IN, y: 205 * IN },
      { id: 'z-kitchen', name: 'Kitchen', x: 450 * IN, y: 215 * IN },
      { id: 'z-entry', name: 'Entry', x: 390 * IN, y: 300 * IN },
      { id: 'z-den', name: 'Den', x: 60 * IN, y: 300 * IN },
      { id: 'z-powder', name: 'Powder', x: 205 * IN, y: 268 * IN },
    ],
  };
}

function put(catalogId: string, x: number, y: number, rotation = 0, extra: Partial<Item> = {}): Item {
  return { ...itemFromEntry(entry(catalogId), { x: x * IN, y: y * IN, rotation }), ...extra };
}

export function sampleItems(): Item[] {
  const group = uid('grp');
  const table = put('table-rect-60', 285, 130, 0, { name: 'Kitchen table', groupId: group });
  const chairs = arrangeChairs(
    table,
    Array.from({ length: 6 }, () => put('dining-chair', 0, 0, 0, { groupId: group })),
  );
  return [
    // living
    put('rug-8x10', 95, 125, 90, { name: 'Living room rug' }),
    put('fireplace', 12, 125, 90),
    put('sofa-84', 165, 125, 270, { name: 'Couch' }),
    put('coffee-48', 100, 125, 90),
    put('armchair', 60, 228, 0),
    put('armchair', 60, 22, 180),
    put('side-table', 165, 72),
    put('bookshelf', 95, 9),
    put('floor-lamp', 22, 70),
    // dining
    table,
    ...chairs,
    put('sideboard', 285, 12),
    // kitchen
    put('counter', 410, 15.5, 0, { w: 140 * IN }),
    put('sink', 410, 14.5),
    put('fridge', 499, 18),
    put('range', 504, 110, 270),
    put('island', 410, 140),
    put('stool', 390, 170),
    put('stool', 410, 170),
    put('stool', 430, 170),
    put('plant', 500, 240),
    // entry
    put('console', 249.5, 290, 90),
    // den
    put('desk', 85, 345, 180),
    put('office-chair', 85, 318, 180),
    put('bookshelf', 40, 258.5),
    // powder
    put('toilet', 195, 343),
    put('vanity', 182.5, 290, 90),
  ];
}

export function sampleDoc(): Doc {
  const layoutId = uid('lay');
  return {
    version: 1,
    plan: samplePlan(),
    layouts: [{ id: layoutId, name: 'Current', items: sampleItems(), createdAt: Date.now() }],
    activeLayoutId: layoutId,
    units: 'imperial',
  };
}
