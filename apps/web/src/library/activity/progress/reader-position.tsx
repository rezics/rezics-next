import { useId, useLayoutEffect, useRef, useState } from 'react';
import {
  parseReaderPosition,
  READ_POSITION_LIMIT_BYTES,
  readerEditionId,
  readerPositionUnits,
  reviewReaderPosition,
  type ReaderPosition,
  type ReaderPositionReview,
} from '@rezics/progress';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { LibraryDisclosureSummary } from '../../disclosure-summary';
import { LibraryTitle } from '../../title';
import { ResourceIdentifier } from '../../../resource-identifier';
import { getLocale } from '../../../paraglide/runtime.js';
import { m } from '../../../paraglide/messages.js';
import type { ProgressSessionView } from './progress-reads';
import { measureText } from './elapsed-time';

type Props = {
  session: ProgressSessionView;
  disabled: boolean;
  stage: (changes: ReaderPositionReview[]) => void;
};

export function ReaderPositionFile(props: Props) {
  const { session } = props;
  const editionId = readerEditionId(session);
  if (!editionId || !readerPositionUnits(session).length) return null;
  return (
    <ReaderFileReview
      key={JSON.stringify([session.id, editionId, session.revision])}
      {...props}
      editionId={editionId}
    />
  );
}

function display(value: string, unit: ReaderPositionReview['measureId']) {
  return unit === 'second'
    ? measureText(value, 'elapsed_seconds')
    : new Intl.NumberFormat(getLocale(), { style: 'percent', maximumFractionDigits: 2 }).format(Number(value) / 100);
}

/** A file grants one preview. Closing, replacing the file or leaving this revision retires its read. */
function ReaderFileReview({ session, editionId, disabled, stage }: Props & { editionId: string }) {
  const inputId = useId();
  const summary = useRef<HTMLElement>(null);
  const details = useRef<HTMLDetailsElement>(null);
  const next = useRef(0);
  const comparison = useRef<HTMLDivElement>(null);
  const [file, setFile] = useState<{ name: string; position: ReaderPosition } | 'invalid' | 'loading'>();
  function forget() {
    next.current++;
    setFile(undefined);
  }
  useLayoutEffect(
    () => () => {
      next.current++;
    },
    [],
  );
  useLayoutEffect(() => {
    if (disabled) {
      if (details.current) details.current.open = false;
      forget();
    }
  }, [disabled]);
  async function read(blob: File) {
    const token = ++next.current;
    setFile('loading');
    let position: ReaderPosition | null = null;
    try {
      if (blob.size <= READ_POSITION_LIMIT_BYTES) position = parseReaderPosition(await blob.text());
    } catch {
      // The owner can reselect a moved or unreadable file.
    }
    if (next.current !== token || !details.current?.open) return;
    setFile(position ? { name: blob.name, position } : 'invalid');
  }
  const preview = typeof file === 'object' ? file : undefined;
  const candidates = readerPositionUnits(session).filter((unit) => preview?.position[unit] !== undefined);
  const changes = candidates.flatMap((unit) => {
    if (!preview) return [];
    const value = reviewReaderPosition(preview.position, session, {
      sessionId: session.id,
      editionId,
      revision: session.revision,
      unit,
    });
    return value ? [value] : [];
  });
  const comparable = changes.length > 0 && changes.length === candidates.length;
  useLayoutEffect(() => {
    if (comparable) comparison.current?.focus();
  }, [file, comparable]);
  const edits = changes.filter((item) => item.change !== 'same');
  const edition = session.versionSubjectId === null ? session.subject : session.versionSubject;
  function close() {
    forget();
    if (details.current) details.current.open = false;
    summary.current?.focus();
  }
  return (
    <details
      ref={details}
      className="min-w-0 border-t py-1 text-sm"
      onToggle={(event) => {
        if (!event.currentTarget.open) forget();
      }}
    >
      <LibraryDisclosureSummary ref={summary} className="font-medium text-primary">
        {m.library_audio_import()}
      </LibraryDisclosureSummary>
      <div className="min-w-0 space-y-3 pb-3 [overflow-wrap:anywhere]">
        {disabled ? <p>{m.library_audio_dirty()}</p> : null}
        {!comparable ? (
          <>
            <label className="block text-muted-foreground" htmlFor={inputId}>
              {m.library_audio_source()}
            </label>
            <Input
              id={inputId}
              type="file"
              disabled={disabled}
              accept=".json,application/json"
              onChange={(event) => {
                const blob = event.currentTarget.files?.[0];
                event.currentTarget.value = '';
                if (blob) void read(blob);
              }}
            />
          </>
        ) : null}
        {file === 'loading' ? <p role="status">{m.candidate_loading()}</p> : null}
        {file === 'invalid' || (preview && !comparable) ? <p role="alert">{m.library_audio_invalid()}</p> : null}
        {preview && comparable ? (
          <>
            <div
              ref={comparison}
              tabIndex={-1}
              role="status"
              className="space-y-1 rounded-sm focus-visible:outline-2 focus-visible:outline-ring"
            >
              <p className="font-medium">
                {preview.position.source} · <bdi>{preview.name}</bdi>
              </p>
              <p className="text-muted-foreground">
                <bdi>{preview.position.reference}</bdi>
                {preview.position.updatedAt
                  ? ' · ' + new Date(preview.position.updatedAt).toLocaleString(getLocale())
                  : null}
              </p>
              <p className="mt-2">{m.library_audio_match()}</p>
              <p className="font-medium">
                {edition ? <LibraryTitle label={edition.label} locale={getLocale()} /> : null}
              </p>
              <div className="flex flex-wrap items-center gap-x-2 text-muted-foreground">
                {m.content_edition_id()} <ResourceIdentifier label={m.content_edition_id()} value={editionId} />
              </div>
              <dl className="divide-y">
                {changes.map(({ measureId, amount, saved, change }) => {
                  const measure = session.measures?.find((item) => item.unit === measureId) ?? session;
                  return (
                    <div key={measureId} className="py-2">
                      <dt className="font-medium">{measure.unitLabel}</dt>
                      <dd className="tabular-nums">
                        {m.library_progress_current_total({
                          value: saved === null ? m.library_progress_unrecorded() : display(saved, measureId),
                        })}
                      </dd>
                      <dd className="tabular-nums">
                        {m.library_progress_resulting_total({ value: display(amount, measureId) })}
                      </dd>
                      {change === 'behind' ? <dd className="font-semibold">{m.library_audio_behind()}</dd> : null}
                    </div>
                  );
                })}
              </dl>
              {!edits.length ? <p>{m.library_audio_same()}</p> : null}
            </div>
            {edits.length ? (
              <Button
                type="button"
                variant="outline"
                className="ui-control whitespace-normal"
                disabled={disabled}
                onClick={() => {
                  stage(edits);
                  close();
                }}
              >
                {m.library_audio_use()}
              </Button>
            ) : null}
          </>
        ) : null}
        {file ? (
          <Button type="button" variant="ghost" onClick={close}>
            {m.library_progress_cancel()}
          </Button>
        ) : null}
      </div>
    </details>
  );
}
