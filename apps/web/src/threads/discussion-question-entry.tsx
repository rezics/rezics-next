import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { EntityPicker, type EntityPickerSubject } from '@rezics/ui/entity-picker';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@rezics/ui/shadcn/dialog';
import { QueryClientContext } from '@tanstack/react-query';
import { useContext, useEffect, useState, useSyncExternalStore, type MouseEvent } from 'react';
import { subjectPublicationHref } from '../features/pages/subject-community-navigation';
import { coverSrc } from '../media/cover-src';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { readerSessionSource, useReaderVisit } from '../reader/lifetime/index';
import { subjectViewHref } from '../subject/subject-href';
import { searchContentSubjects } from './content-subject-search';
import { publicationReturnForPlace } from './publication-return';
import { isPublicationScopeId } from './publication-scope';

type QuestionEntryProps = { placeId: string; returnTo?: string };

export function DiscussionQuestionEntry(props: QuestionEntryProps) {
  return <QuestionDialog key={JSON.stringify([props.placeId, props.returnTo])} {...props} />;
}

function QuestionDialog(props: QuestionEntryProps) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        render={<Button type="button" variant="outline" className="h-auto whitespace-normal pointer-coarse:min-h-11" />}
      >
        {m.thread_discussion_question_entry()}
      </DialogTrigger>
      {open && <QuestionLookup {...props} setOpen={setOpen} />}
    </Dialog>
  );
}

function QuestionLookup({
  placeId,
  returnTo,
  setOpen,
}: QuestionEntryProps & { setOpen: (open: boolean) => void }) {
  const locale = getLocale();
  const visit = useReaderVisit(placeId, locale, getLocale);
  const session = readerSessionSource(useContext(QueryClientContext));
  const revision = useSyncExternalStore(session.subscribe, session.snapshot, session.serverSnapshot);
  const [origin] = useState({ visit, session, revision });
  const [selection, setSelection] = useState<EntityPickerSubject[]>([]);
  const [failed, setFailed] = useState(false);
  const current = () =>
    origin.visit === visit && visit.isCurrent() && origin.session === session && origin.revision === session.snapshot();
  const retired = !current();
  useEffect(() => {
    if (retired) setOpen(false);
  }, [retired, setOpen]);
  if (retired) return null;

  const viewer = session.read();
  const available = viewer?.state === 'signed-out' || (viewer?.state === 'signed-in' && viewer.subject);
  const global = placeId === PAGE_GLOBAL_CONTEXT;
  const subject = selection[0];
  const originHref = publicationReturnForPlace(returnTo, placeId, locale);
  const askHref =
    subject && isPublicationScopeId(subject.id) && originHref
      ? subjectPublicationHref({ locale, subjectId: subject.id, placeId, kind: 'question', returnTo: originHref })
      : undefined;
  function guard(event: MouseEvent<HTMLAnchorElement>) {
    if (!current()) event.preventDefault();
  }
  const actionClass = 'h-auto min-h-11 max-w-full whitespace-normal wrap-anywhere';
  const href =
    subject &&
    subjectViewHref(
      { id: subject.id, label: subject.title },
      locale,
      'questions',
      new URLSearchParams({
        ...(!global ? { realm: placeId } : {}),
        ...(originHref ? { placeReturn: originHref } : {}),
      }).toString(),
    );

  return (
    <DialogContent className="sm:max-w-md">
      <DialogHeader>
        <DialogTitle>{m.thread_discussion_question_entry()}</DialogTitle>
        <DialogDescription>
          {global ? m.thread_discussion_question_global() : m.thread_discussion_question_realm()}
        </DialogDescription>
      </DialogHeader>
      {available && !failed ? (
        <>
          <EntityPicker
            label={m.wikidesk_find()}
            src={coverSrc}
            value={selection}
            onValueChange={(items) => {
              if (current()) setSelection(items);
            }}
            search={async (text, signal) => {
              if (!current() || signal.aborted) return [];
              try {
                const items = await searchContentSubjects(text, signal);
                return current() && !signal.aborted ? items : [];
              } catch {
                if (current() && !signal.aborted) setFailed(true);
                return [];
              }
            }}
          />
          {href && (
            <div className="flex flex-wrap justify-end gap-2">
              <a
                className={buttonVariants({ variant: askHref ? 'outline' : 'default', className: actionClass })}
                href={href}
                onClick={guard}
                onAuxClick={guard}
                onContextMenu={guard}
              >
                {m.thread_discussion_question_view()}
              </a>
              {askHref ? (
                <a
                  className={buttonVariants({ className: actionClass })}
                  href={askHref}
                  onClick={guard}
                  onAuxClick={guard}
                  onContextMenu={guard}
                >
                  {m.subject_question_ask()}
                </a>
              ) : null}
            </div>
          )}
        </>
      ) : (
        <p role="status" className="text-sm text-muted-foreground">
          {m.search_suggestions_unavailable()}
        </p>
      )}
    </DialogContent>
  );
}
