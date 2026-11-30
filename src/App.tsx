import { useEffect, useMemo } from 'react';
import { activeLayout, pickedIds, useStore } from './state/store';
import { PlanCanvas, fitView } from './components/PlanCanvas';
import { Inspector } from './components/Inspector';
import { Sheets } from './components/Sheets';
import { Icon } from './components/Icons';
import { allWarnings } from './model/clearance';
import { deleteItem, deleteMany, duplicateItem, rotateBy, viewCenter } from './state/actions';
import { uid } from './model/id';
import { planBounds } from './model/geometry';
import type { Tool } from './state/store';
import { useCloud } from './cloud/cloud';

export default function App() {
  const doc = useStore((s) => s.doc);
  const ui = useStore((s) => s.ui);
  const setUI = useStore((s) => s.setUI);
  const undo = useStore((s) => s.undo);
  const redo = useStore((s) => s.redo);
  const canUndo = useStore((s) => s.past.length > 0);
  const canRedo = useStore((s) => s.future.length > 0);
  const change = useStore((s) => s.change);
  const layout = activeLayout(doc);
  const warnings = useMemo(() => allWarnings(doc.plan, layout.items), [doc.plan, layout.items]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement).tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      const mod = e.metaKey || e.ctrlKey;
      const st = useStore.getState();
      const sel = st.ui.selection;
      if (mod && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) st.redo();
        else st.undo();
      } else if (mod && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        st.redo();
      } else if (sel?.kind === 'item' && (e.key === 'Delete' || e.key === 'Backspace')) {
        e.preventDefault();
        const ids = pickedIds(st.ui);
        if (ids.length > 1) deleteMany(ids);
        else deleteItem(sel.id);
      } else if (sel?.kind === 'item' && mod && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        duplicateItem(sel.id);
      } else if (sel?.kind === 'item' && e.key.toLowerCase() === 'r') {
        rotateBy(sel.id, e.shiftKey ? -15 : 15);
      } else if (e.key === 'Escape') {
        st.setUI({ selection: null, multi: [], multiMode: false, ghost: null, points: [], drawing: false, drawFrom: null });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const setTool = (tool: Tool) => setUI({ tool, multi: [], multiMode: false, selection: null, points: [], drawing: false, drawFrom: null, ghost: null });

  const addZone = () => {
    // centre of the screen, kept inside the house so the label never lands off the plan
    const v = viewCenter();
    const b = planBounds(doc.plan);
    const m = 40;
    const c = { x: Math.min(b.maxX - m, Math.max(b.minX + m, v.x)), y: Math.min(b.maxY - m, Math.max(b.minY + m, v.y)) };
    const id = uid('z');
    change((d) => {
      d.plan.zones.push({ id, name: 'New room', x: c.x, y: c.y });
    });
    setUI({ selection: { kind: 'zone', id } });
    setTimeout(() => (document.getElementById('zone-name') as HTMLInputElement | null)?.select(), 50);
  };

  const fit = () => {
    const el = document.querySelector('[data-plan-canvas]') as HTMLElement | null;
    if (el) setUI({ view: fitView(doc.plan, el.clientWidth, el.clientHeight) });
  };

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand" aria-label="Room Redesign">
          <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
            <rect x="2" y="2" width="20" height="20" rx="3" fill="#26282b" />
            <rect x="5" y="5" width="14" height="14" fill="#faf8f4" />
            <rect x="7" y="12" width="7" height="5" rx="1" fill="#cdd9ec" />
            <circle cx="15.5" cy="8.5" r="2.5" fill="#2f7a4c" />
          </svg>
          <span>Room Redesign</span>
        </div>
        <button className="layout-btn" onClick={() => setUI({ sheet: 'layouts' })} aria-label={`Layout: ${layout.name}. Change layout`}>
          <small>Layout</small>
          <b>{layout.name}</b>
          <Icon.chevron size={16} />
        </button>
        <div className="top-actions">
          <CloudButton />
          <button className="icon-btn" aria-label="Undo" disabled={!canUndo} onClick={undo}>
            <Icon.undo />
          </button>
          <button className="icon-btn" aria-label="Redo" disabled={!canRedo} onClick={redo}>
            <Icon.redo />
          </button>
          <button className="text-btn" aria-label="Compare" onClick={() => setUI({ sheet: 'compare' })}>
            <Icon.compare size={18} />
            <span>Compare</span>
          </button>
          <button className="text-btn" aria-label="Export" onClick={() => setUI({ sheet: 'export' })}>
            <Icon.image size={18} />
            <span>Export</span>
          </button>
          <button
            className="text-btn units"
            aria-label={`Units: ${doc.units === 'imperial' ? 'feet and inches' : 'metric'}. Switch`}
            onClick={() => change((d) => void (d.units = d.units === 'imperial' ? 'metric' : 'imperial'))}
          >
            {doc.units === 'imperial' ? 'ft·in' : 'cm'}
          </button>
          <button className="icon-btn" aria-label="Help" onClick={() => setUI({ sheet: 'help' })}>
            <Icon.help />
          </button>
        </div>
      </header>

      <main className="stage">
        <PlanCanvas />

        <div className="float top-right">
          <button className={`pill ${warnings.length ? 'warn' : 'ok'}`} onClick={() => setUI({ sheet: 'warnings' })}>
            {warnings.length ? <Icon.warn size={16} /> : <Icon.check size={16} />}
            {warnings.length ? `${warnings.length} to check` : 'All clear'}
          </button>
          <button className="icon-btn round" aria-label="Fit plan to screen" onClick={fit}>
            <Icon.fit />
          </button>
        </div>

        {ui.tool === 'select' ? (
          ui.multiMode ? (
            <div className="float top-left mode-bar">
              <span>Tap pieces, or drag a box around them</span>
              <button className="btn primary small" onClick={() => setUI({ multiMode: false })}>
                Done
              </button>
            </div>
          ) : ui.selection ? null : (
            <div className="float top-left">
              <button className="pill neutral" onClick={() => setUI({ multiMode: true })}>
                <Icon.multi size={16} /> Select several
              </button>
            </div>
          )
        ) : null}
        {ui.tool === 'walls' ? (
          <div className="float top-left mode-bar">
            {ui.drawing ? (
              <>
                <span>Tap to place corners</span>
                <button className="btn primary small" onClick={() => setUI({ drawing: false, drawFrom: null })}>
                  Done
                </button>
              </>
            ) : (
              <>
                <button className="btn small" onClick={() => setUI({ drawing: true, drawFrom: null, selection: null })}>
                  Draw walls
                </button>
                <button className="btn small" onClick={addZone}>
                  Add room label
                </button>
                <button className="btn small" onClick={() => setUI({ tool: 'calibrate', points: [], selection: null })}>
                  <Icon.ruler size={16} /> Set scale
                </button>
                <span className="hint">Tap a wall, door, window or room name to edit it.</span>
              </>
            )}
          </div>
        ) : null}
        {ui.tool === 'measure' || ui.tool === 'calibrate' ? (
          <div className="float top-left mode-bar">
            <span>{ui.tool === 'measure' ? 'Tap two points to measure' : 'Tap both ends of a doorway or wall you measured'}</span>
            {ui.points.length ? (
              <button className="btn small" onClick={() => setUI({ points: [] })}>
                Clear
              </button>
            ) : null}
            {ui.tool === 'calibrate' && ui.points.length === 2 ? (
              <button className="btn small primary" onClick={() => setUI({ sheet: 'calibrate' })}>
                Enter length
              </button>
            ) : null}
          </div>
        ) : null}

        <Inspector />

        <nav className="toolbar" aria-label="Tools">
          {(
            [
              ['select', 'Move', Icon.select],
              ['walls', 'Walls', Icon.walls],
              ['measure', 'Measure', Icon.measure],
            ] as const
          ).map(([t, label, I]) => (
            <button key={t} className={`tool ${ui.tool === t || (t === 'walls' && ui.tool === 'calibrate') ? 'on' : ''}`} aria-pressed={ui.tool === t} onClick={() => setTool(t)}>
              <I />
              <span>{label}</span>
            </button>
          ))}
          <button className="tool add" onClick={() => setUI({ sheet: 'catalog', tool: 'select', points: [] })}>
            <Icon.plus />
            <span>Add</span>
          </button>
        </nav>

        {ui.toast ? (
          <div className="toast" role="status">
            {ui.toast}
          </div>
        ) : null}
      </main>
      <Sheets />
    </div>
  );
}

function CloudButton() {
  const { available, user, status } = useCloud();
  const setUI = useStore((s) => s.setUI);
  if (!available) return null;
  const label = !user
    ? 'Sign in to save'
    : status === 'saving' || status === 'loading'
      ? 'Saving…'
      : status === 'offline'
        ? 'Offline'
        : status === 'error'
          ? 'Not saved'
          : 'Saved';
  const I = status === 'offline' || status === 'error' ? Icon.cloudOff : Icon.cloud;
  return (
    <button className={`text-btn cloud ${user ? status : 'signed-out'}`} aria-label={`Cloud: ${label}`} onClick={() => setUI({ sheet: 'account' })}>
      <I size={18} />
      <span>{label}</span>
    </button>
  );
}
