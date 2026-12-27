import { useRef, useState } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../../../../paraglide/messages.js';
import { ResourceIdentifier } from '../../../../resource-identifier';
import { matchesViewing, type Reader } from './adoption';
import { SavedTarget } from './resume';
import type { Check } from './progress-file';

export function CheckViewing({
  reader,
  record,
  update,
  open,
}: {
  reader: Reader;
  record: Check;
  update: (record: Check) => void;
  open: (id: string) => void;
}) {
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const active = useRef<HTMLDivElement>(null);
  const id = record.sessionId;
  async function compare() {
    if (!id || !reader.current() || pending) return;
    setPending(true);
    setFailed(false);
    const matches = await matchesViewing(reader, id, record.target).catch(() => null);
    if (!reader.current() || !active.current) return;
    setPending(false);
    if (matches === null) setFailed(true);
    else update({ ...record, kind: matches && !record.originalSource ? 'observed' : 'changed' });
  }
  return (
    <div ref={active} className="grid min-w-0 gap-3">
      <SavedTarget target={record.target} />
      {id && (
        <div className="flex flex-wrap items-center gap-x-2">
          {m.library_progress_address_session()}{' '}
          <ResourceIdentifier label={m.library_progress_address_session()} value={id} />
        </div>
      )}
      <p role="status">
        {!id
          ? m.library_film_queue_unknown()
          : pending
            ? m.library_occurrence_loading()
            : failed
              ? m.library_occurrence_unavailable()
              : record.originalSource
                ? m.library_film_queue_changed()
                : record.kind === 'changed'
                  ? m.library_diary_transfer_changed()
                  : record.kind === 'observed'
                    ? m.library_film_queue_matches()
                    : record.kind === 'verified'
                      ? m.library_diary_transfer_verified()
                      : m.library_film_queue_compare()}
      </p>
      {id && (
        <div className="flex flex-wrap gap-2">
          {!record.originalSource && (
            <Button className="ui-control" disabled={pending} onClick={compare}>
              {m.library_film_queue_check()}
            </Button>
          )}
          <Button className="ui-control" variant="outline" disabled={pending} onClick={() => open(id)}>
            {m.library_diary_open_occurrence()}
          </Button>
        </div>
      )}
    </div>
  );
}
