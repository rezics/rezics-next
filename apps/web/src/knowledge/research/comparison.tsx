import { lazy, Suspense, useState } from 'react';
import { m } from '../../paraglide/messages.js';
import { useSession } from '../../session/query';
import { usePrivateNoteEntry } from '../note-entry';
import type { KnowledgeInitialDraft } from '../private-page';
import type { citedResearchDraft } from './draft';

const Editor = lazy(async () => ({ default: (await import('../private-page')).KnowledgePrivatePage }));

/** The same unsaved, unshared entry as Research. The editor owns destination, permission and write recovery. */
export function useComparisonNote() {
  const session = useSession();
  const admitted = usePrivateNoteEntry();
  const [note, setNote] = useState<KnowledgeInitialDraft>();
  const viewer = session.state === 'signed-in' && session.subject;
  const csrfToken = session.csrfToken;
  const begin =
    viewer && csrfToken && admitted
      ? ({ subjectId, draft }: NonNullable<ReturnType<typeof citedResearchDraft>>) =>
          setNote({ subjectId, draft, viewer, csrfToken })
      : undefined;
  const editor = note && (
    <Suspense fallback={<p role="status">{m.knowledge_private_preparing()}</p>}>
      <Editor address={{ kind: 'create', subjectId: note.subjectId }} initialDraft={note} />
    </Suspense>
  );
  return { editor, begin };
}
