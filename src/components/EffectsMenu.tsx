import { useEffect, useRef, useState } from 'react';

/** Every effect the site can run over its pages. Only one runs at a time. */
export const EFFECTS = [
  { id: 'none', label: 'None', icon: '○' },
  { id: 'snow', label: 'Snow', icon: '❄' },
  { id: 'rain', label: 'Rain', icon: '☂' },
  { id: 'storm', label: 'Thunderstorm', icon: '⚡︎' },
  { id: 'sakura', label: 'Sakura', icon: '✿' },
  { id: 'leaves', label: 'Autumn leaves', icon: '❦' },
  { id: 'fireworks', label: 'Fireworks', icon: '✺' },
  { id: 'fireflies', label: 'Fireflies', icon: '✧' },
  { id: 'crt', label: 'CRT', icon: '▤' },
] as const;

export type Effect = (typeof EFFECTS)[number]['id'];

const STORE = 'effect';

/** The visitor's pick, remembered on this browser. Someone who had the old Snow switch on keeps their snow. */
export function useEffectChoice(): [Effect, (e: Effect) => void] {
  const [effect, setState] = useState<Effect>(() => {
    const saved = localStorage.getItem(STORE);
    if (EFFECTS.some((e) => e.id === saved)) return saved as Effect;
    return localStorage.getItem('snow') === 'on' ? 'snow' : 'none';
  });
  const set = (e: Effect) => {
    setState(e);
    localStorage.setItem(STORE, e);
    localStorage.removeItem('snow');
  };
  return [effect, set];
}

/** A button that opens the list of effects; picking one closes it. */
export function EffectsMenu({ effect, onChange }: { effect: Effect; onChange: (e: Effect) => void }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const current = EFFECTS.find((e) => e.id === effect)!;

  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setOpen(false);
      root.current?.querySelector<HTMLButtonElement>('.effects-toggle')?.focus();
    };
    document.addEventListener('pointerdown', close);
    document.addEventListener('focusin', close);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('focusin', close);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div className="effects-menu" ref={root}>
      <button
        className={`btn effects-toggle ${effect !== 'none' ? 'effects-active' : ''}`}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <span aria-hidden="true">{effect === 'none' ? '✦' : current.icon}</span>
        Effects{effect !== 'none' ? `: ${current.label}` : ''}
      </button>
      {open && (
        <div className="popover effects-list" role="menu" aria-label="Effects">
          {EFFECTS.map((e) => (
            <button
              key={e.id}
              role="menuitemradio"
              aria-checked={e.id === effect}
              className={e.id === effect ? 'picked' : ''}
              onClick={() => {
                onChange(e.id);
                setOpen(false);
              }}
            >
              <span className="effects-icon" aria-hidden="true">
                {e.icon}
              </span>
              {e.label}
              <span className="effects-check" aria-hidden="true">
                {e.id === effect ? '✓' : ''}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
