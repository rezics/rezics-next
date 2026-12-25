import { useEffect, useState } from 'react';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { readCopyDetailCurrent } from './copies-actions';
import { copiesAddress, sameCopiesAddress } from './copies-query';
import type { CopyItem } from './copies-read';
import { CopyTextReader } from './copy-inventory-review/text-reader';
import type { LoansOrigin } from './loan-intent';
import type { LoanItem } from './loan-reading';
import { LibraryTitle } from './title';

type Holding = Pick<CopyItem, 'location' | 'note' | 'source' | 'subject'>;

type Lookup = Holding | 'changed' | 'unavailable';

/** Only the inspected loan can ask for private holding details. A later copy revision needs fresh review. */
export function useLoanHolding(
  item: LoanItem | undefined,
  { viewer, isCurrent }: LoansOrigin,
  inspectedCopy?: CopyItem,
) {
  const locale = getLocale();
  const [read, setRead] = useState<{ item: LoanItem; isCurrent: LoansOrigin['isCurrent']; holding: Lookup }>();
  const allowed =
    item &&
    item.copy.state === 'available' &&
    item.loan.copyId === item.copy.id &&
    (item.copy.context.state === 'available' || item.copy.context.state === 'unsupported') &&
    (inspectedCopy || (viewer && isCurrent('copy.get')));
  useEffect(() => {
    if (!allowed || !item || inspectedCopy) return;
    const controller = new AbortController();
    const id = item.copy.id;
    function settle(holding: Lookup) {
      if (!controller.signal.aborted && isCurrent('copy.get') && item) setRead({ item, isCurrent, holding });
    }
    void readCopyDetailCurrent({ data: { id }, signal: controller.signal })
      .then((value) => {
        if (
          value.sessionSubject !== viewer ||
          value.id !== id ||
          !sameCopiesAddress(value.requested, copiesAddress({}, locale)) ||
          !value.result.ok ||
          value.result.copy.id !== id
        )
          return settle('unavailable');
        if (value.result.copy.revision !== item.copy.revision) return settle('changed');
        const { location, note, source, subject } = value.result.copy;
        settle({ location, note, source, subject });
      })
      .catch(() => settle('unavailable'));
    return () => controller.abort();
  }, [allowed, inspectedCopy, isCurrent, item, locale, viewer]);
  if (!allowed || !item) return null;
  const holding = inspectedCopy
    ? inspectedCopy.id !== item.copy.id
      ? 'unavailable'
      : inspectedCopy.revision !== item.copy.revision
        ? 'changed'
        : inspectedCopy
    : read?.item === item && read.isCurrent === isCurrent
      ? read.holding
      : 'loading';
  if (typeof holding === 'string') return holding;
  const { subject } = holding;
  const listed = item.copy.holding?.subject;
  if (listed && (!subject || listed.id !== subject.id)) return 'unavailable';
  return (
    <HoldingDetails holding={holding} showTitle={!item.copy.holding && item.copy.context.state === 'unsupported'} />
  );
}

export function HoldingDetails({ holding, showTitle = false }: { holding: Holding; showTitle?: boolean }) {
  const { location, note, source, subject } = holding;
  return (
    <div className="min-w-0 space-y-1 wrap-anywhere empty:hidden">
      {subject && showTitle ? (
        <p className="font-semibold">
          <LibraryTitle label={subject.label} locale={getLocale()} />
        </p>
      ) : null}
      {location && (
        <CopyTextReader
          layout="source"
          label={m.library_copy_location()}
          value={location}
          expandLabel={m.library_copy_note_reader_expand_location()}
          collapseLabel={m.library_copy_note_reader_collapse_location()}
        />
      )}
      {note && (
        <CopyTextReader
          layout="location"
          label={m.library_copy_note()}
          value={note}
          expandLabel={m.library_copy_note_reader_expand_note()}
          collapseLabel={m.library_copy_note_reader_collapse_note()}
        />
      )}
      {!location && !note && source && (
        <CopyTextReader
          layout="source"
          label={m.library_copy_source()}
          value={source}
          expandLabel={m.library_copy_note_reader_expand_source()}
          collapseLabel={m.library_copy_note_reader_collapse_source()}
        />
      )}
    </div>
  );
}
