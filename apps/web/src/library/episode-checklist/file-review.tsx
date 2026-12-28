import { useLayoutEffect, useRef, useState } from 'react';
import { NativeCheckbox } from '@rezics/ui/native-checkbox';
import { Button } from '@rezics/ui/shadcn/button';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@rezics/ui/shadcn/select';
import { ImportFileField } from '../../features/import-review/file-field';
import { m } from '../../paraglide/messages.js';
import { downloadLocalBlob } from '../../shell/local-download';
import { LibraryDisclosureSummary } from '../disclosure-summary';
import { PairedEpisodes, ResumePairs, type ResumeBangumi } from './bangumi-review';
import type { ChecklistRow, ChecklistViewerBinding } from './contract';
import {
  type EpisodeFile,
  type FileMark,
  episodeFileBlob,
  knownEpisodes,
  possiblePairs,
  readEpisodeFile,
} from './episode-file';
import { type EpisodeName, EpisodeTitle, EpisodeLink } from './episode-return';

export type FileReview = {
  file: EpisodeFile | null;
  resume?: ResumeBangumi | undefined;
  prepare?: (() => void) | undefined;
  current: () => boolean;
  facts: ReadonlyMap<string, EpisodeName>;
  change: (file: EpisodeFile | null) => void;
};

export function EpisodeFiles({
  rows,
  binding,
  prepare,
  change,
}: {
  rows: ChecklistRow[];
  binding: ChecklistViewerBinding;
  prepare?: FileReview['prepare'];
  change: FileReview['change'];
}) {
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const reading = useRef<File | null>(null);
  useLayoutEffect(
    () => () => {
      reading.current = null;
    },
    [rows],
  );
  async function compare(file: File) {
    setStatus('');
    setError('');
    reading.current = file;
    const result = await readEpisodeFile(file, binding).catch(() => null);
    if (reading.current !== file) return;
    if (!result) setError(m.library_episode_file_invalid());
    else if (result === 'progress') setError(m.library_episode_pairs_first());
    else if (result === 'parent') setError(m.library_episode_file_wrong());
    else change(result);
  }

  if (!knownEpisodes(rows).length) return null;
  return (
    <details className="space-y-3 text-sm">
      <LibraryDisclosureSummary data-episode-files className="scroll-mt-32">
        {m.library_episode_file_heading()}
      </LibraryDisclosureSummary>
      <p>{m.library_episode_file_private()}</p>
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          className="ui-control"
          variant="outline"
          onClick={() => {
            try {
              downloadLocalBlob(episodeFileBlob(rows, binding.subjectId), 'rezics-episodes.json');
              setStatus(m.library_export_check_downloads());
            } catch {
              setStatus(m.library_export_save_failed());
            }
          }}
        >
          {m.library_episode_file_save()}
        </Button>
        {prepare && (
          <Button type="button" className="ui-control" variant="outline" onClick={prepare}>
            {m.library_episode_pages_open()}
          </Button>
        )}
      </div>
      {status && <p role="status">{status}</p>}
      <ImportFileField
        label={m.library_episode_file_open()}
        guidance={m.library_episode_file_formats()}
        accept=".json,application/json"
        error={error}
        onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = '';
          if (file) void compare(file);
        }}
      />
    </details>
  );
}

export function FileEvidence({ mark }: { mark?: FileMark | undefined }) {
  return (
    mark && (
      <span className="block text-muted-foreground wrap-anywhere">
        {m.library_episode_file_source()} · <bdi>{mark.label || mark.id}</bdi>
        {mark.label && mark.reference && (
          <>
            {' '}
            · <bdi className="inline-block max-w-full wrap-anywhere">{mark.reference}</bdi>
          </>
        )}
      </span>
    )
  );
}

export function CompareEpisodes({
  rows,
  names,
  file,
  facts,
  current,
  resume,
  change,
  busy,
  onToggle,
}: FileReview & {
  rows: ChecklistRow[];
  names: Map<string, EpisodeName>;
  file: EpisodeFile;
  busy: boolean;
  onToggle: (id: string, marked: boolean, source?: FileMark) => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const picker = useRef<HTMLButtonElement>(null);
  const [resuming, setResuming] = useState(false);
  const [choice, choose] = useState<string | null>(null);
  const device = file.source === 'device';
  const showResume = resuming && !device && !file.pairs.size;
  useLayoutEffect(() => {
    heading.current?.focus();
  }, [showResume]);
  if (showResume && resume) {
    return <ResumePairs busy={busy} resume={resume} cancel={() => setResuming(false)} />;
  }
  const known = knownEpisodes(rows);
  const matches = known.filter(({ id }) => file.entries.has(id));
  const differences = matches.filter(({ id, marked }) => file.entries.get(id)?.marked !== marked);
  const selected = new Set([...facts.values()].map((name) => name.source?.id));
  const options =
    file.source === 'bangumi'
      ? [...file.entries.values()].filter((item) => !selected.has(item.id) && !file.pairs.has(item.id))
      : [];
  const chosen = options.find((item) => item.id === choice);
  const items = [
    { value: null, label: m.library_episode_file_choose() },
    ...options.map((item) => ({ value: item.id, label: item.label })),
  ];
  const reserved = new Map(
    device ? [] : [...file.pairs].map(([entry, target]) => [target, file.entries.get(entry)!] as const),
  );
  const suggestions =
    !device && !choice
      ? [...possiblePairs(file, rows)].filter(([id, source]) => !facts.has(id) && !selected.has(source.id))
      : [];
  const candidates = device ? differences : known;
  return (
    <section className="space-y-3 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 ref={heading} tabIndex={-1} className="scroll-mt-32 text-base font-semibold">
          {m.library_episode_file_heading()}
        </h4>
        <Button
          variant="outline"
          className="ui-control"
          type="button"
          disabled={busy || !!facts.size}
          onClick={() => change(null)}
        >
          {m.library_episode_file_close()}
        </Button>
      </div>
      {device ? (
        <p role="status">
          {m.library_episode_file_diff({
            matches: matches.length,
            total: file.entries.size,
            changes: differences.length,
          })}
        </p>
      ) : (
        <>
          <p role="status">
            {m.library_episode_file_count({ left: options.length, watched: file.entries.size, ignored: file.ignored })}
          </p>
          {!facts.size && file.pairs.size > 0 && (
            <PairedEpisodes current={current} file={file} rows={rows} names={names} busy={busy} />
          )}
          {!facts.size &&
            !file.pairs.size &&
            !!options.length &&
            resume &&
            (file.identity ? (
              <Button
                type="button"
                variant="outline"
                className="ui-control"
                disabled={busy}
                onClick={() => {
                  choose(null);
                  setResuming(true);
                }}
              >
                {m.library_episode_pairs_resume()}
              </Button>
            ) : (
              <p role="status">{m.library_episode_pairs_unavailable()}</p>
            ))}
          {!!suggestions.length && (
            <div className="space-y-1">
              <Button
                className="ui-control h-auto max-w-full whitespace-normal"
                type="button"
                variant="outline"
                disabled={busy}
                onClick={() => {
                  if (!current()) return;
                  for (const [id, source] of suggestions) onToggle(id, false, source);
                  picker.current?.focus();
                }}
              >
                {m.library_episode_file_suggest()} · {suggestions.length}
              </Button>
              <p className="text-muted-foreground">{m.library_episode_file_suggest_help()}</p>
            </div>
          )}
          {options.length > 0 && <p>{m.library_episode_file_pair()}</p>}
          {options.length > 0 && (
            <Select<string, false> items={items} value={choice} onValueChange={choose} disabled={busy}>
              <SelectTrigger
                aria-label={m.library_episode_file_choose()}
                ref={picker}
                className="ui-control w-full min-w-0"
              >
                <SelectValue className="min-w-0 truncate" />
              </SelectTrigger>
              <SelectContent alignItemWithTrigger={false}>
                <SelectGroup>
                  {items.map(({ value, label }) => (
                    <SelectItem className="min-h-11" key={value ?? ''} value={value}>
                      <bdi>{label}</bdi>
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
          )}
          <FileEvidence mark={chosen} />
        </>
      )}
      {!!candidates.length && (
        <ul role="list" className="divide-y divide-border">
          {candidates.map(({ row, id, marked }) => {
            const name = names.get(id);
            const staged = facts.get(id)?.source;
            const previous = reserved.get(id);
            const source = device ? file.entries.get(id) : previous ? undefined : (staged ?? chosen);
            return (
              <li key={id} className="flex min-w-0 items-center gap-2">
                <label className="flex min-h-11 min-w-0 flex-1 items-center gap-3 py-2 wrap-anywhere">
                  {(device || (!marked && !previous)) && (
                    <NativeCheckbox
                      className="shrink-0"
                      checked={!!staged}
                      disabled={busy || !source}
                      onChange={() => {
                        if (!source) return;
                        onToggle(id, marked, source);
                        if (!staged && !device) {
                          choose(null);
                          if (options.length > 1) picker.current?.focus();
                        }
                      }}
                    />
                  )}
                  <span className="min-w-0">
                    <span className="font-medium">
                      <EpisodeTitle name={name} />
                    </span>
                    <FileEvidence mark={device ? source : (staged ?? previous)} />
                    <span className="block text-muted-foreground">
                      {marked
                        ? m.library_episode_file_marked()
                        : previous
                          ? m.library_episode_pairs_cleared()
                          : m.library_progress_episodes_unmarked()}
                      {device || (source && !marked) ? (
                        <span className="font-medium text-foreground">
                          {' '}
                          → {marked ? m.library_progress_episodes_unmark() : m.library_progress_episodes_mark()}
                        </span>
                      ) : null}
                    </span>
                  </span>
                </label>
                {name && <EpisodeLink row={row} name={name} />}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
