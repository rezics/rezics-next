import { useLayoutEffect, useRef, useState } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { ImportFileField } from '../../features/import-review/file-field';
import { m } from '../../paraglide/messages.js';
import { downloadLocalBlob } from '../../shell/local-download';
import type { CopiesOrigin } from '../copies-page';
import { LibraryDisclosureSummary } from '../disclosure-summary';
import { observationBlob, observed, openObservations, type Suggestions } from './observation-file';
import type { Sheet } from './walk';

export function SaveObservations({
  origin,
  sheet,
  location,
}: {
  origin: CopiesOrigin;
  sheet: Sheet;
  location: string;
}) {
  const [notice, setNotice] = useState('');
  const rows = observed(sheet);
  if (!rows.length) return null;
  return (
    <details className="space-y-2 text-sm">
      <LibraryDisclosureSummary>
        {m.library_walk_file_save()} · {rows.length}
      </LibraryDisclosureSummary>
      <p className="max-w-prose">{m.library_walk_file_private()}</p>
      <Button
        variant="outline"
        className="ui-control"
        onClick={() => {
          if (!origin.viewer || !origin.isCurrent('copy.list')) return;
          try {
            downloadLocalBlob(observationBlob(origin.viewer, location, rows), 'rezics-shelf.json');
            setNotice(m.library_export_check_downloads());
          } catch {
            setNotice(m.library_export_save_failed());
          }
        }}
      >
        {m.library_walk_file_download()}
      </Button>
      {notice && <p role="status">{notice}</p>}
    </details>
  );
}

export function OpenObservations({
  origin,
  file,
  setFile,
  start,
}: {
  origin: CopiesOrigin;
  file: Suggestions | undefined;
  setFile(file: Suggestions | undefined): void;
  start(location: string): void;
}) {
  const [error, setError] = useState('');
  const input = useRef<File | null>(null);
  const review = useRef<HTMLParagraphElement>(null);
  const summary = useRef<HTMLDetailsElement>(null);
  useLayoutEffect(
    () => () => {
      input.current = null;
    },
    [origin.viewer],
  );
  useLayoutEffect(() => {
    if (file) review.current?.focus();
  }, [file]);
  async function choose(source: File) {
    if (!origin.viewer || !origin.isCurrent('copy.list')) return;
    input.current = source;
    setError('');
    const result = await openObservations(origin.viewer, source).catch(() => null);
    if (input.current !== source || !origin.isCurrent('copy.list') || !summary.current?.open) return;
    if (result) setFile(result);
    else setError(m.library_walk_file_invalid());
  }
  function cancel() {
    input.current = null;
    setFile(undefined);
    setError('');
  }
  return (
    <details
      ref={summary}
      className="max-w-lg space-y-2 text-sm"
      onToggle={(event) => {
        if (!event.currentTarget.open) cancel();
      }}
    >
      <LibraryDisclosureSummary>{m.library_walk_file_open()}</LibraryDisclosureSummary>
      {file ? (
        <>
          <p ref={review} tabIndex={-1} className="scroll-mt-24">
            {m.library_copy_location()} · <bdi className="whitespace-pre-wrap font-semibold">“{file.location}”</bdi>
          </p>
          <p>{m.library_walk_file_review()}</p>
          <div className="flex flex-wrap gap-2">
            <Button className="ui-control" onClick={() => start(file.location)}>
              {m.library_walk_file_start()}
            </Button>
            <Button
              variant="outline"
              className="ui-control"
              onClick={() => {
                cancel();
                summary.current?.querySelector('summary')?.focus();
              }}
            >
              {m.action_cancel()}
            </Button>
          </div>
        </>
      ) : (
        <ImportFileField
          label={m.library_walk_file_choose()}
          guidance={m.library_walk_file_format()}
          accept=".json,application/json"
          error={error}
          onChange={(event) => {
            const source = event.currentTarget.files?.[0];
            event.currentTarget.value = '';
            if (source) void choose(source);
          }}
        />
      )}
    </details>
  );
}
