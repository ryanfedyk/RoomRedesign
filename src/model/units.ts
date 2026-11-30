import type { Units } from './types';

export const IN = 2.54;
export const FT = 30.48;

/** Format a length in cm for display. */
export function fmtLen(cm: number, units: Units, opts: { precise?: boolean } = {}): string {
  if (units === 'metric') {
    if (Math.abs(cm) >= 100 && !opts.precise) return `${(cm / 100).toFixed(2)} m`;
    return `${Math.round(cm)} cm`;
  }
  const totalIn = Math.round(cm / IN);
  const sign = totalIn < 0 ? '-' : '';
  const abs = Math.abs(totalIn);
  const ft = Math.floor(abs / 12);
  const inch = abs % 12;
  if (ft === 0) return `${sign}${inch} in`;
  if (inch === 0) return `${sign}${ft} ft`;
  return `${sign}${ft} ft ${inch} in`;
}

/** Compact size for labels, e.g. 60×36 in or 152×91 cm. */
export function fmtSize(w: number, d: number, units: Units): string {
  if (units === 'metric') return `${Math.round(w)}×${Math.round(d)} cm`;
  return `${Math.round(w / IN)}×${Math.round(d / IN)} in`;
}

/** Short value for an input field, in the unit's natural number (inches or cm). */
export function toField(cm: number, units: Units): string {
  if (units === 'metric') return String(Math.round(cm * 10) / 10);
  const inches = Math.round((cm / IN) * 10) / 10;
  const ft = Math.floor(inches / 12);
  const rest = Math.round((inches - ft * 12) * 10) / 10;
  if (ft === 0) return `${rest}"`;
  if (rest === 0) return `${ft}'`;
  return `${ft}' ${rest}"`;
}

/**
 * Parse what a person types into a length field.
 * Imperial accepts: 63, 63in, 63", 5', 5ft, 5' 3", 5ft 3in, 5.25ft, 5 3 (feet inches).
 * Metric accepts: 160, 160cm, 1.6m.
 */
export function parseLen(input: string, units: Units): number | null {
  const s = input.trim().toLowerCase().replace(/,/g, '.');
  if (!s) return null;
  const num = '(\\d+(?:\\.\\d+)?|\\.\\d+)';
  let m: RegExpMatchArray | null;
  if ((m = s.match(new RegExp(`^${num}\\s*(mm|cm|m)$`)))) {
    const v = parseFloat(m[1]);
    return m[2] === 'mm' ? v / 10 : m[2] === 'm' ? v * 100 : v;
  }
  if ((m = s.match(new RegExp(`^${num}\\s*(?:'|ft|feet|foot)\\s*(?:${num}\\s*(?:"|in|inch|inches|'')?)?$`)))) {
    const ft = parseFloat(m[1]);
    const inch = m[2] ? parseFloat(m[2]) : 0;
    return ft * FT + inch * IN;
  }
  if ((m = s.match(new RegExp(`^${num}\\s*(?:"|in|inch|inches|'')$`)))) return parseFloat(m[1]) * IN;
  if (units === 'imperial' && (m = s.match(new RegExp(`^${num}\\s+${num}$`)))) {
    return parseFloat(m[1]) * FT + parseFloat(m[2]) * IN;
  }
  if ((m = s.match(new RegExp(`^${num}$`)))) {
    const v = parseFloat(m[1]);
    return units === 'metric' ? v : v * IN;
  }
  return null;
}

export function fmtArea(cm2: number, units: Units): string {
  if (units === 'metric') return `${(cm2 / 10000).toFixed(1)} m²`;
  return `${Math.round(cm2 / (FT * FT))} sq ft`;
}
