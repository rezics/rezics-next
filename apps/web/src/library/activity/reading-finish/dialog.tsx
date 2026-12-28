import { useLayoutEffect, useState, type ComponentProps } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { m } from '../../../paraglide/messages.js';
import { useLibraryWorkspaceAdmission } from '../../application';
import { ReadingFeedbackAction } from '../../reading-signals/action';
import { useRecordDefault } from '../../record-audience';
import type { SubjectReference } from '../../subject-ref';
import { readingPort } from './port';
import { ReadingReview } from './review';

const operations = [
  'progress_session.read',
  'progress_session.list',
  'progress_session.complete',
  'progress_session_journal.read',
  'progress_session_journal.update',
  'progress_session.create',
  'library_entry.get',
  'library_entry.put',
] as const;

export default function ReadingDialog({
  subject,
  session,
  current,
  onResult,
  controller,
}: Pick<ComponentProps<typeof ReadingReview>, 'session' | 'current' | 'onResult'> & {
  subject: SubjectReference;
  controller: AbortController;
}) {
  const { store, value } = useLibraryWorkspaceAdmission(operations);
  const preference = useRecordDefault('state');
  const viewer = value.subject;
  const credential = store.headers(viewer)?.['x-csrf-token'];
  const client = useQueryClient();
  // A closed drawer hides its content with React Activity. Keep the transport with the
  // originating action so hiding and reopening it cannot abort an exact retry.
  const [visit] = useState(() =>
    viewer && credential && value.allowed.slice(0, 5).every(Boolean)
      ? {
          value,
          credential,
          port: readingPort(subject, { expectedReader: viewer, expectedCredential: credential }, controller.signal),
        }
      : null,
  );
  const allowed = visit && visit.value === value && visit.credential === credential && !controller.signal.aborted;
  useLayoutEffect(() => {
    if (!allowed) controller.abort();
  }, [controller, allowed]);
  if (!allowed) return <p role="alert">{m.library_progress_refused()}</p>;
  const live = () =>
    current() &&
    !controller.signal.aborted &&
    store.read() === value &&
    store.headers(viewer)?.['x-csrf-token'] === credential;
  return (
    <ReadingReview
      subjectId={subject.id}
      session={session}
      port={visit.port}
      current={live}
      defaultAudience={preference}
      canCreate={store.allowed('progress_session.create')}
      canChangeShelf={store.allowed('library_entry.get') && store.allowed('library_entry.put')}
      onResult={(result) => {
        onResult(result);
        if (session && !result.busy && live())
          void client.invalidateQueries({ queryKey: ['private-occurrence-journal', viewer, credential, session.id] });
      }}
      feedback={(subjectId) => (
        <ReadingFeedbackAction
          subjectId={subjectId}
          title={
            subjectId === subject.id
              ? subject.label
              : [subject.label, m.content_edition_id(), shortenIdentifier(subjectId)].join(' · ')
          }
        />
      )}
    />
  );
}
