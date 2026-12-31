import {
  parseTaskReview,
  taskReviewBytes,
  taskSelectionCode,
  type TaskReview,
  type TaskReviewItem,
  type TaskReviewPage,
} from '@rezics/client/task-review';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ImportFileField } from '../../features/import-review/file-field';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { FollowingReference } from '../following-reading/reference';
import { useExportVisit } from '../private-export/visit';

type Current = () => boolean;

export default function OpenTaskReview({ current }: { current: Current }) {
  const visit = useExportVisit();
  if (!visit || !current()) return <p role="alert">{m.library_task_review_access()}</p>;
  return <ImportReview key={visit.key} subject={visit.subject} current={() => current() && visit.current()} />;
}

function ImportReview({ subject, current }: { subject: string; current: Current }) {
  const [file, setFile] = useState<TaskReview>();
  const [issue, setIssue] = useState('');
  const attempt = useRef<AbortController | null>(null);
  useLayoutEffect(() => () => attempt.current?.abort(), []);

  useEffect(() => {
    if (!file) return;
    function retire() {
      setFile(undefined);
      setIssue(m.library_task_review_expired());
    }
    function check() {
      if (file && Date.now() >= file.expiresAt) retire();
    }
    const timeout = setTimeout(retire, Math.max(0, file.expiresAt - Date.now()));
    document.addEventListener('visibilitychange', check);
    window.addEventListener('pagehide', retire);
    return () => {
      clearTimeout(timeout);
      document.removeEventListener('visibilitychange', check);
      window.removeEventListener('pagehide', retire);
    };
  }, [file]);

  async function open(input: File | undefined) {
    attempt.current?.abort();
    const request = new AbortController();
    attempt.current = request;
    if (!input || !current()) return;
    setIssue('');
    try {
      if (!input.size || input.size > taskReviewBytes) throw new Error();
      const bytes = new Uint8Array(await input.arrayBuffer());
      if (current() && !request.signal.aborted) setFile(parseTaskReview(bytes, subject));
    } catch {
      if (current() && !request.signal.aborted) setIssue(m.library_task_review_bad_file());
    }
  }

  if (file && Date.now() < file.expiresAt)
    return <TaskPage file={file} current={() => current() && Date.now() < file.expiresAt} />;
  return (
    <div className="min-w-0 space-y-4 text-sm">
      <div className="space-y-2">
        <p>{m.library_task_review_help()}</p>
        <code className="block select-all wrap-anywhere text-xs">bun --no-env-file examples/agents/task-desk.ts</code>
      </div>
      <ImportFileField
        label={m.library_task_review_file()}
        accept=".json,application/json"
        guidance={m.library_task_review_privacy()}
        error={issue}
        onChange={(event) => {
          void open(event.currentTarget.files?.[0]);
          event.currentTarget.value = '';
        }}
      />
    </div>
  );
}

function stateOf(file: TaskReview) {
  return {
    running: m.library_task_review_running,
    paused: m.library_task_review_paused,
    completed: m.library_task_review_completed,
    cancelled: m.library_task_review_cancelled,
  }[file.state]();
}

function outcome(effect: NonNullable<TaskReview['pending']>['effect']) {
  return {
    applied: m.library_task_review_link_applied,
    not_applied: m.library_task_review_link_not_applied,
    unknown: m.library_task_review_link_unknown,
  }[effect]();
}

function Progress({ file }: { file: TaskReview }) {
  const { scope, pending, page } = file;
  const heading = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => heading.current?.focus(), []);
  const date = new Intl.DateTimeFormat(getLocale(), { dateStyle: 'short', timeStyle: 'medium' });
  return (
    <header className="space-y-1">
      <div className="flex flex-wrap items-baseline justify-between gap-x-2">
        <h3 ref={heading} tabIndex={-1} className="text-base font-semibold">
          {scope.kind === 'shelf' ? m.library_task_review_shelf() : m.library_task_review_collection()}
        </h3>
        <span>{stateOf(file)}</span>
      </div>
      <p>{m.library_task_review_progress({ reviewed: file.processed, kept: file.selected, pages: file.pages })}</p>
      {file.unavailable || file.gaps ? (
        <p>{m.library_task_review_partial({ unavailable: file.unavailable, gaps: file.gaps })}</p>
      ) : null}
      {file.uncertainLinks > 0 && <p>{m.library_task_review_unknown({ count: file.uncertainLinks })}</p>}
      {pending && (
        <p className="font-medium">
          {m.library_task_review_pending({ position: pending.position })} {outcome(pending.effect)}
        </p>
      )}
      {file.stale && <p className="font-medium">{m.library_task_review_stale()}</p>}
      <NativeDisclosure label={m.library_task_review_details()}>
        <p>{m.library_task_review_identity({ id: file.taskId, version: file.version })}</p>
        <p>{m.library_task_review_account({ id: file.accountId })}</p>
        {scope.kind === 'collection' && <p>{m.library_task_review_collection_id({ id: scope.collectionId })}</p>}
        {page?.kind === 'preview' && <p>{m.library_task_review_preview_id({ id: page.previewId })}</p>}
        <p>{m.library_task_review_times({ start: date.format(file.createdAt), end: date.format(file.expiresAt) })}</p>
      </NativeDisclosure>
    </header>
  );
}

function nameOf(item: TaskReviewItem) {
  if (item.kind === 'shelf') return item.title || m.library_task_review_subject();
  const action = {
    added: m.library_task_review_added,
    deleted: m.library_task_review_deleted,
    moved: m.library_task_review_moved,
    restored: m.library_task_review_restored,
    transferred_in: m.library_task_review_transferred_in,
    transferred_out: m.library_task_review_transferred_out,
    note_changed: m.library_task_review_note_changed,
  }[item.operation]();
  return m.library_task_review_change({ number: item.changeNo }) + ' · ' + action;
}

const reference = (item: TaskReviewItem) => (item.kind === 'shelf' ? item.subjectId : item.occurrenceId);

function Rows({
  page,
  pending,
  selected,
  toggle,
}: {
  page: TaskReviewPage;
  pending: boolean;
  selected: number[];
  toggle: (position: number) => void;
}) {
  const peers = page.items.map(reference);
  return (
    <ol className="divide-y">
      {page.items.map((item, index) => {
        const position = index + 1;
        const available = item.kind === 'collection' || item.available;
        const editing = page.kind === 'preview' && page.editable && available;
        const id = reference(item);
        const short = shortenIdentifier(id, peers);
        const title = nameOf(item);
        const note = page.kind === 'preview' && page.reasons.find((entry) => entry.position === position);
        const status = !available
          ? m.library_task_review_unavailable()
          : page.kind === 'saved'
            ? page.selected.includes(position)
              ? m.library_task_review_kept()
              : m.library_task_review_passed()
            : page.proposed?.includes(position)
              ? pending
                ? m.library_task_review_approved()
                : m.library_task_review_suggested()
              : '';
        const description = (
          <span className="min-w-0">
            <span className="flex flex-wrap items-baseline gap-x-2">
              <span className="font-medium">
                {position}. <bdi>{title}</bdi>
              </span>
              {status && <span className="text-xs text-muted-foreground">{status}</span>}
            </span>
            {note && <bdi className="block text-muted-foreground">{note.text}</bdi>}
          </span>
        );
        return (
          <li key={position} className="flex min-w-0 flex-wrap items-center justify-between gap-x-2 py-1.5">
            {editing ? (
              <label className="flex min-h-11 min-w-0 flex-1 cursor-pointer items-center gap-3">
                <Checkbox
                  aria-label={m.library_task_review_select({ position, name: title, id: short })}
                  checked={selected.includes(position)}
                  onCheckedChange={() => toggle(position)}
                />
                {description}
              </label>
            ) : (
              description
            )}
            <NativeDisclosure
              className="open:basis-full"
              label={
                <>
                  <bdi className="text-xs tabular-nums text-muted-foreground">{short}</bdi>
                  <span className="sr-only">
                    {' '}
                    · {position}. {title}
                  </span>
                </>
              }
            >
              <p>
                {item.kind === 'shelf' ? m.library_task_review_subject() : m.library_task_review_occurrence()} · {id}
              </p>
              <p>
                {m.changes_revision({ revision: String(item.kind === 'shelf' ? item.revision : item.memberRevision) })}
              </p>
              {item.kind === 'shelf' && item.incarnationId && (
                <p>{m.library_task_review_incarnation({ id: item.incarnationId })}</p>
              )}
            </NativeDisclosure>
            {page.kind === 'saved' && page.link?.position === position && (
              <p className="w-full font-medium">{outcome(page.link.effect)}</p>
            )}
          </li>
        );
      })}
    </ol>
  );
}

function ReturnSelection({
  file,
  selected,
  current,
  clear,
}: {
  file: TaskReview;
  selected: number[];
  current: Current;
  clear: () => void;
}) {
  const [code, setCode] = useState('');
  const [failed, setFailed] = useState(false);
  const feedback = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (code) feedback.current?.focus();
  }, [code]);
  async function prepare() {
    if (!current()) return;
    try {
      const value = await taskSelectionCode(file, selected);
      if (current()) setCode(value);
    } catch {
      if (current()) setFailed(true);
    }
  }
  return (
    <footer className="space-y-1 border-t pt-2">
      <div className="flex flex-wrap items-center justify-between gap-x-2">
        <span role="status">
          {m.library_task_review_count({ kept: selected.length, total: file.page!.items.length })}
        </span>
        {selected.length > 0 && (
          <Button variant="ghost" size="sm" className="ui-control-sm" onClick={clear}>
            {m.library_task_review_clear()}
          </Button>
        )}
        {!code && (
          <Button className="ui-control h-auto max-w-full whitespace-normal" onClick={() => void prepare()}>
            {m.library_task_review_code_action()}
          </Button>
        )}
      </div>
      {code && (
        <div ref={feedback} tabIndex={-1} className="space-y-1">
          <dl>
            <FollowingReference label={m.library_task_review_code()} value={code} current={current} />
          </dl>
          <p>{m.library_task_review_return()}</p>
        </div>
      )}
      {failed && !code && <p role="alert">{m.library_task_review_code_failed()}</p>}
    </footer>
  );
}

function TaskPage({ file, current }: { file: TaskReview; current: Current }) {
  const { page } = file;
  const [selected, setSelected] = useState(page?.kind === 'preview' ? (page.proposed ?? []) : []);
  const editable = page?.kind === 'preview' && page.editable;
  return (
    <div className="min-w-0 space-y-3 text-sm wrap-anywhere">
      <Progress file={file} />
      {page?.kind === 'preview' && (
        <div className="space-y-1">
          <h4 className="font-semibold">
            {m.library_task_review_preview({ page: file.pages + 1 })}
            {!file.stale && !page.gap && (
              <> · {page.end ? m.library_task_review_end() : m.library_task_review_more()}</>
            )}
          </h4>
          {page.gap && <p>{m.library_task_review_gap()}</p>}
          {editable ? (
            <p>{m.library_task_review_instructions()}</p>
          ) : (
            !file.pending && !page.gap && <p>{m.library_task_review_readonly()}</p>
          )}
        </div>
      )}
      {page?.kind === 'saved' && (
        <div className="space-y-1">
          <h4 className="font-semibold">{m.library_task_review_saved({ page: page.page, total: file.pages })}</h4>
          {page.gap && <p>{m.library_task_review_saved_gap()}</p>}
          {page.shelfChange === 'items' && <p>{m.library_task_review_changed_items()}</p>}
          {page.shelfChange === 'end' && <p>{m.library_task_review_changed_end()}</p>}
        </div>
      )}
      {!page && <p>{file.state === 'running' ? m.library_task_review_no_page() : m.library_task_review_readonly()}</p>}
      {page && !page.items.length && !page.gap && <p>{m.library_task_review_empty()}</p>}
      {page && (
        <Rows
          page={page}
          pending={!!file.pending}
          selected={selected}
          toggle={(n) => {
            if (current())
              setSelected((before) => (before.includes(n) ? before.filter((item) => item !== n) : [...before, n]));
          }}
        />
      )}
      {editable && (
        <ReturnSelection
          key={selected.join(',')}
          file={file}
          selected={selected}
          current={current}
          clear={() => setSelected([])}
        />
      )}
      {file.pages > 1 && <p className="text-muted-foreground">{m.library_task_review_results()}</p>}
    </div>
  );
}
