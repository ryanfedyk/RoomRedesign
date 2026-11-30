import { useEffect, useMemo, useRef, useState } from 'react';
import { activeLayout, duplicateLayout, uniqueLayoutName, useStore } from '../state/store';
import { CATALOG, CATALOG_GROUPS, swapOptions, type CatalogEntry } from '../model/catalog';
import { addCustom, addFromCatalog, scaleEverything, swapItem } from '../state/actions';
import { fmtLen, fmtSize, IN, parseLen } from '../model/units';
import { Icon } from './Icons';
import { LengthField } from './fields';
import { PlanDrawing } from './PlanDrawing';
import { allWarnings } from '../model/clearance';
import { diffLayouts } from '../model/compare';
import { dist, planBounds } from '../model/geometry';
import type { Item, Shape } from '../model/types';
import { sampleDoc } from '../model/sample';
import { signIn, signOut, useCloud } from '../cloud/cloud';

function Sheet({ title, children, wide, onClose }: { title: string; children: React.ReactNode; wide?: boolean; onClose?: () => void }) {
  const setUI = useStore((s) => s.setUI);
  const close = onClose ?? (() => setUI({ sheet: null }));
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && close();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  });
  return (
    <div className="scrim" onPointerDown={(e) => e.target === e.currentTarget && close()}>
      <section className={`sheet ${wide ? 'wide' : ''}`} role="dialog" aria-label={title}>
        <header>
          <h2>{title}</h2>
          <button className="icon-btn" aria-label="Close" onClick={close}>
            <Icon.close />
          </button>
        </header>
        <div className="sheet-body">{children}</div>
      </section>
    </div>
  );
}

export function Sheets() {
  const sheet = useStore((s) => s.ui.sheet);
  switch (sheet) {
    case 'catalog':
      return <CatalogSheet />;
    case 'swap':
      return <SwapSheet />;
    case 'custom':
      return <CustomSheet />;
    case 'layouts':
      return <LayoutsSheet />;
    case 'compare':
      return <CompareSheet />;
    case 'export':
      return <ExportSheet />;
    case 'calibrate':
      return <CalibrateSheet />;
    case 'warnings':
      return <WarningsSheet />;
    case 'help':
      return <HelpSheet />;
    case 'account':
      return <AccountSheet />;
    default:
      return null;
  }
}

function entrySize(e: CatalogEntry, units: 'imperial' | 'metric') {
  if (e.note) return e.note;
  return e.shape === 'circle' ? `${fmtLen(e.w, units)} round` : fmtSize(e.w, e.d, units);
}

function CatalogSheet() {
  const units = useStore((s) => s.doc.units);
  const setUI = useStore((s) => s.setUI);
  const [q, setQ] = useState('');
  const list = q.trim() ? CATALOG.filter((c) => c.name.toLowerCase().includes(q.trim().toLowerCase())) : null;
  return (
    <Sheet title="Add to plan">
      <div className="search-row">
        <input className="search" placeholder="Search: tree, table, sofa…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search catalog" />
        <button className="btn" onClick={() => setUI({ sheet: 'custom' })}>
          Custom item…
        </button>
      </div>
      {list ? (
        <div className="cat-grid">{list.map((e) => <CatalogButton key={e.id} e={e} units={units} />)}</div>
      ) : (
        CATALOG_GROUPS.map((g) => (
          <div key={g.title}>
            <h3>{g.title}</h3>
            <div className="cat-grid">
              {CATALOG.filter((c) => g.categories.includes(c.category)).map((e) => (
                <CatalogButton key={e.id} e={e} units={units} />
              ))}
            </div>
          </div>
        ))
      )}
    </Sheet>
  );
}

function CatalogButton({ e, units }: { e: CatalogEntry; units: 'imperial' | 'metric' }) {
  return (
    <button className={`cat-item cat-${e.category}`} onClick={() => addFromCatalog(e)}>
      <span className="swatch" data-shape={e.shape} />
      <span className="cat-text">
        <b>{e.name}</b>
        <small>{entrySize(e, units)}</small>
      </span>
    </button>
  );
}

function SwapSheet() {
  const doc = useStore((s) => s.doc);
  const sel = useStore((s) => s.ui.selection);
  const units = doc.units;
  const it = sel?.kind === 'item' ? activeLayout(doc).items.find((i) => i.id === sel.id) : undefined;
  const [shape, setShape] = useState<Shape>(it?.shape ?? 'rect');
  const [w, setW] = useState(it?.w ?? 100);
  const [d, setD] = useState(it?.d ?? 100);
  if (!it) return null;
  const opts = swapOptions(it);
  const sameKind = opts.filter((o) => o.kind === it.kind);
  const rest = opts.filter((o) => o.kind !== it.kind);
  const pick = (e: CatalogEntry) =>
    swapItem(it.id, { name: keepName(it, e), shape: e.shape, w: e.w, d: e.d, h: e.h, catalogId: e.id, arm: e.arm });
  return (
    <Sheet title={`Swap ${it.name}`}>
      <p className="hint">Keeps its spot and angle. Chairs stay with a table and re-space around it.</p>
      {sameKind.length ? (
        <div className="cat-grid">
          {sameKind.map((e) => (
            <button key={e.id} className={`cat-item cat-${e.category} ${e.id === it.catalogId ? 'current' : ''}`} onClick={() => pick(e)}>
              <span className="swatch" data-shape={e.shape} />
              <span className="cat-text">
                <b>{e.name}</b>
                <small>{e.id === it.catalogId ? 'Current' : entrySize(e, units)}</small>
              </span>
            </button>
          ))}
        </div>
      ) : null}
      <h3>Custom size</h3>
      <div className="seg" role="group" aria-label="Shape">
        {(['rect', 'circle'] as const).map((s) => (
          <button key={s} className={shape === s ? 'on' : ''} onClick={() => setShape(s)}>
            {s === 'rect' ? 'Rectangle' : 'Round'}
          </button>
        ))}
      </div>
      <div className="grid3">
        <LengthField label={shape === 'circle' ? 'Diameter' : 'Width'} value={w} units={units} onCommit={setW} />
        {shape === 'rect' ? <LengthField label="Depth" value={d} units={units} onCommit={setD} /> : null}
        <button className="btn primary" onClick={() => swapItem(it.id, { name: it.name, shape, w, d: shape === 'circle' ? w : d, h: it.h })}>
          Apply size
        </button>
      </div>
      {rest.length ? (
        <>
          <h3>Other {it.category === 'table' ? 'tables' : 'options'}</h3>
          <div className="cat-grid">
            {rest.map((e) => (
              <button key={e.id} className={`cat-item cat-${e.category}`} onClick={() => pick(e)}>
                <span className="swatch" data-shape={e.shape} />
                <span className="cat-text">
                  <b>{e.name}</b>
                  <small>{entrySize(e, units)}</small>
                </span>
              </button>
            ))}
          </div>
        </>
      ) : null}
    </Sheet>
  );
}

/** Keep a personal name like "Kitchen table" when swapping a generic catalog piece. */
function keepName(it: Item, e: CatalogEntry) {
  const generic = CATALOG.some((c) => c.name === it.name);
  return generic ? e.name : it.name;
}

function CustomSheet() {
  const units = useStore((s) => s.doc.units);
  const [name, setName] = useState('');
  const [shape, setShape] = useState<Shape>('rect');
  const [w, setW] = useState(36 * IN);
  const [d, setD] = useState(24 * IN);
  const [h, setH] = useState(30 * IN);
  const [arm, setArm] = useState(30 * IN);
  return (
    <Sheet title="Custom item">
      <label className="field wide">
        <span>Name</span>
        <input value={name} placeholder="e.g. Grandma's chest" onChange={(e) => setName(e.target.value)} />
      </label>
      <div className="seg" role="group" aria-label="Shape">
        {(['rect', 'circle', 'L'] as const).map((s) => (
          <button key={s} className={shape === s ? 'on' : ''} onClick={() => setShape(s)}>
            {s === 'rect' ? 'Rectangle' : s === 'circle' ? 'Round' : 'L shape'}
          </button>
        ))}
      </div>
      <div className="grid3">
        <LengthField label={shape === 'circle' ? 'Diameter' : 'Width'} value={w} units={units} onCommit={setW} />
        {shape !== 'circle' ? <LengthField label="Depth" value={d} units={units} onCommit={setD} /> : null}
        <LengthField label="Height" value={h} units={units} onCommit={setH} />
        {shape === 'L' ? <LengthField label="Arm" value={arm} units={units} onCommit={setArm} /> : null}
      </div>
      <button className="btn primary block" onClick={() => addCustom({ name: name.trim() || 'Custom item', shape, w, d, h, arm: shape === 'L' ? arm : undefined })}>
        Add to plan
      </button>
    </Sheet>
  );
}

function LayoutsSheet() {
  const doc = useStore((s) => s.doc);
  const change = useStore((s) => s.change);
  const setUI = useStore((s) => s.setUI);
  const toast = useStore((s) => s.toast);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [confirmDel, setConfirmDel] = useState<string | null>(null);
  const [newName, setNewName] = useState('');
  const create = (name: string) => {
    const nm = uniqueLayoutName(doc, name.trim() || 'New idea');
    change((d) => {
      duplicateLayout(d, d.activeLayoutId, nm);
    });
    setUI({ sheet: null, selection: null, ghost: null });
    toast(`Made "${nm}" as a copy. Changes here won't touch the others.`);
  };
  return (
    <Sheet title="Layouts">
      <p className="hint">Each layout is its own arrangement of furniture on the same walls.</p>
      <ul className="layout-list">
        {doc.layouts.map((l) => (
          <li key={l.id} className={l.id === doc.activeLayoutId ? 'on' : ''}>
            {renaming === l.id ? (
              <input
                autoFocus
                defaultValue={l.name}
                aria-label="Layout name"
                onBlur={(e) => {
                  const v = e.target.value.trim();
                  if (v) change((d) => void (d.layouts.find((x) => x.id === l.id)!.name = v));
                  setRenaming(null);
                }}
                onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
              />
            ) : (
              <button
                className="layout-name"
                onClick={() => {
                  change((d) => void (d.activeLayoutId = l.id));
                  setUI({ sheet: null, selection: null, ghost: null });
                }}
              >
                {l.id === doc.activeLayoutId ? <Icon.check size={16} /> : <span style={{ width: 16 }} />}
                <b>{l.name}</b>
                <small>{l.items.length} pieces</small>
              </button>
            )}
            <div className="row-actions">
              <button className="btn small" onClick={() => setRenaming(l.id)}>
                Rename
              </button>
              {doc.layouts.length > 1 ? (
                confirmDel === l.id ? (
                  <button
                    className="btn small danger"
                    onClick={() => {
                      change((d) => {
                        d.layouts = d.layouts.filter((x) => x.id !== l.id);
                        if (d.activeLayoutId === l.id) d.activeLayoutId = d.layouts[0].id;
                      });
                      setConfirmDel(null);
                    }}
                  >
                    Really delete
                  </button>
                ) : (
                  <button className="btn small" onClick={() => setConfirmDel(l.id)}>
                    Delete
                  </button>
                )
              ) : null}
            </div>
          </li>
        ))}
      </ul>
      <h3>New layout from “{activeLayout(doc).name}”</h3>
      <div className="row-wrap">
        {['Christmas', 'Smaller table'].map((n) => (
          <button key={n} className="chip" onClick={() => create(n)}>
            {n}
          </button>
        ))}
      </div>
      <div className="search-row">
        <input className="search" placeholder="Name, e.g. Reading nook" value={newName} onChange={(e) => setNewName(e.target.value)} aria-label="New layout name" onKeyDown={(e) => e.key === 'Enter' && create(newName)} />
        <button className="btn primary" onClick={() => create(newName)}>
          Duplicate
        </button>
      </div>
    </Sheet>
  );
}

function MiniPlan({ items, highlight, svgRef, width = 520 }: { items: Item[]; highlight?: Map<string, string>; svgRef?: React.Ref<SVGSVGElement>; width?: number }) {
  const plan = useStore((s) => s.doc.plan);
  const units = useStore((s) => s.doc.units);
  const b = planBounds(plan);
  const pad = 30;
  const vw = b.w + pad * 2;
  const vh = b.h + pad * 2;
  const px = vw / width;
  return (
    <svg ref={svgRef} xmlns="http://www.w3.org/2000/svg" viewBox={`${b.minX - pad} ${b.minY - pad} ${vw} ${vh}`} className="mini-plan" width={width} height={(width * vh) / vw}>
      <rect x={b.minX - pad} y={b.minY - pad} width={vw} height={vh} fill="#ffffff" />
      <rect x={b.minX} y={b.minY} width={b.w} height={b.h} fill="#faf8f4" />
      <PlanDrawing plan={plan} items={items} units={units} px={px} highlight={highlight} warnings={allWarnings(plan, items)} />
    </svg>
  );
}

function CompareSheet() {
  const doc = useStore((s) => s.doc);
  const setUI = useStore((s) => s.setUI);
  const layouts = doc.layouts;
  const first = layouts.find((l) => l.name === 'Current') ?? layouts[0];
  const [leftId, setLeft] = useState(first.id === doc.activeLayoutId && layouts.length > 1 ? first.id : first.id);
  const [rightId, setRight] = useState(doc.activeLayoutId !== first.id ? doc.activeLayoutId : (layouts.find((l) => l.id !== first.id) ?? first).id);
  const L = layouts.find((l) => l.id === leftId) ?? layouts[0];
  const R = layouts.find((l) => l.id === rightId) ?? layouts[0];
  const changes = useMemo(() => diffLayouts(L.items, R.items, doc.units), [L, R, doc.units]);
  const hl = useMemo(() => {
    const m = new Map<string, string>();
    for (const c of changes) m.set(c.id, c.kind === 'added' ? '#16a34a' : c.kind === 'swapped' ? '#7c3aed' : '#ea580c');
    // highlight grouped chairs with their table
    for (const it of R.items) if (it.groupId) {
      const t = R.items.find((x) => x.groupId === it.groupId && m.has(x.id));
      if (t && !m.has(it.id)) m.set(it.id, m.get(t.id)!);
    }
    return m;
  }, [changes, R]);
  const hlLeft = useMemo(() => {
    const m = new Map<string, string>();
    for (const c of changes) if (c.kind === 'removed') m.set(c.id, '#dc2626');
    for (const it of L.items) if (it.category === 'chair' && !R.items.some((x) => x.id === it.id)) m.set(it.id, '#dc2626');
    return m;
  }, [changes, L, R]);
  return (
    <Sheet title="Compare layouts" wide>
      {layouts.length < 2 ? (
        <p className="hint">
          You only have one layout. <button className="link" onClick={() => setUI({ sheet: 'layouts' })}>Make a copy</button> to try an idea, then compare.
        </p>
      ) : null}
      <div className="compare">
        <figure>
          <select value={leftId} onChange={(e) => setLeft(e.target.value)} aria-label="Left layout">
            {layouts.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </select>
          <MiniPlan items={L.items} highlight={hlLeft} />
        </figure>
        <figure>
          <select value={rightId} onChange={(e) => setRight(e.target.value)} aria-label="Right layout">
            {layouts.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </select>
          <MiniPlan items={R.items} highlight={hl} />
        </figure>
      </div>
      <h3>
        To get from “{L.name}” to “{R.name}”
      </h3>
      {changes.length ? (
        <ol className="move-list">
          {changes.map((c) => (
            <li key={c.id} className={c.kind}>
              {c.text}
            </li>
          ))}
        </ol>
      ) : (
        <p className="hint">No differences.</p>
      )}
      <p className="legend">
        <span className="k moved" /> moved <span className="k swapped" /> swapped <span className="k added" /> added <span className="k removed" /> removed
      </p>
    </Sheet>
  );
}

function ExportSheet() {
  const doc = useStore((s) => s.doc);
  const lay = activeLayout(doc);
  const base = doc.layouts.find((l) => l.name === 'Current' && l.id !== lay.id) ?? doc.layouts.find((l) => l.id !== lay.id);
  const svgRef = useRef<SVGSVGElement>(null);
  const [png, setPng] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const changes = useMemo(() => (base ? diffLayouts(base.items, lay.items, doc.units) : []), [base, lay, doc.units]);
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const data = new XMLSerializer().serializeToString(svg);
    const img = new Image();
    const scale = 2;
    img.onload = () => {
      const c = document.createElement('canvas');
      c.width = svg.width.baseVal.value * scale;
      c.height = svg.height.baseVal.value * scale;
      const ctx = c.getContext('2d')!;
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.drawImage(img, 0, 0, c.width, c.height);
      try {
        setPng(c.toDataURL('image/png'));
      } catch {
        setPng(null);
      }
    };
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(data);
  }, [lay]);
  const text = [`${lay.name}${base ? ` (changes from ${base.name})` : ''}`, ...changes.map((c, i) => `${i + 1}. ${c.text}`)].join('\n');
  return (
    <Sheet title={`Export “${lay.name}”`} wide>
      <div className="export-hidden" aria-hidden="true">
        <MiniPlan items={lay.items} svgRef={svgRef} width={1000} />
      </div>
      {png ? <img className="export-img" src={png} alt={`Plan of ${lay.name}`} /> : <p className="hint">Rendering…</p>}
      <div className="actions">
        {png ? (
          <a className="btn primary" href={png} download={`${lay.name.replace(/[^\w-]+/g, '-')}.png`}>
            <Icon.image size={18} /> Download PNG
          </a>
        ) : null}
        <span className="hint">On a phone you can also press and hold the picture to save it.</span>
      </div>
      {base ? (
        <>
          <h3>Move list from “{base.name}”</h3>
          {changes.length ? (
            <ol className="move-list">
              {changes.map((c) => (
                <li key={c.id} className={c.kind}>
                  {c.text}
                </li>
              ))}
            </ol>
          ) : (
            <p className="hint">Same as {base.name}.</p>
          )}
          <button
            className="btn"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(text);
                setCopied(true);
              } catch {
                setCopied(false);
              }
            }}
          >
            <Icon.copy size={18} /> {copied ? 'Copied' : 'Copy move list'}
          </button>
        </>
      ) : null}
    </Sheet>
  );
}

function CalibrateSheet() {
  const doc = useStore((s) => s.doc);
  const pts = useStore((s) => s.ui.points);
  const setUI = useStore((s) => s.setUI);
  const change = useStore((s) => s.change);
  const toast = useStore((s) => s.toast);
  const measured = pts.length === 2 ? dist(pts[0], pts[1]) : 0;
  const [text, setText] = useState('');
  const real = parseLen(text, doc.units);
  const close = () => setUI({ sheet: null });
  return (
    <Sheet title="Set true scale" onClose={close}>
      {measured > 0 ? (
        <>
          <p>
            The line you drew measures <b>{fmtLen(measured, doc.units)}</b> on the plan. How long is it really?
          </p>
          <label className="field wide">
            <span>Real length (from a tape measure)</span>
            <input autoFocus value={text} placeholder={doc.units === 'imperial' ? `e.g. 2' 8" or 32` : 'e.g. 81'} onChange={(e) => setText(e.target.value)} />
          </label>
          {real ? <p className="hint">Everything will be scaled by {((real / measured) * 100).toFixed(1)}%.</p> : null}
          <button
            className="btn primary block"
            disabled={!real}
            onClick={() => {
              const k = real! / measured;
              change((d) => scaleEverything(d, k));
              setUI({ sheet: null, tool: 'select', points: [] });
              toast('Scale set. Walls and furniture now match your measurement.');
            }}
          >
            Apply scale
          </button>
        </>
      ) : (
        <p>Tap the two ends of something you can measure, like a doorway, then enter its real length.</p>
      )}
    </Sheet>
  );
}

function WarningsSheet() {
  const doc = useStore((s) => s.doc);
  const setUI = useStore((s) => s.setUI);
  const items = activeLayout(doc).items;
  const warnings = useMemo(() => allWarnings(doc.plan, items), [doc.plan, items]);
  return (
    <Sheet title={warnings.length ? `${warnings.length} thing${warnings.length > 1 ? 's' : ''} to check` : 'All clear'}>
      {warnings.length ? (
        <ul className="warn-list">
          {warnings.map((w) => (
            <li key={w.id}>
              <button
                onClick={() => {
                  const id = w.itemIds.find((i) => !items.find((x) => x.id === i)?.fixed) ?? w.itemIds[0];
                  const it = items.find((x) => x.id === id);
                  setUI((u) => {
                    const el = document.querySelector('[data-plan-canvas]') as HTMLElement | null;
                    const vw = (el?.clientWidth ?? 800) / u.view.scale;
                    const vh = (el?.clientHeight ?? 600) / u.view.scale;
                    return { sheet: null, tool: 'select', selection: { kind: 'item', id }, view: it ? { ...u.view, x: it.x - vw / 2, y: it.y - vh / 2 } : u.view };
                  });
                }}
              >
                <Icon.warn size={18} />
                <span>
                  {w.message}
                  {w.kind === 'walkway' && w.value !== undefined ? ` (${fmtLen(w.value, doc.units)}, needs 30 in)` : ''}
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p>No pieces block doors, walkways are at least 30 in, and chairs have room to pull out.</p>
      )}
      <p className="hint">Checks: overlaps, door swings, walkways under 30 in, chair pull-out room, tree within 3 ft of heat, tree vs ceiling height.</p>
    </Sheet>
  );
}

function HelpSheet() {
  const replaceDoc = useStore((s) => s.replaceDoc);
  const setUI = useStore((s) => s.setUI);
  const [confirm, setConfirm] = useState(false);
  return (
    <Sheet title="How to use it">
      <h3>Make room for a Christmas tree</h3>
      <ol>
        <li>Tap the layout name at the top, then <b>Christmas</b> to copy your current layout.</li>
        <li>Tap <b>Add</b>, then pick a tree. Change its height in the panel.</li>
        <li>Drag it into place. Red marks show blocked doors and walkways under 30 in; orange means too close to the fireplace.</li>
        <li>Move the couch or chairs to make space, then <b>Compare</b> with Current.</li>
      </ol>
      <h3>Try a smaller kitchen table</h3>
      <ol>
        <li>Make a copy called <b>Smaller table</b>.</li>
        <li>Tap the kitchen table, then <b>Swap</b>, and pick a smaller size or type your own.</li>
        <li>The green outline shows the floor you got back. Rearrange into it.</li>
      </ol>
      <h3>Tips</h3>
      <ul>
        <li>To move several pieces together, tap <b>Select several</b> (or <b>Select more</b> on a selected piece) and tap each piece, or drag a box around them. On a laptop you can also Shift-click or Shift-drag.</li>
        <li>Drag the round handle to rotate (snaps to 15°). Drag the square handle to resize.</li>
        <li>Pinch or scroll to zoom; drag empty floor to pan.</li>
        <li><b>Walls</b> mode edits walls, doors and windows, and room names: tap a name to rename or move it, or <b>Add room label</b>. <b>Measure</b> shows the distance between two taps.</li>
        <li>Stairs are in <b>Add → Stairs &amp; structure</b>; the arrow points up. To rename any piece, tap it and open <b>Size, name &amp; angle</b>.</li>
        <li>Everything saves automatically in this browser. Sign in (cloud button at the top) to keep it in the cloud and use it on several devices.</li>
      </ul>
      <h3>Start over</h3>
      {confirm ? (
        <button
          className="btn danger"
          onClick={() => {
            replaceDoc(sampleDoc());
            setUI({ sheet: null });
          }}
        >
          Yes, replace everything with the sample home
        </button>
      ) : (
        <button className="btn" onClick={() => setConfirm(true)}>
          Reset to the sample home…
        </button>
      )}
    </Sheet>
  );
}

function AccountSheet() {
  const { available, user, status, error, lastSaved } = useCloud();
  if (!available) {
    return (
      <Sheet title="Saving">
        <p>Your plans save automatically in this browser on this device.</p>
        <p className="hint">Cloud saving isn&apos;t set up for this copy of the app yet.</p>
      </Sheet>
    );
  }
  if (!user) {
    return (
      <Sheet title="Save to the cloud">
        <p>Sign in with Google to keep your plan and layouts safe and see them on your phone and laptop.</p>
        <p className="hint">Until then, everything saves in this browser only.</p>
        <button className="btn primary block" onClick={() => void signIn()}>
          Sign in with Google
        </button>
        {error ? <p className="hint">{error}</p> : null}
      </Sheet>
    );
  }
  const when = lastSaved ? new Date(lastSaved).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : null;
  return (
    <Sheet title="Cloud saving is on">
      <p>
        Signed in as <b>{user.email ?? user.name}</b>. Every change saves automatically and shows up on your other devices.
      </p>
      <p className="hint">
        {status === 'offline'
          ? 'You are offline. Changes are kept and will upload when you reconnect.'
          : status === 'error'
            ? `The last save didn't go through: ${error}`
            : status === 'saving' || status === 'loading'
              ? 'Saving…'
              : when
                ? `Last saved ${when}.`
                : 'Up to date.'}
      </p>
      <button className="btn block" onClick={() => void signOut()}>
        Sign out
      </button>
    </Sheet>
  );
}
