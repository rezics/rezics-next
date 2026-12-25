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

/** Only the inspected loan can ask for private holding details. A later copy revision needs fresh review. */
export function useLoanHolding(
  item: LoanItem | undefined,
  { viewer, isCurrent }: LoansOrigin,
  inspectedCopy?: CopyItem,
) {
  const locale = getLocale();
  const [read, setRead] = useState<{ item: LoanItem; isCurrent: LoansOrigin['isCurrent']; holding: Holding | null }>();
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
    function settle(holding: Holding | null) {
      if (!controller.signal.aborted && isCurrent('copy.get') && item) setRead({ item, isCurrent, holding });
    }
    void readCopyDetailCurrent({ data: { id }, signal: controller.signal })
      .then((value) => {
        if (
          value.sessionSubject !== viewer ||
          value.id !== id ||
          !sameCopiesAddress(value.requested, copiesAddress({}, locale)) ||
          !value.result.ok ||
          value.result.copy.id !== id ||
          value.result.copy.revision !== item.copy.revision
        )
          return settle(null);
        const { location, note, source, subject } = value.result.copy;
        settle({ location, note, source, subject });
      })
      .catch(() => settle(null));
    return () => controller.abort();
  }, [allowed, inspectedCopy, isCurrent, item, locale, viewer]);
  if (!allowed || !item) return null;
  const holding = inspectedCopy
    ? inspectedCopy.id === item.copy.id && inspectedCopy.revision === item.copy.revision
      ? inspectedCopy
      : null
    : read?.item === item && read.isCurrent === isCurrent
      ? read.holding
      : undefined;
  if (holding === undefined)
    return (
      <p role="status" className="text-sm text-muted-foreground">
        {m.library_copy_detail_loading()}
      </p>
    );
  if (!holding)
    return (
      <p role="status" className="text-sm text-muted-foreground">
        {m.library_copy_detail_unavailable()}
      </p>
    );
  const { location, note, source, subject } = holding;
  return (
    <div className="min-w-0 space-y-1 wrap-anywhere empty:hidden">
      {subject && item.copy.context.state === 'unsupported' ? (
        <p className="font-semibold">
          <LibraryTitle label={subject.label} locale={locale} />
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
