import { useEffect, useState } from 'react';
import type { Units } from '../model/types';
import { parseLen, toField } from '../model/units';

/** A length input that shows feet/inches or cm and accepts free typing ("5' 3", "63in", "160cm"). */
export function LengthField({ label, value, units, onCommit, min = 1, id }: { label: string; value: number; units: Units; onCommit: (cm: number) => void; min?: number; id?: string }) {
  const [text, setText] = useState(toField(value, units));
  const [bad, setBad] = useState(false);
  useEffect(() => {
    setText(toField(value, units));
    setBad(false);
  }, [value, units]);
  const commit = () => {
    const v = parseLen(text, units);
    if (v === null || v < min) {
      setBad(true);
      return;
    }
    setBad(false);
    if (Math.abs(v - value) > 0.01) onCommit(v);
    else setText(toField(value, units));
  };
  return (
    <label className={`field ${bad ? 'bad' : ''}`}>
      <span>{label}</span>
      <input
        id={id}
        inputMode="text"
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
        }}
      />
    </label>
  );
}

export function TextField({ label, value, onCommit, id }: { label: string; value: string; onCommit: (v: string) => void; id?: string }) {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  return (
    <label className="field wide">
      <span>{label}</span>
      <input
        id={id}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => text.trim() && text !== value && onCommit(text.trim())}
        onKeyDown={(e) => {
          if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
        }}
      />
    </label>
  );
}
