import { useEffect, useRef, useState } from 'react';

interface Props {
  /** Every edition, with how many issues picking it would show. */
  options: { id: number; name: string; count: number }[];
  /** Picked ids; none means all of them. */
  picked: number[];
  onChange: (picked: number[]) => void;
}

/** A dropdown of checkboxes, made to look like the selects beside it. */
export function EditionFilter({ options, picked, onChange }: Props) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setOpen(false);
      button.current?.focus();
    };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const names = options.filter((o) => picked.includes(o.id)).map((o) => o.name);
  const text = names.length === 0 ? 'Edition: All' : names.length === 1 ? names[0] : `${names.length} editions`;

  return (
    <div className="edition-filter" ref={box}>
      <button ref={button} className={`edition-button ${picked.length ? 'on' : ''}`} aria-expanded={open} title={names.join(', ') || undefined} onClick={() => setOpen(!open)}>
        <span>{text}</span>
        <svg viewBox="0 0 10 6" width="10" height="6" aria-hidden="true">
          <path d="M1 1l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.8" />
        </svg>
      </button>
      {open && (
        <div className="edition-menu" role="group" aria-label="Edition">
          {options.map((o) => (
            <label key={o.id}>
              <input type="checkbox" checked={picked.includes(o.id)} onChange={(e) => onChange(e.target.checked ? [...picked, o.id] : picked.filter((id) => id !== o.id))} />
              <span>{o.name}</span>
              <span className="muted">{o.count}</span>
            </label>
          ))}
        </div>
      )}
    </div>
  );
}
