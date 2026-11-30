import { useEffect, useMemo, useState } from 'react';
import { activeLayout, groupMembers, pickedIds, useStore } from '../state/store';
import {
  addOpening,
  chairsOf,
  deleteItem,
  deleteOpening,
  deleteWall,
  duplicateItem,
  groupChairsWithTable,
  rotateBy,
  setChairCount,
  setWallLength,
  splitWall,
  swapItem,
  ungroup,
  rotateMany,
  deleteMany,
  duplicateMany,
  groupMany,
  setFixedMany,
  withGroups,
  updateItem,
  updateOpening,
} from '../state/actions';
import { LengthField, TextField } from './fields';
import { Icon } from './Icons';
import { allWarnings } from '../model/clearance';
import { CATALOG } from '../model/catalog';
import { seatCapacity } from '../model/chairs';
import { fmtLen } from '../model/units';
import { wallLength } from '../model/geometry';
import type { Item } from '../model/types';

export function Inspector() {
  const sel = useStore((s) => s.ui.selection);
  const tool = useStore((s) => s.ui.tool);
  const ui = useStore((s) => s.ui);
  if (!sel) return null;
  const picked = pickedIds(ui);
  if (sel.kind === 'item' && tool === 'select' && picked.length > 1) return <MultiPanel ids={picked} />;
  if (sel.kind === 'item' && tool === 'select') return <ItemPanel id={sel.id} />;
  if (sel.kind === 'wall' && tool === 'walls') return <WallPanel id={sel.id} />;
  if (sel.kind === 'opening' && tool === 'walls') return <OpeningPanel id={sel.id} />;
  if (sel.kind === 'zone' && tool === 'walls') return <ZonePanel id={sel.id} />;
  if (sel.kind === 'vertex' && tool === 'walls')
    return (
      <Panel title="Corner">
        <p className="hint">Drag the corner to reshape the walls. It lines up with nearby corners.</p>
      </Panel>
    );
  return null;
}

function Panel({ title, sub, children }: { title: string; sub?: string; children: React.ReactNode }) {
  const setUI = useStore((s) => s.setUI);
  return (
    <section className="panel inspector" aria-label={title}>
      <header>
        <div>
          <h2>{title}</h2>
          {sub ? <p className="sub">{sub}</p> : null}
        </div>
        <button className="icon-btn" aria-label="Close" onClick={() => setUI({ selection: null, ghost: null })}>
          <Icon.close />
        </button>
      </header>
      <div className="panel-body">{children}</div>
    </section>
  );
}

function ItemPanel({ id }: { id: string }) {
  const doc = useStore((s) => s.doc);
  const ui = useStore((s) => s.ui);
  const setUI = useStore((s) => s.setUI);
  const units = doc.units;
  const items = activeLayout(doc).items;
  const it = items.find((i) => i.id === id);
  const warnings = useMemo(() => allWarnings(doc.plan, items).filter((w) => w.itemIds.includes(id)), [doc.plan, items, id]);
  if (!it) return null;
  const members = groupMembers(items, id);
  const table = it.category === 'table' ? it : members.find((m) => m.category === 'table');
  const chairs = table ? chairsOf(items, table) : [];
  const isDining = table?.kind === 'dining-table';
  const trees = CATALOG.filter((c) => c.category === 'tree');

  return (
    <Panel title={it.name} sub={members.length > 1 ? `Grouped with ${members.length - 1} other piece${members.length > 2 ? 's' : ''}` : it.fixed ? 'Fixed in place' : undefined}>
      {warnings.length ? (
        <ul className="warn-list compact">
          {warnings.slice(0, 2).map((w) => (
            <li key={w.id}>
              <Icon.warn size={16} /> {w.message}
              {w.value !== undefined && w.kind === 'walkway' ? ` (${fmtLen(w.value, units)}, needs 30 in)` : ''}
            </li>
          ))}
        </ul>
      ) : null}

      {it.category === 'tree' ? (
        <div className="row-wrap scroll-row">
          {trees.map((t) => (
            <button
              key={t.id}
              className={`chip ${it.catalogId === t.id ? 'on' : ''}`}
              onClick={() => swapItem(it.id, { name: t.name, shape: t.shape, w: t.w, d: t.d, h: t.h, catalogId: t.id })}
            >
              {t.name.replace('Christmas tree ', '')}
            </button>
          ))}
        </div>
      ) : null}

      <div className="actions">
        {!it.fixed ? (
          <>
            <button className="btn primary" onClick={() => setUI({ sheet: 'swap' })}>
              <Icon.swap size={18} /> Swap
            </button>
            <button className="btn" aria-label="Rotate left 15°" onClick={() => rotateBy(id, -15)}>
              <Icon.rotL size={18} /> 15°
            </button>
            <button className="btn" aria-label="Rotate right 90°" onClick={() => rotateBy(id, 90)}>
              <Icon.rotR size={18} /> 90°
            </button>
          </>
        ) : null}
        <button className="btn" onClick={() => duplicateItem(id)}>
          <Icon.copy size={18} /> Duplicate
        </button>
        <button className="btn" onClick={() => setUI({ multiMode: true })}>
          <Icon.multi size={18} /> Select more
        </button>
        <button className="btn" onClick={() => updateItem(id, { fixed: !it.fixed })}>
          {it.fixed ? <Icon.unlock size={18} /> : <Icon.lock size={18} />} {it.fixed ? 'Unlock' : 'Lock'}
        </button>
        <button className="btn danger" onClick={() => deleteItem(id, members.length > 1 && it.category === 'table')}>
          <Icon.trash size={18} /> Delete
        </button>
      </div>

      {isDining && table ? (
        <div className="chairs">
          <span>Chairs</span>
          <div className="stepper">
            <button className="icon-btn" aria-label="Fewer chairs" disabled={chairs.length === 0} onClick={() => setChairCount(table.id, chairs.length - 1)}>
              −
            </button>
            <b>{chairs.length}</b>
            <button className="icon-btn" aria-label="More chairs" onClick={() => setChairCount(table.id, chairs.length + 1)}>
              +
            </button>
          </div>
          <span className="hint">seats {seatCapacity(table)} comfortably</span>
          {!table.groupId ? (
            <button className="btn small" onClick={() => groupChairsWithTable(table.id)}>
              Group nearby chairs
            </button>
          ) : null}
        </div>
      ) : null}

      <More>
      <TextField label="Name" value={it.name} onCommit={(name) => updateItem(id, { name })} />
      <div className="grid3">
        {it.shape === 'circle' ? (
          <LengthField label="Diameter" value={it.w} units={units} onCommit={(v) => resize(it, { w: v, d: v })} />
        ) : (
          <>
            <LengthField label="Width" value={it.w} units={units} onCommit={(v) => resize(it, { w: v })} />
            <LengthField label="Depth" value={it.d} units={units} onCommit={(v) => resize(it, { d: v })} />
          </>
        )}
        <LengthField label="Height" value={it.h} units={units} min={0.1} onCommit={(v) => updateItem(id, { h: v })} />
        {it.shape === 'L' ? <LengthField label="Arm" value={it.arm ?? it.d / 2} units={units} onCommit={(v) => updateItem(id, { arm: v })} /> : null}
      </div>
      <div className="grid3">
        <label className="field">
          <span>Rotation</span>
          <input
            inputMode="numeric"
            defaultValue={Math.round(it.rotation)}
            key={it.rotation}
            onBlur={(e) => {
              const v = parseFloat(e.target.value);
              if (!Number.isNaN(v)) rotateBy(id, v - it.rotation);
            }}
            onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
          />
        </label>
        <label className="check">
          <input type="checkbox" checked={ui.snapAngles} onChange={(e) => setUI({ snapAngles: e.target.checked })} />
          Snap to 15°
        </label>
      </div>
      {members.length > 1 ? (
        <button className="btn small ghost" onClick={() => ungroup(id)}>
          Ungroup so pieces move separately
        </button>
      ) : null}
      </More>
    </Panel>
  );
}

function useIsPhone() {
  const q = '(max-width: 760px)';
  const [m, setM] = useState(() => typeof matchMedia !== 'undefined' && matchMedia(q).matches);
  useEffect(() => {
    const mq = matchMedia(q);
    const f = () => setM(mq.matches);
    mq.addEventListener('change', f);
    return () => mq.removeEventListener('change', f);
  }, []);
  return m;
}

/** On a phone the size fields fold away so the plan stays visible. */
function More({ children }: { children: React.ReactNode }) {
  const phone = useIsPhone();
  const [open, setOpen] = useState(false);
  if (!phone) return <>{children}</>;
  return (
    <>
      <button className="btn small ghost more-toggle" aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? 'Hide size & name' : 'Size, name & angle'} <Icon.chevron size={16} />
      </button>
      {open ? children : null}
    </>
  );
}

function resize(it: Item, patch: Partial<Item>) {
  if (it.category === 'table' && it.groupId) {
    // treat a table resize like a swap so chairs re-space
    swapItem(it.id, { name: it.name, shape: it.shape, w: patch.w ?? it.w, d: patch.d ?? it.d, h: it.h, catalogId: undefined });
  } else updateItem(it.id, patch);
}

function WallPanel({ id }: { id: string }) {
  const doc = useStore((s) => s.doc);
  const change = useStore((s) => s.change);
  const setUI = useStore((s) => s.setUI);
  const wall = doc.plan.walls.find((w) => w.id === id);
  if (!wall) return null;
  const L = wallLength(doc.plan, wall);
  return (
    <Panel title="Wall" sub="Drag the wall to slide it; drag a corner to reshape.">
      <div className="grid3">
        <LengthField label="Length" value={L} units={doc.units} onCommit={(v) => setWallLength(id, v)} />
        <LengthField
          label="Thickness"
          value={wall.thickness}
          units={doc.units}
          onCommit={(v) =>
            change((d) => {
              const w = d.plan.walls.find((x) => x.id === id);
              if (w) w.thickness = v;
            })
          }
        />
      </div>
      <div className="actions">
        <button className="btn" onClick={() => addOpening(id, 'door')}>
          Add door
        </button>
        <button className="btn" onClick={() => addOpening(id, 'window')}>
          Add window
        </button>
        <button className="btn" onClick={() => addOpening(id, 'slider')}>
          Add sliding door
        </button>
        <button
          className="btn"
          onClick={() => {
            let vid: string | null = null;
            change((d) => {
              vid = splitWall(d.plan, id);
            });
            if (vid) setUI({ selection: { kind: 'vertex', id: vid } });
          }}
        >
          Split
        </button>
        <button className="btn danger" onClick={() => deleteWall(id)}>
          <Icon.trash size={18} /> Delete
        </button>
      </div>
    </Panel>
  );
}

function OpeningPanel({ id }: { id: string }) {
  const doc = useStore((s) => s.doc);
  const o = doc.plan.openings.find((x) => x.id === id);
  if (!o) return null;
  const name = o.kind === 'door' ? 'Door' : o.kind === 'slider' ? 'Sliding door' : 'Window';
  return (
    <Panel title={o.label ? o.label[0].toUpperCase() + o.label.slice(1) : name} sub="Drag it along its wall.">
      <div className="seg" role="group" aria-label="Type">
        {(['door', 'slider', 'window'] as const).map((k) => (
          <button key={k} className={o.kind === k ? 'on' : ''} onClick={() => updateOpening(id, { kind: k })}>
            {k === 'door' ? 'Door' : k === 'slider' ? 'Slider' : 'Window'}
          </button>
        ))}
      </div>
      <div className="grid3">
        <LengthField label="Width" value={o.width} units={doc.units} onCommit={(v) => updateOpening(id, { width: v })} />
      </div>
      <div className="actions">
        {o.kind === 'door' ? (
          <>
            <button className="btn" onClick={() => updateOpening(id, { hinge: o.hinge === 'a' ? 'b' : 'a' })}>
              Flip hinge
            </button>
            <button className="btn" onClick={() => updateOpening(id, { side: o.side === 1 ? -1 : 1 })}>
              Swing other way
            </button>
          </>
        ) : null}
        <button className="btn danger" onClick={() => deleteOpening(id)}>
          <Icon.trash size={18} /> Delete
        </button>
      </div>
    </Panel>
  );
}

function ZonePanel({ id }: { id: string }) {
  const doc = useStore((s) => s.doc);
  const change = useStore((s) => s.change);
  const setUI = useStore((s) => s.setUI);
  const z = doc.plan.zones.find((x) => x.id === id);
  if (!z) return null;
  return (
    <Panel title="Room label" sub="Drag the label to move it.">
      <TextField
        id="zone-name"
        label="Name"
        value={z.name}
        onCommit={(name) =>
          change((d) => {
            const zz = d.plan.zones.find((x) => x.id === id);
            if (zz) zz.name = name;
          })
        }
      />
      <div className="actions">
        <button
          className="btn danger"
          onClick={() => {
            change((d) => {
              d.plan.zones = d.plan.zones.filter((x) => x.id !== id);
            });
            setUI({ selection: null });
          }}
        >
          <Icon.trash size={18} /> Delete label
        </button>
      </div>
    </Panel>
  );
}

function MultiPanel({ ids }: { ids: string[] }) {
  const doc = useStore((s) => s.doc);
  const items = activeLayout(doc).items;
  const all = withGroups(items, ids);
  const locked = all.filter((m) => m.fixed).length;
  const names = ids.map((id) => items.find((i) => i.id === id)?.name).filter(Boolean) as string[];
  const preview = names.slice(0, 3).join(', ') + (names.length > 3 ? ` and ${names.length - 3} more` : '');
  const groupIds = new Set(all.map((m) => m.groupId ?? m.id));
  return (
    <Panel title={`${ids.length} pieces selected`} sub={preview}>
      <p className="hint">Drag any of them to move them all.{locked ? ` ${locked} locked piece${locked > 1 ? 's stay' : ' stays'} put.` : ''}</p>
      <div className="actions">
        <button className="btn" aria-label="Rotate all left 15°" onClick={() => rotateMany(ids, -15)}>
          <Icon.rotL size={18} /> 15°
        </button>
        <button className="btn" aria-label="Rotate all right 90°" onClick={() => rotateMany(ids, 90)}>
          <Icon.rotR size={18} /> 90°
        </button>
        <button className="btn" onClick={() => duplicateMany(ids)}>
          <Icon.copy size={18} /> Duplicate
        </button>
        {groupIds.size > 1 ? (
          <button className="btn" onClick={() => groupMany(ids)}>
            Group
          </button>
        ) : (
          <button className="btn" onClick={() => ungroup(ids[0])}>
            Ungroup
          </button>
        )}
        <button className="btn" onClick={() => setFixedMany(ids, locked < all.length)}>
          {locked < all.length ? <Icon.lock size={18} /> : <Icon.unlock size={18} />} {locked < all.length ? 'Lock' : 'Unlock'}
        </button>
        <button className="btn danger" onClick={() => deleteMany(ids)}>
          <Icon.trash size={18} /> Delete
        </button>
      </div>
    </Panel>
  );
}
