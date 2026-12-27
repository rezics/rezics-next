import { literaryReaderType } from '@rezics/composition';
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
import { memberTarget, memberTitle } from '../../collection-resource';
import { readingDate, type ReadingTarget } from '../../reading-schedule';
import type { SharedCollectionMember } from './guide-start-query';
import {
  changeSession,
  questionLimit,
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
  const [dirty, setDirty] = useState(false);
  const { collection, member } = page;
  const source = memberTarget(member);
  if (!member.id || !source) return null;
  const session: Session = {
    id: member.id,
    collectionId: collection.id,
    guide: collection.title,
    title: memberTitle(member),
    chapter: target.chapter,
    day: target.day,
    target: source.family + '/' + source.id,
  };
  const { subject } = member;
  const contents =
    subject &&
    literaryReaderType(subject.type, subject.types) &&
    collectionViewerActionHref(
      subjectViewHref({ id: subject.id, label: session.title }, getLocale(), 'contents'),
      href,
    );
  return (
    <div className="min-w-0 max-w-prose space-y-2 text-sm" data-session-preparation>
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
          <Preparation key={JSON.stringify(session)} session={session} open={open} setDirty={setDirty} />
        )}
      </details>
    </div>
  );
}

export function ForgetSession({ row, forgotten }: { row: SessionNote; forgotten: () => void }) {
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState(false);
  return (
    <div className="flex flex-wrap items-center gap-x-2">
      {confirm && (
        <Button type="button" variant="ghost" className="ui-control" onClick={() => setConfirm(false)}>
          {m.library_collection_cancel()}
        </Button>
      )}
      <Button
        type="button"
        variant={confirm ? 'destructive' : 'ghost'}
        className="ui-control h-auto whitespace-normal"
        onClick={() => {
          if (!confirm) setConfirm(true);
          else if (changeSession(row, row, null) === 'saved') {
            setConfirm(false);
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
  setDirty,
}: {
  session: Session;
  open: boolean;
  setDirty: (dirty: boolean) => void;
}) {
  const input = useRef<HTMLTextAreaElement>(null);
  const [previous, setPrevious] = useState(() =>
    savedSessions()?.find((row) => sessionKey(row) === sessionKey(session)),
  );
  const changed = previous && (previous.chapter !== session.chapter || previous.target !== session.target);
  const [finished, setFinished] = useState(!changed && !!previous?.finished);
  const [question, setQuestion] = useState(previous?.question ?? '');
  const [result, setResult] = useState<ReturnType<typeof changeSession>>();
  const feedback = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (result) feedback.current?.scrollIntoView({ block: 'nearest' });
  }, [result]);
  const moved = previous && (changed || previous.day !== session.day || previous.title !== session.title);
  const retargeted = previous && previous.target !== session.target;
  const dirty = question !== (previous?.question ?? '') || finished !== (!changed && !!previous?.finished);
  useEffect(() => {
    setDirty(dirty);
  }, [dirty, setDirty]);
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
      <p className="text-muted-foreground">{m.collection_session_scope()}</p>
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
          readOnly={!!retargeted}
          onChange={(event) => {
            setQuestion(event.target.value);
            setResult(undefined);
          }}
        />
      </label>
      {!retargeted && (
        <label className="ui-control flex cursor-pointer items-center gap-2">
          <Checkbox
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
            onClick={() => {
              const next = { ...session, finished, question };
              const result = changeSession(session, previous, next);
              if (result === 'saved') setPrevious(next);
              setResult(result);
            }}
          >
            {m.collection_session_save()}
          </Button>
        )}
        {previous && (
          <ForgetSession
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
          {result === 'full' ? m.collection_session_full() : m.collection_session_error()}
        </p>
      )}
    </div>
  );
}
