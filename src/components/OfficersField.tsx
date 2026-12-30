import { useEffect, useRef } from 'react';
import { createField, type Field, type FieldBanner, type Hour } from '../lib/officerField';
import { OFFICERS } from '../lib/officerRoster';

interface Props {
  banners: FieldBanner[];
  /** What the number on a banner is: Lv, Avg or Score. */
  unit: string;
  open: string | null;
  hour: Hour;
  /** Changes when the view should go back to the start. */
  reset: number;
  onOpen: (id: string | null) => void;
  /** No WebGL here. */
  onFail: () => void;
}

export default function OfficersField({ banners, unit, open, hour, reset, onOpen, onFail }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const tag = useRef<HTMLDivElement>(null);
  const field = useRef<Field | null>(null);
  const now = useRef({ banners, unit, open, hour, onOpen, onFail });
  now.current = { banners, unit, open, hour, onOpen, onFail };

  useEffect(() => {
    let gone = false;
    // A canvas of its own each time: a disposed WebGL context can't be started again.
    createField(canvas.current!, OFFICERS, {
      onPick: (id) => now.current.onOpen(id),
      onHover: (id, x, y) => {
        const el = tag.current;
        if (!el) return;
        el.hidden = !id;
        if (!id) return;
        const b = now.current.banners.find((n) => n.officer.id === id)!;
        el.textContent = b.level ? `${b.officer.name} · ${now.current.unit} ${b.level}` : b.officer.name;
        el.style.transform = `translate(${x}px, ${y}px) translate(-50%, -100%)`;
      },
    })
      .then((f) => {
        if (gone) return f.dispose();
        field.current = f;
        f.setHour(now.current.hour);
        f.setBanners(now.current.banners);
        f.focus(now.current.open);
        canvas.current?.classList.add('ready');
      })
      .catch((e) => {
        console.error(e);
        if (!gone) now.current.onFail();
      });
    return () => {
      gone = true;
      field.current?.dispose();
      field.current = null;
    };
  }, []);

  useEffect(() => field.current?.setBanners(banners), [banners]);
  useEffect(() => field.current?.focus(open), [open]);
  useEffect(() => field.current?.setHour(hour), [hour]);
  useEffect(() => field.current?.home(), [reset]);

  return (
    <div className="ofc-field">
      <canvas ref={canvas} role="img" aria-label="Everyone's banners on a hillside, grouped by side. The Wall view has the same as a list." />
      <div ref={tag} className="ofc-tag" hidden />
    </div>
  );
}
