import { useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../paraglide/messages.js';
import { CollectionAudience } from './bulk-collection-audience';
import { CollectionMoveChooser } from './collections/editor/collection-move-chooser';
import type { CollectionDestination } from './collections/reader/collection-read';
import { captureBulkAddDestination, type BulkAddCapture, type BulkAddSelection } from './bulk-add-selection';

/** Destination capture only; the receiving native preview is supplied by the enclosing journey. */
export function BulkAddDestination({
  selection,
  current,
  disabled = false,
  onCapture,
}: {
  selection: BulkAddSelection;
  /** Must retain the originating viewer, exposure and locale episode. */
  current: () => boolean;
  disabled?: boolean;
  onCapture: (capture: BulkAddCapture) => void;
}) {
  const [destination, setDestination] = useState<CollectionDestination | null>(null);
  const [captured, setCaptured] = useState<BulkAddCapture | null>(null);
  const submitted = useRef(false);
  const selectionKey = JSON.stringify(selection.subjects);
  const selectionKeyRef = useRef(selectionKey);
  const [selectionEpoch, setSelectionEpoch] = useState(0);
  useLayoutEffect(() => {
    if (selectionKeyRef.current === selectionKey) return;
    selectionKeyRef.current = selectionKey;
    if (!submitted.current) {
      setDestination(null);
      setCaptured(null);
      setSelectionEpoch((epoch) => epoch + 1);
    }
  }, [selectionKey]);
  const chooserCurrent = () => current() && !submitted.current && selectionKeyRef.current === selectionKey;
  function capture(event: FormEvent) {
    event.preventDefault();
    if (disabled || !chooserCurrent() || !destination) return;
    const value = captureBulkAddDestination(selection, destination);
    if (!value) {
      setDestination(null);
      return;
    }
    submitted.current = true;
    setCaptured(value);
    onCapture(value);
  }
  if (!current()) return null;
  const selected = captured?.destination ?? destination;
  return (
    <form onSubmit={capture} aria-label={m.library_bulk_add_destination()} className="min-w-0 space-y-3">
      <h2 className="font-semibold">{m.library_bulk_add_destination()}</h2>
      <p>{m.library_bulk_add_loaded({ count: captured?.subjects.length ?? selection.subjects.length })}</p>
      <CollectionMoveChooser
        key={selectionEpoch}
        sourceId=""
        placement={false}
        disabled={disabled || submitted.current}
        current={chooserCurrent}
        onChange={(choice) => {
          if (chooserCurrent()) setDestination(choice?.destination ?? null);
        }}
      />
      {selected ? (
        <p role="status" className="flex flex-wrap items-baseline gap-x-3 [overflow-wrap:anywhere]">
          {m.library_bulk_add_captured_destination({ title: selected.title })}
          <CollectionAudience visibility={selected.visibility} previewed={false} />
        </p>
      ) : null}
      <Button className="ui-control" type="submit" disabled={disabled || submitted.current || !destination}>
        {m.library_bulk_add_review()}
      </Button>
    </form>
  );
}
