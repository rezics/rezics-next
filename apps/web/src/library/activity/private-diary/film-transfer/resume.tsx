import { useRef, useState } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { m } from '../../../../paraglide/messages.js';
import { downloadLocalBlob } from '../../../../shell/local-download';
import { LibraryDisclosureSummary } from '../../../disclosure-summary';
import type { Reader, Target } from './adoption';
import type { Ticket } from './diary-file';
import { progressFile, type Decisions } from './progress-file';
import { ResourceIdentifier } from '../../../../resource-identifier';

export function DownloadProgress({
  reader,
  rows,
  decisions,
  leaving = false,
}: {
  reader: Reader;
  rows: Ticket[];
  decisions: Decisions;
  leaving?: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const active = useRef<HTMLDivElement>(null);
  async function download() {
    if (busy || !reader.current()) return;
    setBusy(true);
    try {
      const blob = await progressFile(reader, rows, decisions);
      if (!reader.current() || !active.current) return;
      downloadLocalBlob(blob, 'rezics-film-progress.json');
      setNotice(m.library_export_check_downloads());
    } catch {
      if (reader.current()) setNotice(m.library_export_save_failed());
    } finally {
      setBusy(false);
    }
  }
  return (
    <div ref={active} className="min-w-0">
      <p className="mb-2 text-muted-foreground">
        {leaving ? m.library_film_exit_file() : m.library_film_queue_private()}
      </p>
      <Button className="ui-control" variant="outline" disabled={busy} onClick={download}>
        {m.library_goodreads_download()}
      </Button>
      {notice && <p role="status">{notice}</p>}
    </div>
  );
}

export function ProgressDownload(props: Parameters<typeof DownloadProgress>[0]) {
  return (
    <details className="min-w-0">
      <LibraryDisclosureSummary>{m.library_film_queue_leave()}</LibraryDisclosureSummary>
      <DownloadProgress {...props} />
    </details>
  );
}

export function ProgressUpload({ busy, restore }: { busy: boolean; restore: (file: File) => void }) {
  return (
    <details>
      <LibraryDisclosureSummary>{m.library_goodreads_resume()}</LibraryDisclosureSummary>
      <p className="mb-2 text-muted-foreground">{m.library_film_queue_resume()}</p>
      <Input
        type="file"
        accept=".json,application/json"
        aria-label={m.library_goodreads_progress_file()}
        className="ui-control"
        disabled={busy}
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (file) restore(file);
        }}
      />
    </details>
  );
}

/** File references are evidence only. Never feed a saved choice to a writer or catalogue picker. */
export function SavedTarget({ target }: { target: Target }) {
  return (
    <div className="grid gap-1">
      <div className="flex flex-wrap items-center gap-x-2">
        {m.library_diary_transfer_movie()}
        <ResourceIdentifier label={m.library_diary_transfer_movie()} value={target.movieId} />
      </div>
      {target.versionId ? (
        <div className="flex flex-wrap items-center gap-x-2">
          {m.library_diary_film_edition()}
          <ResourceIdentifier label={m.library_diary_film_edition()} value={target.versionId} />
        </div>
      ) : (
        m.library_diary_film_none()
      )}
      <p>
        {m.library_diary_film_date()} · {target.date || m.library_diary_reported_not_reported()}
      </p>
    </div>
  );
}
