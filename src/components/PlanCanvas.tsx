import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { activeLayout, groupMembers, isGestureActive, pickedIds, useStore, type View } from '../state/store';
import { PlanDrawing, WarningMarks, SELECT, GOOD, FLOOR } from './PlanDrawing';
import { allWarnings } from '../model/clearance';
import type { Item, Plan, Vec } from '../model/types';
import { add, bbox, dist, itemPieces, localToWorld, normAngle, planBounds, rot, sub, wallEnds, worldToLocal, type Poly } from '../model/geometry';
import { clampOpening, rotateBy, withGroups } from '../state/actions';
import { fmtLen, IN } from '../model/units';
import { uid } from '../model/id';
import { isCountertop, isFloorLayer, isWorksurface } from '../model/catalog';

type Drag =
  | { type: 'pan'; start: Vec; view: View; moved: boolean; tapTarget: 'background' | 'wall-draw' | 'point'; wallId?: string }
  | { type: 'item'; start: Vec; orig: { id: string; x: number; y: number }[]; primary: string; moved: boolean; removeOnTap?: string }
  | { type: 'box'; start: Vec; moved: boolean }
  | { type: 'rotate'; id: string; center: Vec; startAngle: number; base: number; applied: number }
  | { type: 'resize'; id: string }
  | { type: 'vertex'; id: string; moved: boolean }
  | { type: 'wall'; id: string; start: Vec; orig: { id: string; x: number; y: number }[]; moved: boolean }
  | { type: 'opening'; id: string; moved: boolean }
  | { type: 'zone'; id: string; start: Vec; orig: Vec; moved: boolean }
  | { type: 'pinch'; d0: number; mid0: Vec; view: View }
  | null;

const pts = (p: Poly) => p.map((q) => `${q.x.toFixed(1)},${q.y.toFixed(1)}`).join(' ');

export function fitView(plan: Plan, w: number, h: number, pad = 40): View {
  const b = planBounds(plan);
  const scale = Math.min((w - pad * 2) / (b.w || 1), (h - pad * 2) / (b.h || 1));
  const portrait = h > w * 1.2;
  // on a tall phone screen, keep the plan near the top so the edit panel has room below it
  const y = portrait ? b.minY - (pad + 80) / scale : b.minY - (h / scale - b.h) / 2;
  return { scale, x: b.minX - (w / scale - b.w) / 2, y };
}

export function PlanCanvas() {
  const doc = useStore((s) => s.doc);
  const ui = useStore((s) => s.ui);
  const setUI = useStore((s) => s.setUI);
  const ref = useRef<SVGSVGElement>(null);
  const [size, setSize] = useState({ w: 800, h: 600 });
  const drag = useRef<Drag>(null);
  const pointers = useRef(new Map<number, Vec>());
  const fitted = useRef(false);
  const [box, setBox] = useState<{ a: Vec; b: Vec } | null>(null);

  const layout = activeLayout(doc);
  const items = layout.items;
  const plan = doc.plan;
  const { view, tool, selection } = ui;
  const px = 1 / view.scale;

  const warnings = useMemo(() => allWarnings(plan, items), [plan, items]);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      const r = el.getBoundingClientRect();
      setSize({ w: r.width, h: r.height });
      if (!fitted.current && r.width > 0) {
        fitted.current = true;
        setUI({ view: fitView(useStore.getState().doc.plan, r.width, r.height) });
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [setUI]);

  // Keep the selected piece visible above or beside the edit panel.
  // Never while a finger or mouse is down: moving the view mid-drag would throw the piece off.
  const selId = selection?.kind === 'item' ? selection.id : null;
  const panIntoView = useCallback(() => {
    requestAnimationFrame(() => {
      const panel = document.querySelector('.inspector') as HTMLElement | null;
      const svg = ref.current;
      const st = useStore.getState();
      const id = st.ui.selection?.kind === 'item' ? st.ui.selection.id : null;
      if (!panel || !svg || !id || pointers.current.size > 0 || isGestureActive()) return;
      if (st.ui.multiMode || pickedIds(st.ui).length > 1) return; // don't jump around while picking several
      const it = activeLayout(st.doc).items.find((i) => i.id === id);
      if (!it) return;
      const pr = panel.getBoundingClientRect();
      const cr = svg.getBoundingClientRect();
      const v = st.ui.view;
      const sx = cr.left + (it.x - v.x) * v.scale;
      const sy = cr.top + (it.y - v.y) * v.scale;
      const r = (Math.max(it.w, it.d) / 2) * v.scale + 30;
      const bottomPanel = pr.left - cr.left < 40;
      if (bottomPanel) {
        if (sy + r > pr.top) {
          const targetY = cr.top + (pr.top - cr.top) * 0.45;
          setUI({ view: { ...v, y: v.y + (sy - targetY) / v.scale } });
        }
      } else if (sx + r > pr.left && sy + r > pr.top && sy - r < pr.bottom) {
        const targetX = cr.left + (pr.left - cr.left) * 0.5;
        setUI({ view: { ...v, x: v.x + (sx - targetX) / v.scale } });
      }
    });
  }, [setUI]);
  useEffect(() => {
    if (selId) panIntoView();
  }, [selId, panIntoView]);

  const toWorld = useCallback(
    (clientX: number, clientY: number): Vec => {
      const r = ref.current!.getBoundingClientRect();
      const v = useStore.getState().ui.view;
      return { x: v.x + (clientX - r.left) / v.scale, y: v.y + (clientY - r.top) / v.scale };
    },
    [],
  );

  // wheel zoom
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const v = useStore.getState().ui.view;
      const r = el.getBoundingClientRect();
      const k = Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015));
      const scale = clampScale(v.scale * k);
      const sx = e.clientX - r.left;
      const sy = e.clientY - r.top;
      const wx = v.x + sx / v.scale;
      const wy = v.y + sy / v.scale;
      setUI({ view: { scale, x: wx - sx / scale, y: wy - sy / scale } });
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [setUI]);

  const picked = pickedIds(ui);
  const pickedKey = picked.join(',');
  const selectedIds = useMemo(() => {
    const s = new Set<string>();
    if (!selection) return s;
    if (selection.kind === 'item') withGroups(items, pickedKey.split(',')).forEach((m) => s.add(m.id));
    else s.add(selection.id);
    return s;
  }, [selection, items, pickedKey]);

  const snapPoint = useCallback(
    (p: Vec): Vec => {
      // snap measure points to wall vertices, wall faces' corners and item corners within 12px
      const thr = 12 / useStore.getState().ui.view.scale;
      let best: Vec | null = null;
      let bd = thr;
      const cands: Vec[] = [...plan.vertices];
      for (const it of items) for (const poly of itemPieces(it)) if (it.shape !== 'circle') cands.push(...poly);
      for (const w of plan.walls) {
        const e = wallEnds(plan, w);
        if (!e) continue;
        const u = { x: (e[1].x - e[0].x) / dist(e[0], e[1]), y: (e[1].y - e[0].y) / dist(e[0], e[1]) };
        const n = { x: -u.y * (w.thickness / 2), y: u.x * (w.thickness / 2) };
        for (const end of e) cands.push(add(end, n), sub(end, n));
      }
      for (const c of cands) {
        const d = dist(c, p);
        if (d < bd) {
          bd = d;
          best = c;
        }
      }
      return best ? { x: best.x, y: best.y } : p;
    },
    [plan, items],
  );

  const onPointerDown = (e: React.PointerEvent) => {
    const el = ref.current!;
    el.setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const st = useStore.getState();
    if (pointers.current.size === 2) {
      // switch to pinch; finish any drag first
      if (drag.current && drag.current.type !== 'pan' && drag.current.type !== 'pinch') st.end();
      const [a, b] = [...pointers.current.values()];
      drag.current = { type: 'pinch', d0: dist(a, b), mid0: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, view: st.ui.view };
      return;
    }
    if (pointers.current.size > 2) return;
    const w = toWorld(e.clientX, e.clientY);
    const target = (e.target as Element).closest('[data-hit]') as HTMLElement | null;
    const hit = target?.getAttribute('data-hit');
    const hid = target?.getAttribute('data-id') ?? '';
    const t = st.ui.tool;

    if (t === 'measure' || t === 'calibrate') {
      drag.current = { type: 'pan', start: { x: e.clientX, y: e.clientY }, view: st.ui.view, moved: false, tapTarget: 'point' };
      return;
    }

    if (hit === 'rotate') {
      const it = items.find((i) => i.id === hid)!;
      const members = groupMembers(items, hid);
      const center = members.length > 1 ? { x: (members.find((m) => m.category === 'table') ?? it).x, y: (members.find((m) => m.category === 'table') ?? it).y } : { x: it.x, y: it.y };
      st.begin();
      drag.current = { type: 'rotate', id: hid, center, startAngle: Math.atan2(w.y - center.y, w.x - center.x), base: it.rotation, applied: 0 };
      return;
    }
    if (hit === 'resize') {
      st.begin();
      drag.current = { type: 'resize', id: hid };
      return;
    }

    if (t === 'select') {
      if (hit === 'item') {
        const it = items.find((i) => i.id === hid);
        if (!it) return;
        const before = pickedIds(st.ui);
        const adding = st.ui.multiMode || e.shiftKey || e.metaKey || e.ctrlKey;
        let set: string[];
        let removeOnTap: string | undefined;
        if (adding) {
          if (before.includes(hid)) {
            set = before;
            removeOnTap = hid; // a tap (no drag) on a picked piece un-picks it
          } else set = [...before, hid];
        } else set = before.length > 1 && before.includes(hid) ? before : [hid];
        setUI({ selection: { kind: 'item', id: hid }, multi: set.length > 1 ? set : [], ghost: null });
        const movable = withGroups(items, set).filter((m) => !m.fixed);
        const primary = it.fixed ? movable[0] : it;
        if (!primary) {
          // only locked pieces picked: a tap just selects
          drag.current = { type: 'pan', start: { x: e.clientX, y: e.clientY }, view: st.ui.view, moved: false, tapTarget: 'background' };
          (drag.current as { keepSel?: boolean }).keepSel = true;
          if (removeOnTap) (drag.current as { removeOnTap?: string }).removeOnTap = removeOnTap;
          return;
        }
        st.begin();
        drag.current = { type: 'item', start: w, orig: movable.map((m) => ({ id: m.id, x: m.x, y: m.y })), primary: primary.id, moved: false, removeOnTap };
        return;
      }
      if (st.ui.multiMode || e.shiftKey) {
        drag.current = { type: 'box', start: w, moved: false };
        return;
      }
      drag.current = { type: 'pan', start: { x: e.clientX, y: e.clientY }, view: st.ui.view, moved: false, tapTarget: 'background' };
      return;
    }

    // walls tool
    if (st.ui.drawing) {
      drag.current = { type: 'pan', start: { x: e.clientX, y: e.clientY }, view: st.ui.view, moved: false, tapTarget: 'wall-draw' };
      return;
    }
    if (hit === 'vertex') {
      st.begin();
      setUI({ selection: { kind: 'vertex', id: hid } });
      drag.current = { type: 'vertex', id: hid, moved: false };
      return;
    }
    if (hit === 'zone') {
      const z = plan.zones.find((x) => x.id === hid)!;
      st.begin();
      setUI({ selection: { kind: 'zone', id: hid } });
      drag.current = { type: 'zone', id: hid, start: w, orig: { x: z.x, y: z.y }, moved: false };
      return;
    }
    if (hit === 'opening') {
      st.begin();
      setUI({ selection: { kind: 'opening', id: hid } });
      drag.current = { type: 'opening', id: hid, moved: false };
      return;
    }
    if (hit === 'wall') {
      const wall = plan.walls.find((x) => x.id === hid)!;
      st.begin();
      setUI({ selection: { kind: 'wall', id: hid } });
      const vs = plan.vertices.filter((v) => v.id === wall.a || v.id === wall.b);
      drag.current = { type: 'wall', id: hid, start: w, orig: vs.map((v) => ({ id: v.id, x: v.x, y: v.y })), moved: false };
      return;
    }
    drag.current = { type: 'pan', start: { x: e.clientX, y: e.clientY }, view: st.ui.view, moved: false, tapTarget: 'background' };
  };

  const onPointerMove = (e: React.PointerEvent) => {
    if (!pointers.current.has(e.pointerId)) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const d = drag.current;
    if (!d) return;
    const st = useStore.getState();
    const w = toWorld(e.clientX, e.clientY);

    if (d.type === 'pinch') {
      const ps = [...pointers.current.values()];
      if (ps.length < 2) return;
      const [a, b] = ps;
      const r = ref.current!.getBoundingClientRect();
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      const scale = clampScale(d.view.scale * (dist(a, b) / (d.d0 || 1)));
      const wx = d.view.x + (d.mid0.x - r.left) / d.view.scale;
      const wy = d.view.y + (d.mid0.y - r.top) / d.view.scale;
      setUI({ view: { scale, x: wx - (mid.x - r.left) / scale, y: wy - (mid.y - r.top) / scale } });
      return;
    }
    if (d.type === 'pan') {
      const dx = e.clientX - d.start.x;
      const dy = e.clientY - d.start.y;
      if (!d.moved && Math.hypot(dx, dy) < 5) {
        if (d.tapTarget === 'point' && (st.ui.tool === 'measure' || st.ui.tool === 'calibrate')) return;
        return;
      }
      if (d.tapTarget === 'point' && (st.ui.tool === 'measure' || st.ui.tool === 'calibrate')) {
        // dragging in measure mode draws the line
        const start = snapPoint(toWorld(d.start.x, d.start.y));
        d.moved = true;
        setUI({ points: [start, snapPoint(w)] });
        return;
      }
      d.moved = true;
      setUI({ view: { ...d.view, x: d.view.x - dx / d.view.scale, y: d.view.y - dy / d.view.scale } });
      return;
    }
    if (d.type === 'box') {
      if (!d.moved && Math.hypot(w.x - d.start.x, w.y - d.start.y) * st.ui.view.scale < 5) return;
      d.moved = true;
      setBox({ a: d.start, b: w });
      return;
    }
    if (d.type === 'item') {
      const delta = sub(w, d.start);
      if (!d.moved && Math.hypot(delta.x, delta.y) * st.ui.view.scale < 3) return;
      d.moved = true;
      st.live((doc) => {
        const lay = activeLayout(doc);
        const prim0 = d.orig.find((o) => o.id === d.primary)!;
        const primary = lay.items.find((i) => i.id === d.primary)!;
        const moved = { ...primary, x: prim0.x + delta.x, y: prim0.y + delta.y };
        const others = lay.items.filter((i) => !d.orig.some((o) => o.id === i.id));
        const snap = snapItem(moved, doc.plan, others, 10 / st.ui.view.scale);
        for (const o of d.orig) {
          const it = lay.items.find((i) => i.id === o.id)!;
          it.x = o.x + delta.x + snap.x;
          it.y = o.y + delta.y + snap.y;
        }
      });
      return;
    }
    if (d.type === 'rotate') {
      const ang = Math.atan2(w.y - d.center.y, w.x - d.center.x);
      let deg = ((ang - d.startAngle) * 180) / Math.PI;
      let target = d.base + deg;
      if (st.ui.snapAngles && !e.shiftKey) target = Math.round(target / 15) * 15;
      deg = target - d.base;
      const step = deg - d.applied;
      if (Math.abs(step) > 0.01) {
        rotateBy(d.id, step, true);
        d.applied = deg;
      }
      return;
    }
    if (d.type === 'resize') {
      st.live((doc) => {
        const it = activeLayout(doc).items.find((i) => i.id === d.id)!;
        const l = worldToLocal(it, w);
        const grid = st.doc.units === 'imperial' ? IN : 1;
        if (it.shape === 'circle') {
          const r = Math.max(6, Math.hypot(l.x, l.y));
          it.w = it.d = Math.round((r * 2) / grid) * grid;
        } else {
          it.w = Math.max(6, Math.round((Math.abs(l.x) * 2) / grid) * grid);
          it.d = Math.max(6, Math.round((Math.abs(l.y) * 2) / grid) * grid);
        }
      });
      return;
    }
    if (d.type === 'vertex') {
      d.moved = true;
      st.live((doc) => {
        const v = doc.plan.vertices.find((x) => x.id === d.id)!;
        const p = snapVertex(doc.plan, d.id, w, 10 / st.ui.view.scale, st.doc.units === 'imperial' ? IN : 1);
        v.x = p.x;
        v.y = p.y;
      });
      return;
    }
    if (d.type === 'wall') {
      const delta = sub(w, d.start);
      if (!d.moved && Math.hypot(delta.x, delta.y) * st.ui.view.scale < 4) return;
      d.moved = true;
      st.live((doc) => {
        const wall = doc.plan.walls.find((x) => x.id === d.id)!;
        const e2 = wallEnds(doc.plan, wall)!;
        // move perpendicular to the wall only
        const u = { x: (e2[1].x - e2[0].x) / dist(e2[0], e2[1]), y: (e2[1].y - e2[0].y) / dist(e2[0], e2[1]) };
        const n = { x: -u.y, y: u.x };
        const g = st.doc.units === 'imperial' ? IN / 2 : 1;
        const k = Math.round((delta.x * n.x + delta.y * n.y) / g) * g;
        for (const o of d.orig) {
          const v = doc.plan.vertices.find((x) => x.id === o.id)!;
          v.x = o.x + n.x * k;
          v.y = o.y + n.y * k;
        }
      });
      return;
    }
    if (d.type === 'zone') {
      const delta = sub(w, d.start);
      if (!d.moved && Math.hypot(delta.x, delta.y) * st.ui.view.scale < 4) return;
      d.moved = true;
      st.live((doc) => {
        const z = doc.plan.zones.find((x) => x.id === d.id)!;
        z.x = d.orig.x + delta.x;
        z.y = d.orig.y + delta.y;
      });
      return;
    }
    if (d.type === 'opening') {
      d.moved = true;
      st.live((doc) => {
        const o = doc.plan.openings.find((x) => x.id === d.id)!;
        clampOpening(doc.plan, o, w);
      });
    }
  };

  const onPointerUp = (e: React.PointerEvent) => {
    const had = pointers.current.delete(e.pointerId);
    if (!had) return;
    const d = drag.current;
    const st = useStore.getState();
    if (d?.type === 'pinch') {
      if (pointers.current.size === 0) drag.current = null;
      else drag.current = null; // ignore the remaining finger until it lifts
      return;
    }
    drag.current = null;
    if (!d) return;
    const unpick = (id: string) => {
      const rest = pickedIds(st.ui).filter((x) => x !== id);
      setUI({ selection: rest.length ? { kind: 'item', id: rest[rest.length - 1] } : null, multi: rest.length > 1 ? rest : [] });
    };
    if (d.type === 'box') {
      setBox(null);
      if (!d.moved) {
        setUI({ selection: null, multi: [], ghost: null });
        return;
      }
      const end = toWorld(e.clientX, e.clientY);
      const x0 = Math.min(d.start.x, end.x), x1 = Math.max(d.start.x, end.x);
      const y0 = Math.min(d.start.y, end.y), y1 = Math.max(d.start.y, end.y);
      const inside = items.filter((it) => it.category !== 'rug' && it.x >= x0 && it.x <= x1 && it.y >= y0 && it.y <= y1).map((it) => it.id);
      const set = [...new Set([...pickedIds(st.ui), ...inside])];
      if (set.length) setUI({ selection: { kind: 'item', id: set[set.length - 1] }, multi: set.length > 1 ? set : [], ghost: null });
      return;
    }
    if (d.type === 'item' && !d.moved && d.removeOnTap) {
      st.end();
      unpick(d.removeOnTap);
      return;
    }
    if (d.type === 'pan') {
      if (d.moved) return;
      const w = toWorld(e.clientX, e.clientY);
      if (d.tapTarget === 'point') {
        const p = snapPoint(w);
        const cur = st.ui.points;
        setUI({ points: cur.length === 1 ? [cur[0], p] : [p] });
        if (cur.length === 1 && st.ui.tool === 'calibrate') setUI({ sheet: 'calibrate' });
        return;
      }
      if (d.tapTarget === 'wall-draw') {
        addWallPoint(w);
        return;
      }
      const ro = (d as { removeOnTap?: string }).removeOnTap;
      if (ro) {
        unpick(ro);
        return;
      }
      if ((d as { keepSel?: boolean }).keepSel) {
        panIntoView();
        return;
      }
      setUI({ selection: null, multi: [], ghost: null });
      return;
    }
    if (d.type === 'rotate' || d.type === 'resize' || d.type === 'vertex' || d.type === 'wall' || d.type === 'opening' || d.type === 'item' || d.type === 'zone') {
      st.end();
    }
    if (d.type === 'item') panIntoView();
  };

  function addWallPoint(w: Vec) {
    const st = useStore.getState();
    const thr = 14 / st.ui.view.scale;
    const grid = st.doc.units === 'imperial' ? IN : 1;
    let p = { x: Math.round(w.x / grid) * grid, y: Math.round(w.y / grid) * grid };
    const existing = st.doc.plan.vertices.find((v) => dist(v, w) < thr);
    const from = st.ui.drawFrom ? st.doc.plan.vertices.find((v) => v.id === st.ui.drawFrom) : null;
    if (!existing && from) {
      // square up near-horizontal / near-vertical walls
      if (Math.abs(p.x - from.x) < Math.abs(p.y - from.y) * 0.15) p = { ...p, x: from.x };
      else if (Math.abs(p.y - from.y) < Math.abs(p.x - from.x) * 0.15) p = { ...p, y: from.y };
    }
    let vid = existing?.id;
    st.change((doc) => {
      if (!vid) {
        vid = uid('v');
        doc.plan.vertices.push({ id: vid, x: p.x, y: p.y });
      }
      if (from && from.id !== vid) doc.plan.walls.push({ id: uid('w'), a: from.id, b: vid!, thickness: 4.5 * IN });
    });
    if (existing && from) {
      // closing onto an existing corner ends the chain
      setUI({ drawFrom: null });
      st.toast('Wall added. Tap to start another, or Done.');
    } else setUI({ drawFrom: vid! });
  }

  // ----- overlays -----
  const selItem = selection?.kind === 'item' ? items.find((i) => i.id === selection.id) : undefined;
  const handleR = 9 * px;

  let handles: JSX.Element | null = null;
  if (selItem && tool === 'select' && picked.length === 1 && !ui.multiMode) {
    const members = groupMembers(items, selItem.id);
    const grouped = members.length > 1;
    const all = members.flatMap((m) => itemPieces(m).flat());
    const bb = bbox(all);
    const anchor = grouped ? members.find((m) => m.category === 'table') ?? selItem : selItem;
    const topLocal = { x: 0, y: -(anchor.shape === 'circle' ? Math.max(anchor.w, anchor.d) / 2 : anchor.d / 2) - (grouped ? 30 * IN : 0) - 28 * px };
    const rp = localToWorld(anchor, topLocal);
    const edge = localToWorld(anchor, { x: 0, y: topLocal.y + 28 * px });
    // handles sit just outside the piece so small items can still be grabbed in the middle
    const off = 16 * px;
    const rr = Math.max(selItem.w, selItem.d) / 2 + off;
    const corner =
      selItem.shape === 'circle'
        ? localToWorld(selItem, { x: rr * Math.SQRT1_2, y: rr * Math.SQRT1_2 })
        : localToWorld(selItem, { x: selItem.w / 2 + off * 0.75, y: selItem.d / 2 + off * 0.75 });
    handles = (
      <g>
        {grouped ? <rect x={bb.minX - 4 * px} y={bb.minY - 4 * px} width={bb.w + 8 * px} height={bb.h + 8 * px} fill="none" stroke={SELECT} strokeWidth={px * 1.2} strokeDasharray={`${px * 5} ${px * 4}`} pointerEvents="none" /> : null}
        {!selItem.fixed ? (
          <>
            <line x1={edge.x} y1={edge.y} x2={rp.x} y2={rp.y} stroke={SELECT} strokeWidth={px * 1.5} pointerEvents="none" />
            <g data-hit="rotate" data-id={selItem.id} style={{ cursor: 'grab' }}>
              <circle cx={rp.x} cy={rp.y} r={handleR * 1.6} fill="transparent" />
              <circle cx={rp.x} cy={rp.y} r={handleR} fill="#fff" stroke={SELECT} strokeWidth={px * 2} />
              <path d={rotIcon(rp, handleR * 0.55)} fill="none" stroke={SELECT} strokeWidth={px * 1.6} />
            </g>
            {!grouped || selItem.category !== 'chair' ? (
              <g data-hit="resize" data-id={selItem.id} style={{ cursor: 'nwse-resize' }}>
                <circle cx={corner.x} cy={corner.y} r={handleR * 1.5} fill="transparent" />
                <rect x={corner.x - handleR * 0.8} y={corner.y - handleR * 0.8} width={handleR * 1.6} height={handleR * 1.6} fill="#fff" stroke={SELECT} strokeWidth={px * 2} rx={px * 2} />
              </g>
            ) : null}
          </>
        ) : null}
      </g>
    );
  }

  if (tool === 'select' && picked.length > 1) {
    const all = items.filter((i) => selectedIds.has(i.id)).flatMap((m) => itemPieces(m).flat());
    if (all.length) {
      const bb = bbox(all);
      handles = (
        <rect x={bb.minX - 6 * px} y={bb.minY - 6 * px} width={bb.w + 12 * px} height={bb.h + 12 * px} fill="none" stroke={SELECT} strokeWidth={px * 1.5} strokeDasharray={`${px * 6} ${px * 4}`} pointerEvents="none" />
      );
    }
  }

  const ghost = ui.ghost ? (
    <g pointerEvents="none">
      {ui.ghost.old.map((p, i) => (
        <polygon key={i} points={pts(p)} fill={GOOD} fillOpacity={0.16} stroke={GOOD} strokeWidth={px * 1.5} strokeDasharray={`${px * 5} ${px * 4}`} />
      ))}
      {(() => {
        const bb = bbox(ui.ghost.old.flat());
        return (
          <text x={(bb.minX + bb.maxX) / 2} y={bb.minY - 14 * px} fontSize={12 * px} textAnchor="middle" fill="#fff" stroke={GOOD} strokeWidth={px * 8} paintOrder="stroke" fontWeight={700} strokeLinejoin="round">
            {ui.ghost.label}
          </text>
        );
      })()}
    </g>
  ) : null;

  const wallHandles =
    tool === 'walls' ? (
      <g>
        {plan.walls.map((wl) => {
          const e2 = wallEnds(plan, wl);
          if (!e2) return null;
          return (
            <line key={wl.id} data-hit="wall" data-id={wl.id} x1={e2[0].x} y1={e2[0].y} x2={e2[1].x} y2={e2[1].y} stroke="transparent" strokeWidth={Math.max(wl.thickness, 22 * px)} style={{ cursor: 'move' }} />
          );
        })}
        {plan.openings.map((o) => {
          const wl = plan.walls.find((x) => x.id === o.wallId);
          const e2 = wl && wallEnds(plan, wl);
          if (!wl || !e2) return null;
          const u = { x: (e2[1].x - e2[0].x) / dist(e2[0], e2[1]), y: (e2[1].y - e2[0].y) / dist(e2[0], e2[1]) };
          const c = add(e2[0], { x: u.x * o.offset, y: u.y * o.offset });
          const a = sub(c, { x: (u.x * o.width) / 2, y: (u.y * o.width) / 2 });
          const b = add(c, { x: (u.x * o.width) / 2, y: (u.y * o.width) / 2 });
          return <line key={o.id} data-hit="opening" data-id={o.id} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={selectedIds.has(o.id) ? SELECT : '#f59e0b'} strokeOpacity={0.55} strokeWidth={Math.max(wl.thickness + 4, 20 * px)} style={{ cursor: 'ew-resize' }} />;
        })}
        {plan.zones.map((z) => {
          const fsz = 11 * px * 1.25;
          const wz = Math.max(z.name.length, 3) * fsz * 0.62 + 16 * px;
          const hz = fsz + 14 * px;
          const on = selectedIds.has(z.id);
          return (
            <rect
              key={z.id}
              data-hit="zone"
              data-id={z.id}
              x={z.x - wz / 2}
              y={z.y - hz / 2}
              width={wz}
              height={hz}
              rx={6 * px}
              fill={on ? '#dbeafe' : '#fff'}
              fillOpacity={on ? 0.8 : 0.35}
              stroke={on ? SELECT : '#9a958b'}
              strokeWidth={px * 1.2}
              strokeDasharray={on ? undefined : `${px * 3} ${px * 3}`}
              style={{ cursor: 'move' }}
            />
          );
        })}
        {plan.vertices.map((v) => (
          <g key={v.id} data-hit="vertex" data-id={v.id} style={{ cursor: 'move' }}>
            <circle cx={v.x} cy={v.y} r={16 * px} fill="transparent" />
            <circle cx={v.x} cy={v.y} r={6 * px} fill={selectedIds.has(v.id) ? SELECT : '#fff'} stroke={SELECT} strokeWidth={px * 2} />
          </g>
        ))}
        {selection?.kind === 'wall'
          ? (() => {
              const wl = plan.walls.find((x) => x.id === selection.id);
              const e2 = wl && wallEnds(plan, wl);
              if (!e2) return null;
              const m = { x: (e2[0].x + e2[1].x) / 2, y: (e2[0].y + e2[1].y) / 2 };
              return (
                <text x={m.x} y={m.y} fontSize={12 * px} textAnchor="middle" dominantBaseline="middle" fill="#fff" stroke={SELECT} strokeWidth={px * 8} paintOrder="stroke" fontWeight={700} strokeLinejoin="round" pointerEvents="none">
                  {fmtLen(dist(e2[0], e2[1]), doc.units)}
                </text>
              );
            })()
          : null}
      </g>
    ) : null;

  const measure =
    (tool === 'measure' || tool === 'calibrate') && ui.points.length ? (
      <g pointerEvents="none">
        {ui.points.length === 2 ? (
          <>
            <line x1={ui.points[0].x} y1={ui.points[0].y} x2={ui.points[1].x} y2={ui.points[1].y} stroke="#7c3aed" strokeWidth={px * 2.5} />
            <text
              x={(ui.points[0].x + ui.points[1].x) / 2}
              y={(ui.points[0].y + ui.points[1].y) / 2 - 14 * px}
              fontSize={13 * px}
              textAnchor="middle"
              fill="#fff"
              stroke="#7c3aed"
              strokeWidth={px * 9}
              paintOrder="stroke"
              fontWeight={700}
              strokeLinejoin="round"
            >
              {fmtLen(dist(ui.points[0], ui.points[1]), doc.units)}
            </text>
          </>
        ) : null}
        {ui.points.map((p, i) => (
          <circle key={i} cx={p.x} cy={p.y} r={5 * px} fill="#7c3aed" stroke="#fff" strokeWidth={px * 1.5} />
        ))}
      </g>
    ) : null;

  const vb = `${view.x} ${view.y} ${size.w / view.scale} ${size.h / view.scale}`;
  const gridStep = doc.units === 'imperial' ? 12 * IN : 50;
  const b = planBounds(plan);

  return (
    <svg
      ref={ref}
      data-plan-canvas
      className="plan-canvas"
      viewBox={vb}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onContextMenu={(e) => e.preventDefault()}
    >
      <defs>
        <pattern id="grid" width={gridStep} height={gridStep} patternUnits="userSpaceOnUse">
          <path d={`M ${gridStep} 0 L 0 0 0 ${gridStep}`} fill="none" stroke="#e5e1d8" strokeWidth={px} />
        </pattern>
      </defs>
      <rect x={view.x} y={view.y} width={size.w / view.scale} height={size.h / view.scale} fill="#efebe3" />
      <rect x={b.minX} y={b.minY} width={b.w} height={b.h} fill={FLOOR} />
      <rect x={b.minX} y={b.minY} width={b.w} height={b.h} fill="url(#grid)" />
      {ghost}
      <PlanDrawing
        plan={plan}
        items={items}
        units={doc.units}
        px={px}
        warnings={warnings}
        selectedIds={selectedIds}
        dimItems={tool === 'walls'}
        interactive={tool === 'select'}
      />
      {tool !== 'walls' ? <WarningMarks warnings={warnings} px={px} units={doc.units} /> : null}
      {handles}
      {wallHandles}
      {measure}
      {box ? (
        <rect
          x={Math.min(box.a.x, box.b.x)}
          y={Math.min(box.a.y, box.b.y)}
          width={Math.abs(box.b.x - box.a.x)}
          height={Math.abs(box.b.y - box.a.y)}
          fill={SELECT}
          fillOpacity={0.08}
          stroke={SELECT}
          strokeWidth={px * 1.5}
          strokeDasharray={`${px * 6} ${px * 4}`}
          pointerEvents="none"
        />
      ) : null}
    </svg>
  );
}

function rotIcon(c: Vec, r: number) {
  const a0 = -Math.PI * 0.85;
  const a1 = Math.PI * 0.35;
  const p0 = { x: c.x + Math.cos(a0) * r, y: c.y + Math.sin(a0) * r };
  const p1 = { x: c.x + Math.cos(a1) * r, y: c.y + Math.sin(a1) * r };
  return `M ${p0.x} ${p0.y} A ${r} ${r} 0 1 1 ${p1.x} ${p1.y}`;
}

function clampScale(s: number) {
  return Math.max(0.08, Math.min(8, s));
}

/**
 * Snap an item being dragged so its edges sit flush against walls or line up with other pieces.
 * Works for items squared to the plan (rotation a multiple of 90°) and round items.
 */
export function snapItem(item: Item, plan: Plan, others: Item[], thr: number): Vec {
  const r = normAngle(item.rotation) % 90;
  if (item.shape !== 'circle' && r > 0.5 && r < 89.5) return { x: 0, y: 0 };
  const bb = bbox(itemPieces(item).flat());
  let bestX = { d: thr, v: 0 };
  let bestY = { d: thr, v: 0 };
  const tryX = (target: number, edge: number) => {
    const dd = target - edge;
    if (Math.abs(dd) < Math.abs(bestX.d)) bestX = { d: Math.abs(dd), v: dd };
  };
  const tryY = (target: number, edge: number) => {
    const dd = target - edge;
    if (Math.abs(dd) < Math.abs(bestY.d)) bestY = { d: Math.abs(dd), v: dd };
  };
  for (const w of plan.walls) {
    const e = wallEnds(plan, w);
    if (!e) continue;
    const [a, b] = e;
    const t = w.thickness / 2;
    if (Math.abs(a.x - b.x) < 0.5) {
      const lo = Math.min(a.y, b.y) - t;
      const hi = Math.max(a.y, b.y) + t;
      if (bb.maxY < lo || bb.minY > hi) continue;
      tryX(a.x + t, bb.minX);
      tryX(a.x - t, bb.maxX);
    } else if (Math.abs(a.y - b.y) < 0.5) {
      const lo = Math.min(a.x, b.x) - t;
      const hi = Math.max(a.x, b.x) + t;
      if (bb.maxX < lo || bb.minX > hi) continue;
      tryY(a.y + t, bb.minY);
      tryY(a.y - t, bb.maxY);
    }
  }
  for (const o of others) {
    if (isFloorLayer(o) || isFloorLayer(item)) continue;
    const ro = normAngle(o.rotation) % 90;
    if (o.shape !== 'circle' && ro > 0.5 && ro < 89.5) continue;
    const ob = bbox(itemPieces(o).flat());
    if (isCountertop(item) && isWorksurface(o) && bb.minX < ob.maxX && bb.maxX > ob.minX && bb.minY < ob.maxY && bb.maxY > ob.minY) {
      // resting on an island or counter: line up with its inside edges or centre
      tryX(ob.minX, bb.minX);
      tryX(ob.maxX, bb.maxX);
      tryX((ob.minX + ob.maxX) / 2, (bb.minX + bb.maxX) / 2);
      tryY(ob.minY, bb.minY);
      tryY(ob.maxY, bb.maxY);
      tryY((ob.minY + ob.maxY) / 2, (bb.minY + bb.maxY) / 2);
      continue;
    }
    const nearY = !(bb.maxY < ob.minY - thr * 3 || bb.minY > ob.maxY + thr * 3);
    const nearX = !(bb.maxX < ob.minX - thr * 3 || bb.minX > ob.maxX + thr * 3);
    if (nearY) {
      tryX(ob.maxX, bb.minX);
      tryX(ob.minX, bb.maxX);
    }
    if (nearX) {
      tryY(ob.maxY, bb.minY);
      tryY(ob.minY, bb.maxY);
    }
  }
  return { x: bestX.v, y: bestY.v };
}

function snapVertex(plan: Plan, id: string, p: Vec, thr: number, grid: number): Vec {
  let x = Math.round(p.x / grid) * grid;
  let y = Math.round(p.y / grid) * grid;
  // line up with the corners this one connects to
  const linked = plan.walls.filter((w) => w.a === id || w.b === id).map((w) => (w.a === id ? w.b : w.a));
  for (const v of plan.vertices) {
    if (v.id === id) continue;
    const k = linked.includes(v.id) ? thr * 1.5 : thr;
    if (Math.abs(v.x - p.x) < k) x = v.x;
    if (Math.abs(v.y - p.y) < k) y = v.y;
  }
  return { x, y };
}

export { rot };
