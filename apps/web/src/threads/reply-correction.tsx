import { Button } from '@rezics/ui/shadcn/button';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { QueryClientContext } from '@tanstack/react-query';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { useContext, useEffect, useEffectEvent, useRef, useState, useSyncExternalStore } from 'react';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { readerSessionSource } from '../reader/lifetime/index';
import { ResourceDetailsDialog } from '../resource-details';
import { CataloguePageNavigation } from '../search/catalogue-page-navigation';
import { readOriginalSubjectWindow, type SubjectPreviewRecord } from '../subject/preview-lookup';
import { subjectHref } from '../subject/subject-href';
import { replySelector } from './exact-revision-href';
import { ReplyPrintingPair } from './reply-printing-pair';
import { ReplyEditionChoice } from './reply-edition-choice';
import { checkReplyEvidence, type ReplyEvidence } from './reply-evidence';

type Entry = {
  reply: ReplyEvidence;
  excerpt?: string | null | undefined;
  current: () => boolean;
  originSubject?: string | undefined;
};
const windowSize = 4;

function orderedSubjects(subjects: string[], origin?: string) {
  return origin && subjects.includes(origin) ? [origin, ...subjects.filter((id) => id !== origin)] : subjects;
}

function sameChoices(a: string[], b: string[]) {
  return a.length === b.length && a.every((id, index) => b[index] === id);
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
export function ReplySubjects(props: Entry) {
  const { reply, originSubject } = props;
  return <ReplyPicker key={JSON.stringify([reply.postId, reply.revisionId, originSubject])} {...props} />;
}

function ReplyPicker({ reply, excerpt, current, originSubject }: Entry) {
  const locale = getLocale();
  const session = readerSessionSource(useContext(QueryClientContext));
  const revision = useSyncExternalStore(session.subscribe, session.snapshot, session.serverSnapshot);
  const [origin] = useState({ revision, session, current, locale });
  const viewer = session.read();
  const reader =
    viewer?.state === 'signed-out' ? null : viewer?.state === 'signed-in' ? (viewer.subject ?? undefined) : undefined;
  const [attempt, retry] = useState(0);
  const [start, setStart] = useState(0);
  const [notice, explain] = useState<'changed' | 'retired'>();
  const [page, setPage] = useState<{
    state: 'lost' | 'failed' | 'ready';
    ids: string[];
    records: Map<string, SubjectPreviewRecord>;
    key: string;
  }>();
  const { postId, revisionId } = reply;
  const key = JSON.stringify([postId, revisionId, originSubject, start, attempt]);
  const previousIds = useRef<string[] | undefined>(undefined);
  const [kept, keep] = useState<{ id: string; revision: number }>();
  const restoreFocus = useRef<string | undefined>(undefined);
  const [expanded, setExpanded] = useState<string[]>([]);
  const [second, compareWith] = useState<string>();
  const choices = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (page?.key === key && restoreFocus.current) {
      const target = choices.current?.querySelector<HTMLElement>(restoreFocus.current);
      restoreFocus.current = undefined;
      (
        target ??
        choices.current?.querySelector<HTMLElement>('li :is(a,button)') ??
        choices.current?.querySelector<HTMLElement>('button:enabled')
      )?.focus();
    }
  }, [key, page, kept]);
  function navigate(next: number, target?: string) {
    if (!active()) return;
    explain(undefined);
    if (page?.state === 'ready') previousIds.current = page.ids;
    restoreFocus.current = target ? '[data-edition="' + target + '"]' : 'li :is(a,button)';
    setExpanded([]);
    compareWith(undefined);
    if (next === start) retry(attempt + 1);
    else setStart(next);
  }
  const active = () =>
    current() &&
    origin.current() &&
    origin.session === session &&
    origin.revision === session.snapshot() &&
    origin.locale === getLocale();
  function retire(state: 'changed' | 'lost' | 'retired') {
    previousIds.current = undefined;
    restoreFocus.current = state === 'lost' ? 'button:enabled' : '[data-reply-change]';
    keep(undefined);
    setExpanded([]);
    compareWith(undefined);
    if (state === 'lost') {
      explain(undefined);
      setPage({ key, ids: [], records: new Map(), state });
      return;
    }
    // One read for the new list, never a guess at a replacement edition.
    // Resetting kept and previousIds also prevents a second automatic reset.
    explain(state);
    setStart(0);
    retry((value) => value + 1);
  }
  const reset = useEffectEvent(retire);
  const missingKept = useEffectEvent(
    (ids: string[], previews: Map<string, SubjectPreviewRecord>) =>
      kept && ids.includes(kept.id) && previews.get(kept.id)?.types[0] !== 'bf:Instance',
  );
  const stillCurrent = useEffectEvent(active);
  useEffect(() => {
    if (reader === undefined || !stillCurrent()) return;
    const controller = new AbortController();
    const signal = controller.signal;
    async function load(reader: string | null) {
      const source = await checkReplyEvidence({ data: { postId, revisionId, reader }, signal });
      if (signal.aborted || !stillCurrent()) return;
      const ids = source.state === 'ready' ? orderedSubjects(source.subjects, originSubject) : [];
      if (source.state === 'ready' && previousIds.current && !sameChoices(previousIds.current, ids)) {
        reset('changed');
        return;
      }
      if (source.state === 'lost') {
        reset('lost');
        return;
      }
      const window = ids.slice(start, start + windowSize);
      const records = window.length
        ? await readOriginalSubjectWindow(window, null, signal)
        : new Map<string, SubjectPreviewRecord>();
      if (signal.aborted || !stillCurrent()) return;
      if (missingKept(window, records)) return reset('retired');
      setPage({ key, ids, records, state: source.state });
    }
    void load(reader).catch(() => {
      if (!signal.aborted && stillCurrent()) setPage({ key, ids: [], records: new Map(), state: 'failed' });
    });
    return () => controller.abort();
  }, [key, postId, revisionId, reader, start, originSubject]);

  if (!active() || reader === undefined) return <p role="status">{m.reply_evidence_unavailable()}</p>;
  if (page?.key !== key) return <p role="status">{m.candidate_loading()}</p>;
  const checkChoices = (subjects: string[] | null | 'retired') => {
    if (subjects === 'retired') retire('retired');
    else if (!subjects) retire('lost');
    else if (!sameChoices(orderedSubjects(subjects, originSubject), page.ids)) retire('changed');
    else return true;
    return false;
  };
  if (kept && second) {
    return (
      <ReplyPrintingPair
        first={kept}
        originSubject={originSubject}
        second={second}
        reply={reply}
        excerpt={excerpt}
        reader={reader}
        current={active}
        onCheck={checkChoices}
        back={() => navigate(start, second)}
      />
    );
  }
  const ids = page.ids.slice(start, start + windowSize);
  const keptIndex = kept ? page.ids.indexOf(kept.id) : -1;
  const partial = page.records.size < ids.length || (start > 0 && !ids.length);
  const message =
    page.state === 'lost'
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
      {notice && page.state === 'ready' && page.records.size > 0 && (
        <p data-reply-change role="status" tabIndex={-1} className="text-sm">
          {notice === 'changed' ? m.reply_evidence_edition_updated() : m.reply_pair_retired()}
        </p>
      )}
      {kept && keptIndex >= 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm" role="status">
          <p className="min-w-0 flex-1 basis-48">{m.reply_pair_choose({ id: shortenIdentifier(kept.id, page.ids) })}</p>
          {!ids.includes(kept.id) && (
            <Button
              type="button"
              className="ui-control"
              variant="outline"
              onClick={() => navigate(keptIndex - (keptIndex % windowSize), kept.id)}
            >
              {m.reply_pair_return()}
            </Button>
          )}
          <Button
            type="button"
            variant="outline"
            className="ui-control"
            onClick={() => {
              restoreFocus.current = 'li :is(a,button)';
              setExpanded([]);
              keep(undefined);
            }}
          >
            {m.subject_compare_chapter_clear()}
          </Button>
        </div>
      )}
      {page.records.size > 0 && (
        <>
          {!kept && <p className="text-sm text-muted-foreground">{m.reply_evidence_choose()}</p>}
          <ul className="divide-y">
            {ids
              .filter((id) => page.records.has(id))
              .map((id) => {
                const subject = page.records.get(id);
                if (!subject) return null;
                const path = subjectHref({ id, label: subject.title }, locale).href;
                const edition = subject.types[0] === 'bf:Instance';
                const opened = expanded.includes(id);
                const comparing = kept && kept.id !== id;
                const rowClass =
                  'group flex min-h-11 w-full items-center justify-between gap-3 py-3 text-start wrap-anywhere focus-visible:outline-ring';
                const label = (
                  <span className="min-w-0">
                    <bdi className="block font-medium group-hover:underline">{subject.title}</bdi>
                    {subject.description && <span className="line-clamp-2 text-sm">{subject.description}</span>}
                    <span className="flex flex-wrap gap-x-2 text-sm text-muted-foreground">
                      {edition
                        ? comparing
                          ? m.literary_reader_editions()
                          : m.content_edition_details()
                        : subject.typeLabel || subject.types[0]}
                      <bdi className="font-mono">{shortenIdentifier(id, page.ids)}</bdi>
                      {id === originSubject && (
                        <span className="font-medium text-foreground">{m.reply_pair_origin()}</span>
                      )}
                    </span>
                  </span>
                );
                return (
                  <li key={id}>
                    {edition ? (
                      <button
                        type="button"
                        className={rowClass}
                        data-edition={id}
                        aria-expanded={comparing ? undefined : opened}
                        onClick={(event) => {
                          if (!active()) return;
                          explain(undefined);
                          if (comparing) return compareWith(id);
                          event.currentTarget.focus({ preventScroll: true });
                          setExpanded((rows) =>
                            rows.includes(id) ? rows.filter((other) => other !== id) : [...rows, id],
                          );
                        }}
                      >
                        {label}
                        {comparing ? (
                          <ChevronRight aria-hidden className="size-4 shrink-0 rtl:rotate-180" />
                        ) : (
                          <ChevronDown
                            aria-hidden
                            className={opened ? 'size-4 shrink-0 rotate-180' : 'size-4 shrink-0'}
                          />
                        )}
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
                        reply={reply}
                        reader={reader}
                        current={active}
                        onCheck={checkChoices}
                        onKeep={
                          !kept && page.ids.length > 1
                            ? (revision) => {
                                restoreFocus.current = '[data-edition="' + id + '"]';
                                setExpanded([]);
                                keep({ id, revision });
                              }
                            : undefined
                        }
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
          {(page.state !== 'ready' || partial) && (
            <Button
              type="button"
              className="ui-control"
              variant="outline"
              onClick={() => navigate(page.state === 'ready' || page.state === 'failed' ? start : 0)}
            >
              {m.subject_view_retry()}
            </Button>
          )}
        </div>
      )}
      {page.state === 'ready' && page.ids.length > windowSize && (
        <div className="space-y-1">
          <p role="status" className="text-center text-xs tabular-nums text-muted-foreground">
            {start + 1}–{start + ids.length} / {page.ids.length}
          </p>
          <CataloguePageNavigation
            page={start / windowSize + 1}
            pages={Math.ceil(page.ids.length / windowSize)}
            onPageChange={(number) => navigate((number - 1) * windowSize)}
            labels={{
              navigation: m.reply_evidence_action(),
              previous: m.subject_connections_previous(),
              next: m.subject_connections_next(),
              page: (page) => m.subject_connections_page_status({ page }),
            }}
          />
        </div>
      )}
    </div>
  );
}
