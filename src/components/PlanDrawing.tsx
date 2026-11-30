import { memo } from 'react';
import type { Item, Plan, Units } from '../model/types';
import { itemOutlineLocal, openingGeom, wallEnds, type Poly } from '../model/geometry';
import type { PlanWarning } from '../model/clearance';
import { fmtLen, fmtSize } from '../model/units';

export const COLORS: Record<string, { fill: string; stroke: string }> = {
  seating: { fill: '#cdd9ec', stroke: '#516b93' },
  chair: { fill: '#cdd9ec', stroke: '#516b93' },
  table: { fill: '#ead7b7', stroke: '#94713f' },
  storage: { fill: '#ddd4c8', stroke: '#7f6f5c' },
  bed: { fill: '#e2dcef', stroke: '#6c5f8e' },
  kitchen: { fill: '#e4e4e0', stroke: '#7d7d78' },
  bath: { fill: '#e4ecef', stroke: '#6f858c' },
  decor: { fill: '#b9d8b4', stroke: '#4f7d4a' },
  rug: { fill: '#f1e6d4', stroke: '#c4ab86' },
  tree: { fill: '#2f7a4c', stroke: '#1d5232' },
  heat: { fill: '#f4cdb8', stroke: '#bb5328' },
  custom: { fill: '#f3e3a3', stroke: '#9b8226' },
  structure: { fill: '#e9e6df', stroke: '#55524c' },
};

export const WALL = '#26282b';
export const FLOOR = '#faf8f4';
export const SELECT = '#2563eb';
export const DANGER = '#dc2626';
export const GOOD = '#16a34a';

const pts = (p: Poly) => p.map((q) => `${q.x.toFixed(1)},${q.y.toFixed(1)}`).join(' ');

/** Furniture glyph in local coordinates (front = -y, back = +y). */
function Glyph({ it, stroke, sw }: { it: Item; stroke: string; sw: number }) {
  const { w, d } = it;
  const k = it.kind;
  if (k === 'stairs' || k === 'stairs-l') return <StairGlyph it={it} stroke={stroke} sw={sw} />;
  if (it.shape !== 'rect') return null;
  if (k === 'sofa' || k === 'armchair') {
    const back = Math.min(d * 0.28, 9 * 2.54);
    const arm = Math.min(w * 0.14, 6 * 2.54);
    return (
      <g fill="none" stroke={stroke} strokeWidth={sw * 0.8} opacity={0.8}>
        <rect x={-w / 2} y={d / 2 - back} width={w} height={back} rx={2} />
        <rect x={-w / 2} y={-d / 2} width={arm} height={d - back} rx={2} />
        <rect x={w / 2 - arm} y={-d / 2} width={arm} height={d - back} rx={2} />
      </g>
    );
  }
  if (k === 'dining-chair' || k === 'office-chair') {
    const back = d * 0.22;
    return <rect x={-w / 2} y={d / 2 - back} width={w} height={back} fill={stroke} opacity={0.45} />;
  }
  if (k === 'bed') {
    const ph = Math.min(d * 0.14, 20 * 2.54);
    return (
      <g fill="#fff" stroke={stroke} strokeWidth={sw * 0.8} opacity={0.9}>
        <rect x={-w / 2 + w * 0.06} y={-d / 2 + d * 0.04} width={w * 0.4} height={ph} rx={4} />
        <rect x={w * 0.04} y={-d / 2 + d * 0.04} width={w * 0.4} height={ph} rx={4} />
      </g>
    );
  }
  if (k === 'sink' || k === 'vanity') {
    return <ellipse cx={0} cy={0} rx={w * 0.3} ry={d * 0.28} fill="#fff" stroke={stroke} strokeWidth={sw * 0.8} />;
  }
  if (k === 'toilet') {
    return (
      <g fill="#fff" stroke={stroke} strokeWidth={sw * 0.8}>
        <rect x={-w / 2} y={d / 2 - d * 0.3} width={w} height={d * 0.3} rx={2} />
        <ellipse cx={0} cy={-d * 0.1} rx={w * 0.42} ry={d * 0.32} />
      </g>
    );
  }
  if (k === 'range' || k === 'cooktop') {
    const r = Math.min(w, d) * 0.15;
    return (
      <g fill="none" stroke={stroke} strokeWidth={sw * 0.8}>
        {[-1, 1].map((sx) => [-1, 1].map((sy) => <circle key={`${sx}${sy}`} cx={(sx * w) / 4} cy={(sy * d) / 4} r={r} />))}
      </g>
    );
  }
  if (k === 'fireplace') {
    return <rect x={-w * 0.3} y={-d / 2} width={w * 0.6} height={d * 0.55} fill="#7a3416" opacity={0.6} />;
  }
  if (k === 'rug') {
    return <rect x={-w / 2 + 6} y={-d / 2 + 6} width={w - 12} height={d - 12} fill="none" stroke={stroke} strokeWidth={sw * 0.6} strokeDasharray={`${sw * 3} ${sw * 2}`} />;
  }
  if (k === 'shelf' || k === 'tv-stand' || k === 'sideboard') {
    return <line x1={-w / 2} y1={0} x2={w / 2} y2={0} stroke={stroke} strokeWidth={sw * 0.6} opacity={0.6} />;
  }
  return null;
}

/** Treads every ~10 in and an arrow pointing up the stairs (local -y is "up"). */
function StairGlyph({ it, stroke, sw }: { it: Item; stroke: string; sw: number }) {
  const { w, d } = it;
  const tread = 10 * 2.54;
  const lines: JSX.Element[] = [];
  if (it.shape === 'L') {
    const arm = Math.min(it.arm ?? w / 2, w, d);
    // vertical run (left arm), then the landing, then the horizontal run (bottom arm) to the right
    for (let y = -d / 2 + tread; y < d / 2 - arm; y += tread) lines.push(<line key={'v' + y} x1={-w / 2} y1={y} x2={-w / 2 + arm} y2={y} />);
    for (let x = -w / 2 + arm + tread; x < w / 2; x += tread) lines.push(<line key={'h' + x} x1={x} y1={d / 2 - arm} x2={x} y2={d / 2} />);
    const cx = -w / 2 + arm / 2;
    const cy = d / 2 - arm / 2;
    return (
      <g stroke={stroke} strokeWidth={sw * 0.8} fill="none">
        {lines}
        <path d={`M ${w / 2 - tread} ${cy} L ${cx} ${cy} L ${cx} ${-d / 2 + tread}`} strokeWidth={sw * 1.4} />
        <path d={`M ${cx - 5} ${-d / 2 + tread + 7} L ${cx} ${-d / 2 + tread} L ${cx + 5} ${-d / 2 + tread + 7}`} strokeWidth={sw * 1.4} />
      </g>
    );
  }
  for (let y = -d / 2 + tread; y < d / 2; y += tread) lines.push(<line key={y} x1={-w / 2} y1={y} x2={w / 2} y2={y} />);
  return (
    <g stroke={stroke} strokeWidth={sw * 0.8} fill="none">
      {lines}
      <line x1={0} y1={d / 2 - tread / 2} x2={0} y2={-d / 2 + tread / 2} strokeWidth={sw * 1.4} />
      <path d={`M ${-6} ${-d / 2 + tread / 2 + 8} L 0 ${-d / 2 + tread / 2} L 6 ${-d / 2 + tread / 2 + 8}`} strokeWidth={sw * 1.4} />
    </g>
  );
}

function TreeGlyph({ it, sw }: { it: Item; sw: number }) {
  const r = Math.max(it.w, it.d) / 2;
  const spokes = 8;
  return (
    <g>
      {it.ring ? (
        <circle r={r + it.ring} fill="#f5e7c6" fillOpacity={0.6} stroke="#c9952b" strokeWidth={sw} strokeDasharray={`${sw * 4} ${sw * 3}`} />
      ) : null}
      <circle r={r} fill="#2f7a4c" stroke="#1d5232" strokeWidth={sw * 1.2} />
      <circle r={r * 0.62} fill="#3d9160" />
      <circle r={r * 0.3} fill="#4fa673" />
      {Array.from({ length: spokes }, (_, i) => {
        const a = (i / spokes) * Math.PI * 2;
        return <line key={i} x1={0} y1={0} x2={Math.cos(a) * r * 0.95} y2={Math.sin(a) * r * 0.95} stroke="#1d5232" strokeWidth={sw * 0.7} opacity={0.5} />;
      })}
      <circle r={r * 0.09} fill="#f2c14e" />
    </g>
  );
}

export interface DrawingProps {
  plan: Plan;
  items: Item[];
  units: Units;
  /** cm per screen pixel, used for stroke widths and text sizes. */
  px: number;
  warnings?: PlanWarning[];
  selectedIds?: Set<string>;
  highlight?: Map<string, string>; // item id → stroke colour (compare view)
  dimItems?: boolean;
  showLabels?: boolean;
  interactive?: boolean;
}

export const PlanDrawing = memo(function PlanDrawing({
  plan,
  items,
  units,
  px,
  warnings = [],
  selectedIds,
  highlight,
  dimItems,
  showLabels = true,
  interactive,
}: DrawingProps) {
  const sw = px * 1.2;
  const warnIds = new Set(warnings.filter((w) => w.kind === 'overlap' || w.kind === 'door' || w.kind === 'heat' || w.kind === 'ceiling').flatMap((w) => w.itemIds));
  const sorted = [...items].sort((a, b) => layer(a) - layer(b));
  const fs = 11 * px;
  return (
    <g>
      {/* furniture */}
      <g opacity={dimItems ? 0.45 : 1}>
        {sorted.map((it) => {
          const c = COLORS[it.category] ?? COLORS.custom;
          const sel = selectedIds?.has(it.id);
          const hl = highlight?.get(it.id);
          const stroke = sel ? SELECT : warnIds.has(it.id) ? DANGER : hl ?? c.stroke;
          const swk = sel || warnIds.has(it.id) || hl ? sw * 2 : sw;
          const hit = interactive && !dimItems ? { 'data-hit': 'item', 'data-id': it.id } : {};
          return (
            <g key={it.id} transform={`translate(${it.x.toFixed(2)} ${it.y.toFixed(2)}) rotate(${it.rotation})`} {...hit} style={interactive && !dimItems ? { cursor: it.fixed ? 'pointer' : 'move' } : undefined}>
              {it.category === 'tree' ? (
                <>
                  <TreeGlyph it={it} sw={sw} />
                  {sel || warnIds.has(it.id) || hl ? <circle r={Math.max(it.w, it.d) / 2} fill="none" stroke={stroke} strokeWidth={swk} /> : null}
                </>
              ) : it.shape === 'circle' ? (
                <circle r={Math.max(it.w, it.d) / 2} fill={c.fill} stroke={stroke} strokeWidth={swk} />
              ) : (
                <polygon points={pts(itemOutlineLocal(it))} fill={c.fill} stroke={stroke} strokeWidth={swk} strokeLinejoin="round" opacity={it.category === 'rug' ? 0.85 : 1} />
              )}
              <Glyph it={it} stroke={c.stroke} sw={sw} />
              {it.confidence !== undefined && it.confidence < 0.6 ? (
                <polygon points={pts(itemOutlineLocal(it))} fill="none" stroke="#f59e0b" strokeWidth={sw * 2} strokeDasharray={`${sw * 4} ${sw * 3}`} />
              ) : null}
            </g>
          );
        })}
      </g>

      {/* walls */}
      <g>
        {plan.walls.map((w) => {
          const e = wallEnds(plan, w);
          if (!e) return null;
          return (
            <line
              key={w.id}
              x1={e[0].x}
              y1={e[0].y}
              x2={e[1].x}
              y2={e[1].y}
              stroke={selectedIds?.has(w.id) ? SELECT : WALL}
              strokeWidth={w.thickness}
              strokeLinecap="square"
            />
          );
        })}
      </g>

      {/* openings */}
      <g>
        {plan.openings.map((o) => {
          const g = openingGeom(plan, o);
          if (!g) return null;
          const sel = selectedIds?.has(o.id);
          const col = sel ? SELECT : '#4b5563';
          const nx = g.u.y;
          const ny = -g.u.x;
          const t = g.thickness / 2 + 0.5;
          const gap: Poly = [
            { x: g.start.x + nx * t, y: g.start.y + ny * t },
            { x: g.end.x + nx * t, y: g.end.y + ny * t },
            { x: g.end.x - nx * t, y: g.end.y - ny * t },
            { x: g.start.x - nx * t, y: g.start.y - ny * t },
          ];
          return (
            <g key={o.id}>
              <polygon points={pts(gap)} fill={o.kind === 'window' ? '#d6ebf7' : FLOOR} stroke={o.kind === 'window' ? col : 'none'} strokeWidth={sw} />
              {o.kind === 'window' ? <line x1={g.start.x} y1={g.start.y} x2={g.end.x} y2={g.end.y} stroke={col} strokeWidth={sw} /> : null}
              {o.kind === 'slider' ? (
                <>
                  <line x1={g.start.x + nx * 2} y1={g.start.y + ny * 2} x2={g.center.x + g.u.x * 4 + nx * 2} y2={g.center.y + g.u.y * 4 + ny * 2} stroke={col} strokeWidth={sw * 2} />
                  <line x1={g.center.x - g.u.x * 4 - nx * 2} y1={g.center.y - g.u.y * 4 - ny * 2} x2={g.end.x - nx * 2} y2={g.end.y - ny * 2} stroke={col} strokeWidth={sw * 2} />
                </>
              ) : null}
              {o.kind === 'door' && g.swing && g.leafTip ? (
                <>
                  <polygon points={pts(g.swing)} fill={sel ? '#dbeafe' : '#eef0f3'} fillOpacity={0.7} stroke="none" />
                  <path
                    d={`M ${g.latch.x} ${g.latch.y} A ${o.width} ${o.width} 0 0 ${arcSweep(g)} ${g.leafTip.x} ${g.leafTip.y}`}
                    fill="none"
                    stroke={col}
                    strokeWidth={sw}
                    strokeDasharray={`${sw * 3} ${sw * 2}`}
                  />
                  <line x1={g.hinge.x} y1={g.hinge.y} x2={g.leafTip.x} y2={g.leafTip.y} stroke={col} strokeWidth={sw * 2.2} />
                </>
              ) : null}
            </g>
          );
        })}
      </g>

      {/* zone names */}
      {showLabels ? (
        <g pointerEvents="none">
          {plan.zones.map((z) => (
            <text key={z.id} x={z.x} y={z.y} fontSize={fs * 1.25} fill="#9a958b" textAnchor="middle" dominantBaseline="middle" fontWeight={600} letterSpacing={px * 0.5}>
              {z.name}
            </text>
          ))}
        </g>
      ) : null}

      {/* item labels (never rotated, so they stay readable) */}
      {showLabels ? (
        <g pointerEvents="none">
          {sorted.map((it) => {
            const size = Math.min(it.w, it.d) / px;
            // in a selected group, only the table gets the big label
            const sel = selectedIds?.has(it.id) && !(it.groupId && it.category === 'chair');
            if (!sel && (size < 26 || Math.max(it.w, it.d) / px < 56)) return null;
            if (it.category === 'rug' && !sel) return null;
            const dark = it.category === 'tree';
            return (
              <g key={it.id}>
                <text
                  x={it.x}
                  y={it.y + (sel ? -fs * 0.6 : 0)}
                  fontSize={fs}
                  textAnchor="middle"
                  dominantBaseline="middle"
                  fill={dark ? '#fff' : '#2b2b2b'}
                  stroke={dark ? '#1d5232' : FLOOR}
                  strokeWidth={px * 3}
                  paintOrder="stroke"
                  fontWeight={600}
                >
                  {shortName(it.name)}
                </text>
                {sel ? (
                  <text x={it.x} y={it.y + fs * 0.7} fontSize={fs * 0.9} textAnchor="middle" dominantBaseline="middle" fill="#374151" stroke={FLOOR} strokeWidth={px * 3} paintOrder="stroke">
                    {it.shape === 'circle' ? `${fmtLen(it.w, units)} round` : fmtSize(it.w, it.d, units)}
                  </text>
                ) : null}
              </g>
            );
          })}
        </g>
      ) : null}
    </g>
  );
});

function arcSweep(g: ReturnType<typeof openingGeom>): 0 | 1 {
  if (!g || !g.leafTip) return 1;
  const a = { x: g.latch.x - g.hinge.x, y: g.latch.y - g.hinge.y };
  const b = { x: g.leafTip.x - g.hinge.x, y: g.leafTip.y - g.hinge.y };
  return a.x * b.y - a.y * b.x > 0 ? 1 : 0;
}

function layer(it: Item) {
  if (it.category === 'rug') return 0;
  if (it.category === 'chair') return 1;
  if (it.category === 'kitchen' && it.kind === 'counter') return 1;
  if (it.kind === 'sink' || it.kind === 'cooktop') return 3; // drawn on top of islands and counters
  return 2;
}

function shortName(n: string) {
  return n.length > 22 ? n.slice(0, 20) + '…' : n;
}

export function WarningMarks({ warnings, px, units }: { warnings: PlanWarning[]; px: number; units: Units }) {
  const sw = px * 1.5;
  return (
    <g pointerEvents="none">
      {warnings.map((w) => {
        if (w.area) {
          return <polygon key={w.id} points={pts(w.area)} fill={w.kind === 'chair' ? '#f59e0b' : DANGER} fillOpacity={0.22} stroke={w.kind === 'chair' ? '#d97706' : DANGER} strokeWidth={sw} />;
        }
        if (w.line) {
          const [a, b] = w.line;
          const mx = (a.x + b.x) / 2;
          const my = (a.y + b.y) / 2;
          const col = w.kind === 'heat' ? '#ea580c' : DANGER;
          return (
            <g key={w.id}>
              <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={col} strokeWidth={sw * 1.6} strokeDasharray={`${sw * 3} ${sw * 2}`} />
              <circle cx={a.x} cy={a.y} r={px * 3} fill={col} />
              <circle cx={b.x} cy={b.y} r={px * 3} fill={col} />
              {w.value !== undefined ? (
                <text x={mx} y={my} fontSize={px * 11} textAnchor="middle" dominantBaseline="middle" fill="#fff" stroke={col} strokeWidth={px * 7} paintOrder="stroke" fontWeight={700} strokeLinejoin="round">
                  {fmtLen(w.value, units)}
                </text>
              ) : null}
            </g>
          );
        }
        return null;
      })}
    </g>
  );
}
