import { create } from 'zustand';
import type { Doc, Item, Layout, Plan, Units, Vec } from '../model/types';
import { sampleDoc } from '../model/sample';
import { uid } from '../model/id';
import type { Poly } from '../model/geometry';

export type Tool = 'select' | 'walls' | 'measure' | 'calibrate';
export type Selection =
  | { kind: 'item'; id: string }
  | { kind: 'wall'; id: string }
  | { kind: 'opening'; id: string }
  | { kind: 'vertex'; id: string }
  | { kind: 'zone'; id: string }
  | null;
export type Sheet = null | 'account' | 'catalog' | 'swap' | 'layouts' | 'custom' | 'compare' | 'export' | 'calibrate' | 'warnings' | 'help';

export interface View {
  x: number; // plan coordinate at the left edge of the screen
  y: number;
  scale: number; // screen px per cm
}

export interface SwapGhost {
  old: Poly[];
  now: Poly[];
  freed: number; // cm²
  label: string;
}

export interface UIState {
  tool: Tool;
  selection: Selection;
  /** Two points of the measure or calibrate tool. */
  points: Vec[];
  drawing: boolean; // drawing walls
  drawFrom: string | null; // last vertex id while drawing
  ghost: SwapGhost | null;
  sheet: Sheet;
  view: View;
  toast: string | null;
  snapAngles: boolean;
  /** Every item picked when several are selected (includes selection.id). */
  multi: string[];
  /** "Select several" mode: taps add or remove pieces, dragging empty floor draws a box. */
  multiMode: boolean;
}

interface Store {
  doc: Doc;
  past: Doc[];
  future: Doc[];
  ui: UIState;
  /** Apply a change with undo history. */
  change: (fn: (d: Doc) => void) => void;
  /** Start a gesture (drag): the next `live` updates share one undo step. */
  begin: () => void;
  live: (fn: (d: Doc) => void) => void;
  end: () => void;
  undo: () => void;
  redo: () => void;
  setUI: (patch: Partial<UIState> | ((u: UIState) => Partial<UIState>)) => void;
  toast: (msg: string) => void;
  replaceDoc: (doc: Doc) => void;
  /** Load a copy from the cloud (undoable) without restamping it as a new edit. */
  loadRemote: (doc: Doc) => void;
}

const STORAGE_KEY = 'roomredesign.doc.v1';
const HISTORY_LIMIT = 200;

function loadDoc(): Doc {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const d = JSON.parse(raw) as Doc;
      if (d && d.version === 1 && d.plan && Array.isArray(d.layouts) && d.layouts.length) return d;
    }
  } catch {
    /* storage unavailable */
  }
  return sampleDoc();
}

let saveTimer: ReturnType<typeof setTimeout> | undefined;
/** A copy of the doc marked as just edited (a new object, so subscribers see the change). */
const stamped = (doc: Doc): Doc => ({ ...doc, updatedAt: Math.max(Date.now(), (doc.updatedAt ?? 0) + 1) });

function save(doc: Doc) {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(doc));
    } catch {
      /* storage unavailable */
    }
  }, 300);
}

const clone = <T,>(x: T): T => (typeof structuredClone === 'function' ? structuredClone(x) : JSON.parse(JSON.stringify(x)));

let gestureBase: Doc | null = null;
let toastTimer: ReturnType<typeof setTimeout> | undefined;

export const useStore = create<Store>((set, get) => ({
  doc: loadDoc(),
  past: [],
  future: [],
  ui: {
    tool: 'select',
    selection: null,
    points: [],
    drawing: false,
    drawFrom: null,
    ghost: null,
    sheet: null,
    view: { x: -60, y: -60, scale: 0.6 },
    toast: null,
    snapAngles: true,
    multi: [],
    multiMode: false,
  },
  change: (fn) => {
    const prev = get().doc;
    const draft = clone(prev);
    fn(draft);
    const next = stamped(draft);
    set((s) => ({ doc: next, past: [...s.past, prev].slice(-HISTORY_LIMIT), future: [] }));
    save(next);
  },
  begin: () => {
    gestureBase = get().doc;
  },
  live: (fn) => {
    const next = clone(get().doc);
    fn(next);
    set({ doc: next });
  },
  end: () => {
    const base = gestureBase;
    gestureBase = null;
    const cur = get().doc;
    if (base && base !== cur) {
      const now = stamped(cur);
      set((s) => ({ doc: now, past: [...s.past, base].slice(-HISTORY_LIMIT), future: [] }));
      save(now);
    }
  },
  undo: () => {
    const { past, doc, future } = get();
    if (!past.length) return;
    const prev = stamped(past[past.length - 1]);
    set((s) => ({ doc: prev, past: past.slice(0, -1), future: [doc, ...future], ui: { ...s.ui, ghost: null, selection: validSel(prev, s.ui.selection) } }));
    save(prev);
  },
  redo: () => {
    const { past, doc, future } = get();
    if (!future.length) return;
    const next = stamped(future[0]);
    set((s) => ({ doc: next, past: [...past, doc], future: future.slice(1), ui: { ...s.ui, ghost: null, selection: validSel(next, s.ui.selection) } }));
    save(next);
  },
  setUI: (patch) => set((s) => ({ ui: { ...s.ui, ...(typeof patch === 'function' ? patch(s.ui) : patch) } })),
  toast: (msg) => {
    clearTimeout(toastTimer);
    set((s) => ({ ui: { ...s.ui, toast: msg } }));
    toastTimer = setTimeout(() => set((s) => ({ ui: { ...s.ui, toast: null } })), 3200);
  },
  loadRemote: (doc) => {
    const prev = get().doc;
    gestureBase = null;
    set((s) => ({ doc, past: [...s.past, prev].slice(-HISTORY_LIMIT), future: [], ui: { ...s.ui, selection: validSel(doc, s.ui.selection), ghost: null } }));
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(doc));
    } catch {
      /* storage unavailable */
    }
  },
  replaceDoc: (fresh) => {
    const prev = get().doc;
    const doc = stamped(fresh);
    set((s) => ({ doc, past: [...s.past, prev], future: [], ui: { ...s.ui, selection: null, ghost: null } }));
    save(doc);
  },
}));

function validSel(doc: Doc, sel: Selection): Selection {
  if (!sel) return null;
  if (sel.kind === 'item') return activeLayout(doc).items.some((i) => i.id === sel.id) ? sel : null;
  if (sel.kind === 'wall') return doc.plan.walls.some((w) => w.id === sel.id) ? sel : null;
  if (sel.kind === 'opening') return doc.plan.openings.some((o) => o.id === sel.id) ? sel : null;
  if (sel.kind === 'zone') return doc.plan.zones.some((z) => z.id === sel.id) ? sel : null;
  return doc.plan.vertices.some((v) => v.id === sel.id) ? sel : null;
}

// ---------- selectors & helpers ----------

/** Ids of the picked items (one or several). Stale multi lists are ignored if they don't include the primary. */
export function pickedIds(ui: UIState): string[] {
  const sel = ui.selection;
  if (!sel || sel.kind !== 'item') return [];
  return ui.multi.length > 1 && ui.multi.includes(sel.id) ? ui.multi : [sel.id];
}

export const isGestureActive = () => gestureBase !== null;

export function activeLayout(doc: Doc): Layout {
  return doc.layouts.find((l) => l.id === doc.activeLayoutId) ?? doc.layouts[0];
}

export const useLayout = () => useStore((s) => activeLayout(s.doc));
export const usePlan = (): Plan => useStore((s) => s.doc.plan);
export const useUnits = (): Units => useStore((s) => s.doc.units);

export function itemsOf(doc: Doc): Item[] {
  return activeLayout(doc).items;
}

/** The item plus everything grouped with it. */
export function groupMembers(items: Item[], id: string): Item[] {
  const it = items.find((i) => i.id === id);
  if (!it) return [];
  if (!it.groupId) return [it];
  return items.filter((i) => i.groupId === it.groupId);
}

export function duplicateLayout(doc: Doc, sourceId: string, name: string): string {
  const src = doc.layouts.find((l) => l.id === sourceId) ?? activeLayout(doc);
  const id = uid('lay');
  // Keep item ids so layouts can be compared item by item.
  doc.layouts.push({ id, name, items: clone(src.items), createdAt: Date.now() });
  doc.activeLayoutId = id;
  return id;
}

export function uniqueLayoutName(doc: Doc, base: string): string {
  const names = new Set(doc.layouts.map((l) => l.name));
  if (!names.has(base)) return base;
  let i = 2;
  while (names.has(`${base} ${i}`)) i++;
  return `${base} ${i}`;
}

// Exposed for end-to-end tests and debugging in the browser console.
if (typeof window !== 'undefined') (window as unknown as { __roomStore: typeof useStore }).__roomStore = useStore;
