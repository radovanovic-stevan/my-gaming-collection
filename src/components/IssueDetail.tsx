import { useEffect } from 'react';
import type { ChecklistItem, ChecklistSeries, IssueInfo } from '../types';
import { formatDate } from '../lib/format';
import { Gallery } from './Gallery';

interface Props {
  series: ChecklistSeries;
  item: ChecklistItem;
  info?: IssueInfo;
  onClose: () => void;
  onPrev?: () => void;
  onNext?: () => void;
  /** Marks it owned or missing; only while editing locally. */
  onToggle?: () => void;
}

/** The small copy of a cover, for the grid. */
export const smallCover = (file: string) => `${file}-s.webp`;
export const issueCover = (file: string) => `dylan-dog/${file}`;

export function IssueDetail({ series, item, info, onClose, onPrev, onNext, onToggle }: Props) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowLeft') onPrev?.();
      if (e.key === 'ArrowRight') onNext?.();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, onPrev, onNext]);

  const name = series.kind === 'numbers' ? `${series.name} ${item.label}` : series.name;
  const title = series.kind === 'numbers' ? (info?.title ?? `No. ${item.label}`) : item.label;
  const images = (info?.covers ?? []).map((c) => `${issueCover(c)}.webp`);
  const rows: [string, string | undefined][] = [
    ['Released', info?.date && formatDate(info.date)],
    ['Story', info?.writer],
    ['Art', info?.artist],
    ['Cover', info?.coverArtist],
  ];

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal detail issue-detail" role="dialog" aria-modal="true" aria-label={`${name}: ${title}`} onClick={(e) => e.stopPropagation()}>
        <button className="modal-close icon-btn" onClick={onClose} aria-label="Close">
          ×
        </button>
        <div className="detail-cover">
          <Gallery item={{ id: series.id, title: `${name} ${title}`, images, cover: images[0] ?? null }} placeholder={<div className="cover issue-blank">{item.label}</div>} />
        </div>
        <div className="detail-info">
          <span className="eyebrow">{name}</span>
          <h2 className="detail-title">{title}</h2>
          <p className={`issue-state ${item.owned ? 'owned' : ''}`}>{item.owned ? 'Owned' : 'Missing'}</p>
          <dl className="detail-list">
            {rows.map(
              ([label, value]) =>
                value && (
                  <div key={label}>
                    <dt>{label}</dt>
                    <dd>{value}</dd>
                  </div>
                ),
            )}
          </dl>
          {info && (
            <a href={info.url} target="_blank" rel="noreferrer">
              Veseli četvrtak ↗
            </a>
          )}
          <div className="detail-actions">
            <div className="detail-nav">
              <button className="btn" onClick={onPrev} disabled={!onPrev}>
                ← Prev
              </button>
              <button className="btn" onClick={onNext} disabled={!onNext}>
                Next →
              </button>
            </div>
            {onToggle && (
              <button className="btn" onClick={onToggle}>
                Mark as {item.owned ? 'missing' : 'owned'}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
