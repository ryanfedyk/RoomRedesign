import type { Category, Item, Shape } from './types';
import { IN } from './units';
import { uid } from './id';

export interface CatalogEntry {
  id: string;
  name: string;
  category: Category;
  kind: string;
  shape: Shape;
  w: number; // cm
  d: number; // cm
  h: number; // cm
  arm?: number;
  fixed?: boolean;
  heat?: boolean;
  ring?: number;
  /** Short size note shown in the catalog, e.g. "7.5 ft". */
  note?: string;
}

// Authored in inches (as most US furniture is listed), stored in cm.
type Row = [id: string, name: string, category: Category, kind: string, shape: Shape, w: number, d: number, h: number, extra?: Partial<CatalogEntry>];

const rows: Row[] = [
  // Holiday
  ['tree-65', 'Christmas tree 6.5 ft', 'tree', 'tree', 'circle', 46, 46, 78, { ring: 12, note: 'Full, 46 in wide' }],
  ['tree-7', 'Christmas tree 7 ft', 'tree', 'tree', 'circle', 50, 50, 84, { ring: 12, note: 'Full, 50 in wide' }],
  ['tree-75', 'Christmas tree 7.5 ft', 'tree', 'tree', 'circle', 56, 56, 90, { ring: 12, note: 'Full, 56 in wide' }],
  ['tree-9', 'Christmas tree 9 ft', 'tree', 'tree', 'circle', 64, 64, 108, { ring: 12, note: 'Full, 64 in wide' }],
  ['tree-75-slim', 'Slim tree 7.5 ft', 'tree', 'tree', 'circle', 40, 40, 90, { ring: 10, note: 'Slim, 40 in wide' }],
  ['tree-75-pencil', 'Pencil tree 7.5 ft', 'tree', 'tree', 'circle', 28, 28, 90, { ring: 8, note: 'Pencil, 28 in wide' }],

  // Dining & tables
  ['table-rect-72', 'Dining table 72×40', 'table', 'dining-table', 'rect', 72, 40, 30],
  ['table-rect-60', 'Dining table 60×36', 'table', 'dining-table', 'rect', 60, 36, 30],
  ['table-rect-48', 'Dining table 48×30', 'table', 'dining-table', 'rect', 48, 30, 30],
  ['table-round-48', 'Round table 48 in', 'table', 'dining-table', 'circle', 48, 48, 30],
  ['table-round-42', 'Round table 42 in', 'table', 'dining-table', 'circle', 42, 42, 30],
  ['table-round-36', 'Round table 36 in', 'table', 'dining-table', 'circle', 36, 36, 30],
  ['table-square-36', 'Square table 36 in', 'table', 'dining-table', 'rect', 36, 36, 30],
  ['coffee-48', 'Coffee table 48×24', 'table', 'coffee-table', 'rect', 48, 24, 18],
  ['coffee-round-36', 'Round coffee table 36 in', 'table', 'coffee-table', 'circle', 36, 36, 18],
  ['side-table', 'Side table', 'table', 'side-table', 'rect', 20, 20, 24],
  ['console', 'Console table', 'table', 'console', 'rect', 48, 14, 30],
  ['desk', 'Desk', 'table', 'desk', 'rect', 48, 24, 30],

  // Seating
  ['sofa-84', 'Sofa 84 in', 'seating', 'sofa', 'rect', 84, 38, 34],
  ['sofa-72', 'Apartment sofa 72 in', 'seating', 'sofa', 'rect', 72, 35, 33],
  ['loveseat', 'Loveseat', 'seating', 'sofa', 'rect', 62, 36, 34],
  ['sectional', 'Sectional (L)', 'seating', 'sofa', 'L', 110, 84, 34, { arm: 38 }],
  ['armchair', 'Armchair', 'seating', 'armchair', 'rect', 34, 34, 34],
  ['reading-chair', 'Reading chair', 'seating', 'armchair', 'rect', 30, 32, 38],
  ['recliner', 'Recliner', 'seating', 'armchair', 'rect', 36, 38, 40],
  ['ottoman', 'Ottoman', 'seating', 'ottoman', 'rect', 24, 24, 18],
  ['bench', 'Bench', 'seating', 'bench', 'rect', 48, 16, 18],
  ['dining-chair', 'Dining chair', 'chair', 'dining-chair', 'rect', 18, 21, 36],
  ['office-chair', 'Desk chair', 'chair', 'office-chair', 'rect', 24, 24, 40],
  ['stool', 'Bar stool', 'chair', 'stool', 'circle', 16, 16, 30],

  // Storage & media
  ['bookshelf', 'Bookshelf', 'storage', 'shelf', 'rect', 36, 12, 72],
  ['sideboard', 'Sideboard', 'storage', 'sideboard', 'rect', 60, 18, 32],
  ['tv-stand', 'TV stand', 'storage', 'tv-stand', 'rect', 60, 18, 22],
  ['dresser', 'Dresser', 'storage', 'dresser', 'rect', 60, 20, 34],
  ['cabinet', 'Cabinet', 'storage', 'cabinet', 'rect', 36, 18, 36],
  ['piano', 'Upright piano', 'storage', 'piano', 'rect', 58, 24, 48],

  // Beds
  ['bed-queen', 'Queen bed', 'bed', 'bed', 'rect', 64, 84, 40],
  ['bed-king', 'King bed', 'bed', 'bed', 'rect', 80, 84, 40],
  ['bed-twin', 'Twin bed', 'bed', 'bed', 'rect', 41, 79, 36],
  ['nightstand', 'Nightstand', 'storage', 'nightstand', 'rect', 20, 16, 24],

  // Kitchen fixtures
  ['island', 'Kitchen island', 'kitchen', 'island', 'rect', 72, 36, 36, { fixed: true }],
  ['counter', 'Counter run', 'kitchen', 'counter', 'rect', 96, 25, 36, { fixed: true }],
  ['fridge', 'Fridge', 'kitchen', 'fridge', 'rect', 36, 30, 70, { fixed: true }],
  ['range', 'Range / stove', 'kitchen', 'range', 'rect', 30, 26, 36, { fixed: true, heat: true }],
  ['sink', 'Kitchen sink', 'kitchen', 'sink', 'rect', 33, 22, 36, { fixed: true }],
  ['cooktop', 'Cooktop', 'kitchen', 'cooktop', 'rect', 30, 21, 36, { fixed: true, heat: true }],
  ['dishwasher', 'Dishwasher', 'kitchen', 'dishwasher', 'rect', 24, 24, 34, { fixed: true }],

  // Bath fixtures
  ['toilet', 'Toilet', 'bath', 'toilet', 'rect', 15, 28, 30, { fixed: true }],
  ['vanity', 'Vanity', 'bath', 'vanity', 'rect', 24, 20, 34, { fixed: true }],
  ['tub', 'Bathtub', 'bath', 'tub', 'rect', 60, 30, 20, { fixed: true }],

  // Structure
  ['stairs', 'Stairs (straight)', 'structure', 'stairs', 'rect', 36, 120, 108, { fixed: true, note: '3 × 10 ft' }],
  ['stairs-wide', 'Stairs (wide)', 'structure', 'stairs', 'rect', 42, 132, 108, { fixed: true, note: '3.5 × 11 ft' }],
  ['stairs-l', 'Stairs (L-shaped)', 'structure', 'stairs-l', 'L', 84, 108, 108, { fixed: true, arm: 36, note: '7 × 9 ft' }],
  ['column', 'Column / post', 'structure', 'column', 'rect', 8, 8, 108, { fixed: true }],

  // Heat
  ['fireplace', 'Fireplace', 'heat', 'fireplace', 'rect', 60, 18, 48, { fixed: true, heat: true }],
  ['radiator', 'Radiator', 'heat', 'radiator', 'rect', 36, 6, 24, { fixed: true, heat: true }],
  ['heater', 'Space heater', 'heat', 'heater', 'rect', 14, 10, 24, { heat: true }],

  // Decor
  ['rug-8x10', 'Rug 8×10 ft', 'rug', 'rug', 'rect', 120, 96, 0.5],
  ['rug-5x8', 'Rug 5×8 ft', 'rug', 'rug', 'rect', 96, 60, 0.5],
  ['rug-round-6', 'Round rug 6 ft', 'rug', 'rug', 'circle', 72, 72, 0.5],
  ['plant', 'Floor plant', 'decor', 'plant', 'circle', 18, 18, 48],
  ['floor-lamp', 'Floor lamp', 'decor', 'lamp', 'circle', 14, 14, 64],
];

export const CATALOG: CatalogEntry[] = rows.map(([id, name, category, kind, shape, w, d, h, extra]) => ({
  id,
  name,
  category,
  kind,
  shape,
  w: w * IN,
  d: d * IN,
  h: h * IN,
  ...extra,
  arm: extra?.arm ? extra.arm * IN : undefined,
  ring: extra?.ring ? extra.ring * IN : undefined,
}));

export const CATALOG_GROUPS: { title: string; categories: Category[] }[] = [
  { title: 'Holiday', categories: ['tree'] },
  { title: 'Stairs & structure', categories: ['structure'] },
  { title: 'Tables', categories: ['table'] },
  { title: 'Seating', categories: ['seating', 'chair'] },
  { title: 'Storage', categories: ['storage'] },
  { title: 'Beds', categories: ['bed'] },
  { title: 'Rugs & decor', categories: ['rug', 'decor'] },
  { title: 'Kitchen & bath', categories: ['kitchen', 'bath'] },
  { title: 'Heat sources', categories: ['heat'] },
];

export function entry(id: string): CatalogEntry {
  const e = CATALOG.find((c) => c.id === id);
  if (!e) throw new Error(`Unknown catalog id ${id}`);
  return e;
}

export function itemFromEntry(e: CatalogEntry, at: { x: number; y: number; rotation?: number }): Item {
  return {
    id: uid('it'),
    catalogId: e.id,
    name: e.name,
    category: e.category,
    kind: e.kind,
    shape: e.shape,
    w: e.w,
    d: e.d,
    h: e.h,
    arm: e.arm,
    x: at.x,
    y: at.y,
    rotation: at.rotation ?? 0,
    fixed: !!e.fixed,
    heat: e.heat,
    ring: e.ring,
  };
}

/** Alternatives offered by Swap: same kind first, then same category. */
export function swapOptions(item: Item): CatalogEntry[] {
  const sameKind = CATALOG.filter((c) => item.kind && c.kind === item.kind);
  const sameCat = CATALOG.filter((c) => c.category === item.category && !sameKind.includes(c));
  return [...sameKind, ...sameCat];
}

/** Fixtures that sit on top of an island or counter (a sink, a cooktop). */
export const isCountertop = (it: Item) => it.kind === 'sink' || it.kind === 'cooktop';
/** Surfaces that countertop fixtures can sit on. */
export const isWorksurface = (it: Item) => it.kind === 'island' || it.kind === 'counter' || it.kind === 'sideboard' || it.kind === 'cabinet';
/** True when one item is a countertop fixture resting on the other. */
export const onSurface = (a: Item, b: Item) => (isCountertop(a) && isWorksurface(b)) || (isCountertop(b) && isWorksurface(a));

/** Items that sit on the floor plane and never block (rugs). */
export const isFloorLayer = (it: Item) => it.category === 'rug';

/** Companion pieces that are meant to sit close to others; excluded from walkway checks. */
export function isCompanion(it: Item): boolean {
  return ['coffee-table', 'side-table', 'ottoman', 'nightstand', 'lamp', 'plant', 'dining-chair', 'office-chair', 'stool', 'heater'].includes(it.kind ?? '') || it.category === 'rug' || isCountertop(it);
}
