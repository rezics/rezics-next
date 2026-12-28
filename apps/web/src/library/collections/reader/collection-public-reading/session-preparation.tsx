import { ScheduledPassage } from './scheduled-passage';
import { literaryReaderType } from '@rezics/composition';
import { finishedReadingStop, sameReadingStop } from '@rezics/operations/resource';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { BookOpen, ExternalLink } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { m } from '../../../../paraglide/messages.js';
import { getLocale } from '../../../../paraglide/runtime.js';
import { collectionViewerActionHref } from '../../../../subject/collection-return';
import { subjectViewHref } from '../../../../subject/subject-href';
import { LibraryDisclosureSummary } from '../../../disclosure-summary';
import { useCollectionDraftNavigation } from '../../editor/collection-draft-navigation';
import { saveReading } from './reading-shelf';
import { shelfLabels } from './reading-shelf-labels';
import { useReadingShelf, useShelfRevision, useShelfVisit } from './use-reading-shelf';
import { readingSession } from './session-file';
import { PreparationDownload } from './session-file-review';
import { readingDate, type ReadingTarget } from '../../reading-schedule';
import type { SharedCollectionMember } from './guide-start-query';
import {
  questionLimit,
  sameSessionNote,
  savedSessions,
  sessionKey,
  type Session,
  type SessionNote,
} from './session-notes';

export function SessionPreparation({
  page,
  target,
  href,
}: {
  page: SharedCollectionMember;
  target: ReadingTarget;
  href: string;
}) {
  const [open, setOpen] = useState(false);
  const { owner } = useReadingShelf();
  const [editing, setEditing] = useState<string | null>();
  // A draft started as a guest belongs to the browser even if a session arrives.
  const shelf = editing === null ? null : owner;
  const dirty = editing !== undefined && editing === shelf;
  const session = readingSession(page, target);
  if (!session) return null;
  const { subject } = page.member;
  const contents =
    subject &&
    literaryReaderType(subject.type, subject.types) &&
    collectionViewerActionHref(
      subjectViewHref({ id: subject.id, label: session.title }, getLocale(), 'contents'),
      href,
    );
  return (
    <div className="min-w-0 max-w-prose space-y-2 text-sm" data-session-preparation>
      {target.passage && <ScheduledPassage passage={target.passage} owner={owner} />}
      {contents && (
        <a
          href={contents}
          target="_blank"
          rel="noopener noreferrer"
          title={m.guide_new_tab()}
          className={buttonVariants({
            variant: 'outline',
            className: 'ui-control max-w-full h-auto whitespace-normal',
          })}
        >
          <BookOpen aria-hidden />
          {m.collection_session_contents()}
          <ExternalLink aria-hidden />
          <span className="sr-only">{m.guide_new_tab()}</span>
        </a>
      )}
      <details onToggle={(event) => setOpen(event.currentTarget.open)}>
        <LibraryDisclosureSummary className="font-medium">{m.collection_session_prepare()}</LibraryDisclosureSummary>
        {(open || dirty) && (
          <Preparation
            key={JSON.stringify([session, shelf])}
            session={session}
            owner={shelf}
            open={open}
            setEditing={setEditing}
          />
        )}
      </details>
    </div>
  );
}

export function ForgetSession({
  row,
  forgotten,
  owner,
}: {
  row: SessionNote;
  forgotten: () => void;
  owner: string | null;
}) {
  const signal = useShelfVisit(owner);
  const [confirming, setConfirm] = useState<SessionNote>();
  const confirm = confirming === row;
  const [error, setError] = useState(false);
  return (
    <div className="flex flex-wrap items-center gap-x-2">
      {confirm && (
        <Button type="button" variant="ghost" className="ui-control" onClick={() => setConfirm(undefined)}>
          {m.library_collection_cancel()}
        </Button>
      )}
      <Button
        type="button"
        variant={confirm ? 'destructive' : 'ghost'}
        className="ui-control h-auto whitespace-normal"
        onClick={async () => {
          if (!confirm) setConfirm(row);
          else if ((await saveReading(owner, row, row, null, signal())) === 'saved') {
            setConfirm(undefined);
            forgotten();
          } else setError(true);
        }}
      >
        {confirm ? m.collection_session_confirm() : m.collection_session_forget()}
      </Button>
      {error && <p role="alert">{m.collection_session_error()}</p>}
    </div>
  );
}

function Preparation({
  session,
  open,
  setEditing,
  owner,
}: {
  session: Session;
  open: boolean;
  setEditing: (shelf: string | null | undefined) => void;
  owner: string | null;
}) {
  const revision = useShelfRevision();
  const signal = useShelfVisit(owner);
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLTextAreaElement>(null);
  const [previous, setPrevious] = useState(() =>
    savedSessions(owner)?.find((row) => sessionKey(row) === sessionKey(session)),
  );
  const changed = previous && !sameReadingStop(session, previous);
  const savedFinished = finishedReadingStop(session, previous);
  const [finished, setFinished] = useState(savedFinished);
  const [question, setQuestion] = useState(previous?.question ?? '');
  const [result, setResult] = useState<Awaited<ReturnType<typeof saveReading>>>();
  const feedback = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (result) feedback.current?.scrollIntoView({ block: 'nearest' });
  }, [result]);
  const moved = previous && (changed || previous.day !== session.day || previous.title !== session.title);
  const retargeted = previous && previous.target !== session.target;
  const dirty = question !== (previous?.question ?? '') || finished !== savedFinished;
  useEffect(() => {
    setEditing(dirty ? owner : undefined);
  }, [dirty, owner, setEditing]);
  function reload(row: SessionNote | undefined) {
    setPrevious(row);
    setQuestion(row?.question ?? '');
    setFinished(finishedReadingStop(session, row));
    setResult(undefined);
  }
  useEffect(() => {
    const incoming = savedSessions(owner)?.find((row) => sessionKey(row) === sessionKey(session));
    if (busy || sameSessionNote(incoming, previous)) return;
    if (dirty) setResult('changed');
    else reload(incoming);
  }, [revision, busy, owner, session, previous, dirty]);
  const navigation = useCollectionDraftNavigation({
    dirty,
    locked: false,
    isCurrent: () => true,
    labels: {
      title: m.collection_session_leave(),
      description: m.collection_session_lost(),
      unsaved: m.collection_session_unsaved(),
    },
  });
  if (!open) return navigation;
  return (
    <div className="space-y-2 py-2 wrap-anywhere">
      {navigation}
      <p className="text-muted-foreground">{owner ? shelfLabels().scope : m.collection_session_scope()}</p>
      {moved && (
        <p className="border-s-2 ps-3" role="status">
          {m.collection_plan_was({
            value: [
              readingDate(previous.day, getLocale()),
              previous.chapter,
              previous.title,
              previous.finished ? m.collection_session_finished() : null,
            ]
              .filter(Boolean)
              .join(' · '),
          })}
          {changed && <span className="block">{m.collection_session_reassigned()}</span>}
        </p>
      )}
      <label className="grid gap-1">
        {m.collection_session_question()}
        <Textarea
          ref={input}
          value={question}
          maxLength={questionLimit}
          autoComplete="off"
          spellCheck={false}
          readOnly={busy || !!retargeted}
          onChange={(event) => {
            setQuestion(event.target.value);
            setResult(undefined);
          }}
        />
      </label>
      {!retargeted && (
        <label className="ui-control flex cursor-pointer items-center gap-2">
          <Checkbox
            disabled={busy}
            checked={finished}
            onCheckedChange={(value) => {
              setFinished(!!value);
              setResult(undefined);
            }}
          />
          {m.collection_session_finished()}
        </label>
      )}
      <div className="flex flex-wrap items-center gap-2">
        {!retargeted && (
          <Button
            type="button"
            className="ui-control h-auto whitespace-normal"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              const next = { ...session, finished, question };
              const result = await saveReading(owner, session, previous, next, signal());
              setBusy(false);
              if (result === 'saved') setPrevious(next);
              setResult(result);
            }}
          >
            {owner ? shelfLabels().save : m.collection_session_save()}
          </Button>
        )}
        {previous && !busy && (
          <ForgetSession
            owner={owner}
            row={previous}
            forgotten={() => {
              input.current?.focus();
              setPrevious(undefined);
              setQuestion('');
              setFinished(false);
              setResult(undefined);
            }}
          />
        )}
      </div>
      {result === 'saved' && (
        <p ref={feedback} role="status">
          {m.collection_session_saved()}
        </p>
      )}
      {result && result !== 'saved' && (
        <p ref={feedback} role="alert">
          {result === 'full'
            ? m.collection_session_full()
            : result === 'changed'
              ? m.collection_transfer_changed()
              : owner
                ? shelfLabels().failed
                : m.collection_session_error()}
        </p>
      )}
      {result === 'changed' && (
        <div>
          <p>{m.collection_session_lost()}</p>
          <Button
            type="button"
            variant="outline"
            className="ui-control"
            onClick={() => {
              reload(savedSessions(owner)?.find((row) => sessionKey(row) === sessionKey(session)));
              input.current?.focus();
            }}
          >
            {m.library_collection_reload()}
          </Button>
        </div>
      )}
      <PreparationDownload
        row={retargeted && previous ? previous : { ...session, finished, question }}
        earlier={!retargeted && (dirty || moved) ? previous : undefined}
      />
    </div>
  );
}
