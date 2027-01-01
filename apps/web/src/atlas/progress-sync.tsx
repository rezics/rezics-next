import { explorationBytes, isExploration, type Exploration } from '@rezics/document/atlas';
import { useVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import { useLoadingFeedback } from '@rezics/ui/loading-feedback';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { useLayoutEffect, useRef, useState } from 'react';
import { m } from '../paraglide/messages.js';
import { downloadLocalBlob } from '../shell/local-download';
import { currentAtlasSession } from './session-snapshot';
import { action, Confirm, fieldLabel, runName, summary } from './progress-fields';
import { explorationExport, reconcile, sameExploration, type Conflict, type Side } from './progress-model';
import type { ProgressSession } from './progress-session';
import type { Review } from './progress-store';

function status(phase: ProgressSession['phase']) {
  switch (phase) {
    case 'idle':
      return '';
    case 'busy':
      return m.atlas_progress_busy();
    case 'synced':
      return m.atlas_progress_synced();
    case 'failed':
      return m.atlas_progress_failed();
    case 'changed':
      return m.atlas_progress_changed();
    case 'conflict':
      return m.atlas_progress_conflict();
    case 'reset':
      return m.atlas_progress_paused();
    case 'quota':
      return m.atlas_progress_quota();
    case 'readonly':
      return m.atlas_progress_readonly();
  }
}

export function storageLabel({ book, storage }: ProgressSession) {
  if (storage === 'tab') return m.atlas_progress_guest();
  return book.auto ? m.atlas_progress_auto() : m.editor_preferences_device();
}

export function ProgressStatus({ phase, storage }: ProgressSession) {
  const message = status(phase);
  return (
    <>
      {storage === 'memory' ? <p role="status">{m.atlas_progress_memory()}</p> : null}
      {message ? (
        <p role="status" className="text-sm wrap-anywhere">
          {message}
        </p>
      ) : null}
    </>
  );
}

function ExportJournal({
  session,
  value,
  copy,
}: {
  session: ProgressSession;
  value: Exploration;
  copy: 'device' | 'cloud';
}) {
  const [failed, report] = useState(false);
  function save() {
    try {
      if (currentAtlasSession().identity !== session.identity || session.store.snapshot().book !== session.book)
        return report(true);
      const bytes = new Blob([explorationExport(value)], { type: 'application/json;charset=utf-8' });
      downloadLocalBlob(bytes, 'rezics-exploration-' + copy + '.json');
      report(false);
    } catch {
      report(true);
    }
  }
  return (
    <NativeDisclosure
      label={
        (copy === 'device' ? m.editor_preferences_device() : m.atlas_progress_cloud()) +
        ' · ' +
        m.thread_portable_export_json()
      }
    >
      <p className="text-xs text-muted-foreground">{m.atlas_progress_export_help()}</p>
      <Button type="button" className={action} size="sm" variant="outline" onClick={save}>
        {m.thread_portable_export_json()}
      </Button>
      {failed ? <p role="alert">{m.tpl_gallery_download_failed()}</p> : null}
    </NativeDisclosure>
  );
}

function CopySummary({ title, value }: { title: string; value: Exploration }) {
  const bytes = new TextEncoder().encode(JSON.stringify(value)).byteLength;
  return (
    <NativeDisclosure
      label={
        title +
        ' · ' +
        m.atlas_progress_size({
          runs: value.runs.length,
          used: Math.ceil(bytes / 1024),
          max: explorationBytes / 1024,
        })
      }
    >
      <ul className="max-h-48 divide-y overflow-auto">
        {value.runs.map((run, index) => (
          <li key={JSON.stringify([run.atlasId, run.id])} className="py-2">
            {index + 1}. <bdi>{runName(run)}</bdi> · {summary(run)}
            {[run.gameVersion, run.mod, run.save, run.profile].some(Boolean) ? (
              <p className="text-muted-foreground">
                <bdi>{[run.gameVersion, run.mod, run.save, run.profile].filter(Boolean).join(' · ')}</bdi>
              </p>
            ) : null}
          </li>
        ))}
      </ul>
    </NativeDisclosure>
  );
}

function Resolution({
  issue,
  value,
  choose,
}: {
  issue: Conflict;
  value: Side | undefined;
  choose: (side: Side) => void;
}) {
  const label =
    issue.field === 'run'
      ? m.atlas_progress_run()
      : issue.field === 'note'
        ? m.atlas_progress_note()
        : fieldLabel(issue.field);
  const number = issue.run.targets.findIndex((mark) => mark.target === issue.target) + 1;
  return (
    <div role="group" aria-label={label} className="grid min-w-0 gap-2">
      <p>
        <bdi>{runName(issue.run)}</bdi> · {label}
        {number ? ' · ' + m.atlas_progress_target({ number }) : null}
      </p>
      {(['device', 'cloud'] as const).map((side) => {
        const item = issue[side];
        const text =
          item === null
            ? m.atlas_progress_deleted()
            : typeof item === 'string'
              ? item || m.atlas_progress_deleted()
              : summary(item);
        return (
          <Button
            type="button"
            className="ui-control w-full justify-start text-start"
            variant={value === side ? 'secondary' : 'outline'}
            key={side}
            aria-pressed={value === side}
            onClick={() => choose(side)}
          >
            {side === 'device' ? m.editor_preferences_device() : m.atlas_progress_cloud()} · <bdi>{text}</bdi>
          </Button>
        );
      })}
    </div>
  );
}

function ReviewCopies({
  session,
  review,
  close,
  apply,
}: {
  session: ProgressSession;
  review: Review;
  close: () => void;
  apply: (value: Exploration, enable?: boolean, clear?: boolean) => void;
}) {
  const { book } = session;
  const [choices, setChoices] = useState(new Map<number, Side>());
  const [index, setIndex] = useState(0);
  const result = reconcile(book, review, choices);
  const issue = result?.conflicts[index];
  const valid = result && isExploration(result.merged);
  const writes = result && !sameExploration(result.merged, review.exploration);
  const clearsCloud = result && !result.merged.runs.length && review.exploration.runs.length > 0;
  const ready = result && choices.size === result.conflicts.length && valid;
  return (
    <div className="min-w-0 space-y-2 border-t py-2 text-sm">
      <CopySummary title={m.editor_preferences_device()} value={book.local} />
      <CopySummary title={m.atlas_progress_cloud()} value={review.exploration} />
      {review.exploration.runs.length ? (
        <ExportJournal copy="cloud" value={review.exploration} session={session} />
      ) : null}
      {!review.writable ? <p>{m.atlas_progress_readonly()}</p> : null}
      {issue && result ? (
        <>
          <p role="status">{m.atlas_progress_resolve({ number: index + 1, total: result.conflicts.length })}</p>
          <Resolution
            issue={issue}
            value={choices.get(index)}
            choose={(side) => {
              const next = new Map(choices).set(index, side);
              setChoices(next);
              const unresolved = result.conflicts.findIndex((_, position) => !next.has(position));
              if (unresolved !== -1) setIndex(unresolved);
            }}
          />
          {result.conflicts.length > 1 ? (
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                className={action}
                disabled={!index}
                onClick={() => setIndex(index - 1)}
              >
                {m.library_my_logs_previous()}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className={action}
                disabled={index === result.conflicts.length - 1}
                onClick={() => setIndex(index + 1)}
              >
                {m.library_my_logs_next()}
              </Button>
            </div>
          ) : null}
        </>
      ) : null}
      {!result ? <p role="alert">{m.atlas_progress_reset()}</p> : null}
      {result && !valid ? <p role="alert">{m.atlas_progress_quota()}</p> : null}
      {result && ready ? <CopySummary title={m.atlas_progress_merged()} value={result.merged} /> : null}
      <div className="flex flex-wrap items-center gap-2">
        {result && ready && !clearsCloud && (review.writable || !writes) ? (
          <>
            {review.writable ? (
              <Button type="button" size="sm" className={action} onClick={() => apply(result.merged, true)}>
                {m.atlas_progress_enable()}
              </Button>
            ) : null}
            <Button type="button" size="sm" variant="outline" className={action} onClick={() => apply(result.merged)}>
              {m.atlas_progress_once()}
            </Button>
          </>
        ) : null}
        {!result || !valid || clearsCloud || (!review.writable && writes) ? (
          <>
            <Confirm
              label={m.atlas_progress_pull()}
              description={m.atlas_progress_confirm_pull()}
              accept={() => apply(review.exploration)}
            />
            {review.writable && book.local.runs.length ? (
              <Confirm
                label={m.atlas_progress_push()}
                description={m.atlas_progress_confirm_push()}
                accept={() => apply(book.local)}
              />
            ) : null}
          </>
        ) : null}
        {review.writable ? (
          <Confirm
            label={m.atlas_progress_clear_all()}
            description={m.atlas_progress_confirm_all()}
            accept={() => apply({ runs: [] }, false, true)}
          />
        ) : null}
        <Button type="button" size="sm" className={action} variant="ghost" onClick={close}>
          {m.action_cancel()}
        </Button>
      </div>
    </div>
  );
}

export function SyncControls({ session, library = false }: { session: ProgressSession; library?: boolean }) {
  const { book, store, phase } = session;
  const [review, show] = useState<Review | null>(null);
  const [manual, setManual] = useState(false);
  const [conflict, check] = useState<{ book: Review['book']; current: Review | undefined }>();
  const panel = useRef<HTMLDivElement>(null);
  const refreshed = useRef<HTMLParagraphElement>(null);
  const retry = conflict?.book === book && phase === 'conflict' && !review;
  const busy = phase === 'busy' || retry;
  useVisibleRead(conflict, retry ? 0 : null, () => {
    const node = panel.current;
    if (!conflict || store.snapshot().book !== conflict.book || !node || node.closest('details:not([open])')) {
      check(undefined);
      return;
    }
    if (conflict.current) show(conflict.current);
    else void store.review().then(show);
  });
  useLayoutEffect(() => {
    if (refreshed.current && document.activeElement === document.body) refreshed.current.focus();
  }, [review]);
  async function apply(value: Exploration, enable = false, clear = false) {
    if (!review || busy) return;
    show(null);
    check(undefined);
    const changed = await store.apply(review, value, enable, clear);
    if (changed && store.snapshot().book === changed.book) check(changed);
  }
  useLoadingFeedback(busy && (manual || !book.auto));
  return (
    <div ref={panel} className="min-w-0 space-y-2 text-sm wrap-anywhere">
      <p className="text-xs text-muted-foreground">
        {store.account ? m.atlas_progress_consent() : m.atlas_progress_guest_help()}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        {store.account && book.auto ? (
          <>
            <Button
              type="button"
              className={action}
              size="sm"
              variant="outline"
              onClick={async () => {
                setManual(true);
                try {
                  await store.sync();
                } finally {
                  setManual(false);
                }
              }}
              disabled={busy}
            >
              {m.atlas_progress_now()}
            </Button>
            <Button type="button" className={action} size="sm" variant="ghost" onClick={() => store.pause()}>
              {m.atlas_progress_disable()}
            </Button>
          </>
        ) : store.account && review?.book !== book ? (
          <Button
            type="button"
            className={action}
            size="sm"
            variant="outline"
            disabled={busy}
            onClick={async () => {
              check(undefined);
              show(null);
              show(await store.review());
            }}
          >
            {m.atlas_progress_review()}
          </Button>
        ) : null}
        {(library || !store.account) && (book.local.runs.length || book.base) && !busy ? (
          <Confirm
            label={m.atlas_progress_clear_device()}
            description={m.atlas_progress_confirm_device()}
            accept={() => store.clearDevice(book)}
          />
        ) : null}
      </div>
      {(library || !store.account) && book.local.runs.length > 0 && !busy ? (
        <ExportJournal copy="device" value={book.local} session={session} />
      ) : null}
      {review?.book === book && !busy ? (
        <>
          {conflict && phase !== 'conflict' && (
            <p ref={refreshed} tabIndex={-1} role="status">
              {m.atlas_progress_conflict()}
            </p>
          )}
          <ReviewCopies
            review={review}
            session={session}
            apply={apply}
            close={() => {
              check(undefined);
              show(null);
            }}
          />
        </>
      ) : null}
    </div>
  );
}
