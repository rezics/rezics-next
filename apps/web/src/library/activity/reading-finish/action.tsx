import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { useOperation } from '../../../kernel/exposure';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { entryTargetScope } from '../../entry-title';
import type { LibrarySubject } from '../../reads';
import type { SubjectReference } from '../../subject-ref';
import type { SubjectSlotEntry } from '../../subject-slot';
import { displayLibraryTitle } from '../../title';
import type { ProgressSessionCore } from '../progress/progress-reads';

const ReadingDialog = lazy(() => import('./dialog'));

export const bookReading = (type: string) => type === 'schema:Book' || type === 'bf:Instance';

type Options = {
  subject: SubjectReference | null;
  admitted: boolean;
  editionFacts?: readonly string[] | undefined;
  session?: ProgressSessionCore | undefined;
  current: () => boolean;
  refresh: (entry?: SubjectSlotEntry) => void;
};

export function useReadingAction({ subject, admitted, editionFacts, session, current, refresh }: Options) {
  const [open, show] = useState(false);
  const [visit, setVisit] = useState<{ owner: string; id: string; controller: AbortController }>();
  const control = useRef<HTMLElement | null>(null);
  const result = useRef<{ busy: boolean; attempted: boolean; retry?: boolean; entry?: SubjectSlotEntry }>({
    busy: false,
    attempted: false,
  });
  const owner = JSON.stringify([subject?.id, subject?.type, subject?.label, session?.id, session?.revision]);
  useEffect(() => () => visit?.controller.abort(), [visit]);
  const available =
    subject &&
    bookReading(subject.type) &&
    admitted &&
    (!session ||
      (session.subjectId === subject.id &&
        session.state === 'active' &&
        session.allowedActions?.open.allowed !== false &&
        session.allowedActions?.complete.allowed !== false));
  if (visit && (!available || visit.owner !== owner)) {
    setVisit(undefined);
    show(false);
  }
  if (!subject || !available) return null;
  return {
    start: (trigger: HTMLElement | null) => {
      if (!current()) return;
      control.current = trigger;
      if (!visit || !result.current.retry || visit.controller.signal.aborted) {
        result.current = { busy: false, attempted: false };
        setVisit({ owner, id: crypto.randomUUID(), controller: new AbortController() });
      }
      show(true);
    },
    dialog: visit?.owner === owner && (
      <ResponsiveDialog
        key={visit.id}
        open={open}
        onOpenChange={(next) => {
          if (result.current.busy && !visit.controller.signal.aborted && current()) return;
          show(next);
        }}
        onOpenChangeComplete={(visible) => {
          if (!visible && !result.current.retry) {
            setVisit(undefined);
            if (result.current.attempted && current()) refresh(result.current.entry);
          }
        }}
        title={m.reading_finish_action()}
        description={[subject.label, entryTargetScope(subject, editionFacts)].filter(Boolean).join(' · ')}
        closeLabel={m.library_entry_reading_close()}
        finalFocus={() => control.current ?? false}
      >
        {(open || result.current.retry) && (
          <Suspense fallback={<p role="status">{m.library_occurrence_loading()}</p>}>
            <ReadingDialog
              controller={visit.controller}
              subject={subject}
              session={session}
              current={current}
              onResult={(state) => {
                result.current = state;
              }}
            />
          </Suspense>
        )}
      </ResponsiveDialog>
    ),
  };
}

export function ProgressReadingAction({
  subject,
  session,
  current,
  refresh,
}: Omit<Options, 'subject' | 'admitted'> & { subject: LibrarySubject }) {
  const admitted = useOperation('progress_session.complete');
  const action = useReadingAction({
    admitted,
    subject: { id: subject.id, type: subject.type, label: displayLibraryTitle(subject.label, getLocale()).text },
    session,
    current,
    refresh,
  });
  if (!action) return null;
  return (
    <>
      <Button
        type="button"
        className="ui-control h-auto whitespace-normal"
        variant="outline"
        onClick={(event) => action.start(event.currentTarget)}
      >
        {m.reading_finish_action()}
      </Button>
      {action.dialog}
    </>
  );
}
