import { Button } from '@rezics/ui/shadcn/button';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { QueryClientContext } from '@tanstack/react-query';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { useContext, useEffect, useEffectEvent, useRef, useState, useSyncExternalStore } from 'react';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { readerSessionSource } from '../reader/lifetime/index';
import { ResourceDetailsDialog } from '../resource-details';
import { readOriginalSubjectWindow, type SubjectPreviewRecord } from '../subject/preview-lookup';
import { subjectHref } from '../subject/subject-href';
import { replySelector } from './exact-revision-href';
import { ReplyEditionChoice } from './reply-edition-choice';
import { checkReplyEvidence, type ReplyEvidence } from './reply-evidence';

type Entry = { reply: ReplyEvidence; current: () => boolean; originSubject?: string | undefined };
const windowSize = 4;

function orderedSubjects(subjects: string[], origin?: string) {
  return origin && subjects.includes(origin) ? [origin, ...subjects.filter((id) => id !== origin)] : subjects;
}

export function ReplyCorrection(props: Entry) {
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        ref={triggerRef}
        type="button"
        variant="link"
        className="ui-touch-target h-auto min-h-9 whitespace-normal px-0"
        aria-haspopup="dialog"
        onClick={() => props.current() && setOpen(true)}
      >
        {m.reply_evidence_action()}
      </Button>
      <ResourceDetailsDialog
        triggerRef={triggerRef}
        open={open}
        onOpenChange={setOpen}
        label={m.reply_evidence_action()}
      >
        {open && <ReplySubjects {...props} />}
      </ResourceDetailsDialog>
    </>
  );
}

/** Read only when opened. Never use the four header covers or a pasted name as the set of eligible targets. */
export function ReplySubjects({ reply, current, originSubject }: Entry) {
  const locale = getLocale();
  const session = readerSessionSource(useContext(QueryClientContext));
  const revision = useSyncExternalStore(session.subscribe, session.snapshot, session.serverSnapshot);
  const [origin] = useState({ revision, session, current, locale });
  const viewer = session.read();
  const reader =
    viewer?.state === 'signed-out' ? null : viewer?.state === 'signed-in' ? (viewer.subject ?? undefined) : undefined;
  const [attempt, retry] = useState(0);
  const [start, setStart] = useState(0);
  const [page, setPage] = useState<{
    state: 'lost' | 'failed' | 'ready' | 'changed';
    ids: string[];
    records: Map<string, SubjectPreviewRecord>;
    key: string;
  }>();
  const { postId, revisionId } = reply;
  const key = JSON.stringify([postId, revisionId, originSubject, start, attempt]);
  const restoreFocus = useRef(false);
  const [expanded, expand] = useState<{ key: string; id: string }>();
  const choices = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (page?.key === key && restoreFocus.current) {
      restoreFocus.current = false;
      choices.current?.querySelector<HTMLElement>('li :is(a,button), button:enabled')?.focus();
    }
  }, [key, page]);
  function navigate(next: number) {
    restoreFocus.current = true;
    expand(undefined);
    setStart(next);
  }
  const active = () =>
    current() &&
    origin.current() &&
    origin.session === session &&
    origin.revision === session.snapshot() &&
    origin.locale === getLocale();
  const stillCurrent = useEffectEvent(active);
  useEffect(() => {
    if (reader === undefined || !stillCurrent()) return;
    const controller = new AbortController();
    const signal = controller.signal;
    async function load(reader: string | null) {
      const source = await checkReplyEvidence({ data: { postId, revisionId, reader }, signal });
      if (signal.aborted || !stillCurrent()) return;
      const ids = source.state === 'ready' ? orderedSubjects(source.subjects, originSubject) : [];
      const window = ids.slice(start, start + windowSize);
      const records = window.length
        ? await readOriginalSubjectWindow(window, null, signal)
        : new Map<string, SubjectPreviewRecord>();
      if (!signal.aborted && stillCurrent()) setPage({ key, ids, records, state: source.state });
    }
    void load(reader).catch(() => {
      if (!signal.aborted && stillCurrent()) setPage({ key, ids: [], records: new Map(), state: 'failed' });
    });
    return () => controller.abort();
  }, [key, postId, revisionId, reader, start, originSubject]);

  if (!active() || reader === undefined) return <p role="status">{m.reply_evidence_unavailable()}</p>;
  if (page?.key !== key) return <p role="status">{m.candidate_loading()}</p>;
  const ids = page.ids.slice(start, start + windowSize);
  const partial = page.records.size < ids.length || (start > 0 && !ids.length);
  const message =
    page.state === 'changed'
      ? m.reply_evidence_edition_updated()
      : page.state === 'lost'
        ? m.reply_evidence_unavailable()
        : page.state === 'failed'
          ? m.reply_evidence_failed()
          : !page.ids.length
            ? m.reply_evidence_none()
            : partial
              ? m.reply_evidence_partial()
              : null;
  return (
    <div className="space-y-3" ref={choices}>
      {page.records.size > 0 && (
        <>
          <p className="text-sm text-muted-foreground">{m.reply_evidence_choose()}</p>
          <ul className="divide-y">
            {ids
              .filter((id) => page.records.has(id))
              .map((id) => {
                const subject = page.records.get(id);
                if (!subject) return null;
                const path = subjectHref({ id, label: subject.title }, locale).href;
                const edition = subject.types[0] === 'bf:Instance';
                const opened = expanded?.key === key && expanded.id === id;
                const rowClass =
                  'group flex min-h-11 w-full items-center justify-between gap-3 py-3 text-start wrap-anywhere focus-visible:outline-ring';
                const label = (
                  <span className="min-w-0">
                    <bdi className="block font-medium group-hover:underline">{subject.title}</bdi>
                    {subject.description && <span className="line-clamp-2 text-sm">{subject.description}</span>}
                    <span className="flex flex-wrap gap-x-2 text-sm text-muted-foreground">
                      {edition ? m.content_edition_details() : subject.typeLabel || subject.types[0]}
                      <bdi className="font-mono">{shortenIdentifier(id, page.ids)}</bdi>
                    </span>
                  </span>
                );
                return (
                  <li key={id}>
                    {edition ? (
                      <button
                        type="button"
                        className={rowClass}
                        aria-expanded={opened}
                        onClick={() => active() && expand(opened ? undefined : { key, id })}
                      >
                        {label}
                        <ChevronDown
                          aria-hidden
                          className={opened ? 'size-4 shrink-0 rotate-180' : 'size-4 shrink-0'}
                        />
                      </button>
                    ) : (
                      <a
                        className={rowClass}
                        href={path + '/edit?reply=' + replySelector(reply)}
                        onClick={(event) => {
                          if (!active()) event.preventDefault();
                        }}
                      >
                        {label}
                        <ChevronRight aria-hidden className="size-4 shrink-0 rtl:rotate-180" />
                      </a>
                    )}
                    {edition && opened && (
                      <ReplyEditionChoice
                        id={id}
                        path={path}
                        reply={reply}
                        reader={reader}
                        current={active}
                        onCheck={(subjects) => {
                          const fresh = subjects && orderedSubjects(subjects, originSubject);
                          if (
                            fresh &&
                            fresh.length === page.ids.length &&
                            fresh.every((value, i) => value === page.ids[i])
                          )
                            return;
                          restoreFocus.current = true;
                          expand(undefined);
                          setPage({ key, ids: [], records: new Map(), state: fresh ? 'changed' : 'lost' });
                        }}
                      />
                    )}
                  </li>
                );
              })}
          </ul>
        </>
      )}
      {message && (
        <div className="space-y-2">
          <p role="status">{message}</p>
          <Button
            type="button"
            className="ui-control"
            variant="outline"
            onClick={() => {
              navigate(start);
              retry(attempt + 1);
            }}
          >
            {m.subject_view_retry()}
          </Button>
        </div>
      )}
      {(start > 0 || page.ids.length > windowSize) && (
        <div className="flex flex-wrap justify-between gap-2">
          <Button
            type="button"
            variant="outline"
            className="ui-control"
            disabled={!start}
            onClick={() => navigate(start - windowSize)}
          >
            {m.subject_connections_previous()}
          </Button>
          {ids.length > 0 && (
            <span role="status" className="self-center text-sm tabular-nums">
              {start + 1}–{start + ids.length} / {page.ids.length}
            </span>
          )}
          <Button
            type="button"
            variant="outline"
            className="ui-control"
            disabled={start + windowSize >= page.ids.length}
            onClick={() => navigate(start + windowSize)}
          >
            {m.subject_connections_next()}
          </Button>
        </div>
      )}
    </div>
  );
}
