import { m } from '../paraglide/messages.js';
import { useLayoutEffect, useRef } from 'react';
import { SavedItemVisual } from './saved-item';
import { audienceLabel, type RecordAudience } from '../library/record-audience';
import { RecordVisibility } from '../library/record-visibility';
import type { FavoriteEntry } from './contract';

export function LinkVisibility({
  entry,
  title,
  busy,
  onChange,
}: {
  entry: FavoriteEntry;
  title: string;
  busy: boolean;
  onChange?: ((audience: RecordAudience) => void) | undefined;
}) {
  const requested = useRef(false);
  const control = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const row = control.current;
    if (busy || !row || !requested.current) return;
    requested.current = false;
    if (document.activeElement === document.body)
      (row.querySelector<HTMLButtonElement>('button:enabled') ?? row).focus();
  }, [busy, entry]);
  if (!onChange || (!entry.target && entry.audience === 'private'))
    return (
      <span ref={control} tabIndex={-1} className="text-sm text-muted-foreground">
        {audienceLabel(entry.audience)}
      </span>
    );
  return (
    <span ref={control} tabIndex={-1}>
      <RecordVisibility
        key={entry.audience}
        id={entry.id}
        title={title}
        visual={<SavedItemVisual target={entry.target} />}
        detail={m.favorites_heading()}
        value={entry.audience}
        disabled={busy}
        onSave={(audience) => {
          if (!busy && audience !== entry.audience && (entry.target || audience === 'private')) {
            requested.current = true;
            onChange(audience);
          }
        }}
      />
    </span>
  );
}
