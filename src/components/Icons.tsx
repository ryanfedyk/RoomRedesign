const P = (d: string) => (props: { size?: number }) => (
  <svg width={props.size ?? 20} height={props.size ?? 20} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={d} />
  </svg>
);

export const Icon = {
  select: P('M5 3l13 8-6 1.5L9 19z'),
  walls: P('M3 21V3h18v18H3zM3 12h9M12 3v9'),
  measure: P('M3 17L17 3l4 4L7 21zM7 13l2 2M10 10l2 2M13 7l2 2'),
  plus: P('M12 5v14M5 12h14'),
  undo: P('M9 14L4 9l5-5M4 9h10a6 6 0 010 12h-3'),
  redo: P('M15 14l5-5-5-5M20 9H10a6 6 0 000 12h3'),
  chevron: P('M6 9l6 6 6-6'),
  more: P('M5 12h.01M12 12h.01M19 12h.01'),
  close: P('M6 6l12 12M18 6L6 18'),
  fit: P('M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5'),
  compare: P('M3 4h7v16H3zM14 4h7v16h-7z'),
  image: P('M4 5h16v14H4zM4 15l5-5 4 4 3-3 4 4'),
  warn: P('M12 3l10 18H2zM12 10v5M12 18h.01'),
  check: P('M5 12l5 5 9-10'),
  trash: P('M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13'),
  copy: P('M8 8h12v12H8zM4 16V4h12'),
  lock: P('M6 11h12v9H6zM8 11V8a4 4 0 018 0v3'),
  unlock: P('M6 11h12v9H6zM8 11V8a4 4 0 017.5-2'),
  swap: P('M7 7h13l-4-4M17 17H4l4 4'),
  rotL: P('M4 4v6h6M5 10a8 8 0 112 6'),
  rotR: P('M20 4v6h-6M19 10a8 8 0 10-2 6'),
  tree: P('M12 2l6 9h-4l5 7H5l5-7H6zM12 18v4'),
  table: P('M3 8h18M5 8v12M19 8v12M3 8l2-3h14l2 3'),
  cloud: P('M7 18a5 5 0 01-.5-9.97A6 6 0 0118 9a4.5 4.5 0 01-.5 9z'),
  cloudOff: P('M3 3l18 18M7 18a5 5 0 01-1.6-9.7M10 6.3A6 6 0 0118 9a4.5 4.5 0 012.3 8.2M17 18H7'),
  multi: P('M3 3h8v8H3zM13 13h8v8h-8zM15 3h6v6M3 15v6h6'),
  help: P('M9 9a3 3 0 115 2c-1 1-2 1.5-2 3M12 18h.01'),
  ruler: P('M3 7h18v10H3zM7 7v4M11 7v3M15 7v4M19 7v3'),
};
