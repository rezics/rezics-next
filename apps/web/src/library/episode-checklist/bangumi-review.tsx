import { useLayoutEffect, useRef, useState } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { ImportFileField } from '../../features/import-review/file-field';
import { m } from '../../paraglide/messages.js';
import { downloadLocalBlob } from '../../shell/local-download';
import { LibraryDisclosureSummary } from '../disclosure-summary';
import { progressBlob } from './bangumi-progress';
import type { ChecklistRow } from './contract';
import { type BangumiFile, knownEpisodes } from './episode-file';
import { type EpisodeName, EpisodeTitle } from './episode-return';

export type ResumeBangumi = (progress: File) => Promise<string | undefined>;

export function ResumePairs({ resume, busy, cancel }: { resume: ResumeBangumi; busy: boolean; cancel: () => void }) {
  const [error, setError] = useState('');
  const title = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => title.current?.focus(), []);
  return (
    <section className="space-y-3 text-sm">
      <h4 ref={title} tabIndex={-1} className="scroll-mt-32 text-base font-semibold">
        {m.library_episode_pairs_resume()}
      </h4>
      <ImportFileField
        label={m.library_episode_pairs_open()}
        guidance={m.library_episode_pairs_check()}
        error={error}
        accept=".json,application/json"
        disabled={busy}
        onChange={(event) => {
          const progress = event.currentTarget.files?.[0];
          event.currentTarget.value = '';
          if (!progress) return;
          setError('');
          void resume(progress).then((message) => {
            if (message) setError(message);
          });
        }}
      />
      <Button type="button" className="ui-control" variant="outline" disabled={busy} onClick={cancel}>
        {m.library_progress_cancel()}
      </Button>
    </section>
  );
}

export function PairedEpisodes({
  current,
  file,
  rows,
  names,
  busy,
}: {
  current: () => boolean;
  file: BangumiFile;
  rows: ChecklistRow[];
  names: ReadonlyMap<string, EpisodeName>;
  busy: boolean;
}) {
  const [status, setStatus] = useState('');
  const marks = new Map(knownEpisodes(rows).map(({ id, marked }) => [id, marked]));
  const remaining = [...file.entries.values()].filter((item) => !file.pairs.has(item.id));
  const held = [...file.pairs.values()].filter((id) => marks.get(id) !== true).length;
  return (
    <div className="space-y-2">
      <details className="space-y-2">
        <LibraryDisclosureSummary>
          {m.library_episode_pairs_summary({ count: file.pairs.size, held })}
        </LibraryDisclosureSummary>
        <p>{m.library_episode_pairs_held()}</p>
        <ul className="divide-y divide-border">
          {[...file.pairs].map(([entry, target]) => {
            const marked = marks.get(target);
            return (
              <li key={entry} className="space-y-1 py-2 wrap-anywhere">
                <bdi>{file.entries.get(entry)!.label}</bdi>
                <div className="font-medium">
                  {marked !== undefined && (
                    <>
                      <EpisodeTitle name={names.get(target)} /> ·{' '}
                    </>
                  )}
                  {marked === true
                    ? m.library_episode_file_marked()
                    : marked === false
                      ? m.library_episode_pairs_cleared()
                      : m.library_episode_pairs_unknown()}
                </div>
                <code className="block break-all text-xs text-muted-foreground">{target}</code>
              </li>
            );
          })}
        </ul>
      </details>
      {remaining.length > 0 && (
        <details>
          <LibraryDisclosureSummary>
            {m.library_episode_pairs_remaining({ count: remaining.length })}
          </LibraryDisclosureSummary>
          <ul className="divide-y divide-border">
            {remaining.map((item) => (
              <li key={item.id} className="py-2 wrap-anywhere">
                <bdi>{item.label}</bdi>
              </li>
            ))}
          </ul>
        </details>
      )}
      {file.identity ? (
        <>
          <Button
            type="button"
            variant="outline"
            className="ui-control"
            disabled={busy}
            onClick={() => {
              try {
                if (!current()) return;
                downloadLocalBlob(progressBlob(file), 'rezics-bangumi-progress.json');
                setStatus(m.library_export_check_downloads());
              } catch {
                setStatus(m.library_export_save_failed());
              }
            }}
          >
            {m.library_episode_pairs_save()}
          </Button>
          <p className="text-muted-foreground">{m.library_episode_pairs_private()}</p>
          {status && <p role="status">{status}</p>}
        </>
      ) : (
        <p role="status">{m.library_episode_pairs_unavailable()}</p>
      )}
    </div>
  );
}
