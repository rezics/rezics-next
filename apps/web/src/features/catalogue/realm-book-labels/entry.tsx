import { useMemo } from 'react';
import { changeRealmLabel, readRealmLabels } from '../../../community/realm-book-label-actions';
import { useOperationAdmission } from '../../../kernel/exposure';
import { getLocale } from '../../../paraglide/runtime.js';
import { useSession } from '../../../session/query';
import { contentSubjectSearch } from '../../../threads/content-subject-search';
import { classifySubjectInput } from '../../../subject/pasted-reference';
import { RealmBookLabelView, type RealmLabelTransport } from './view';

export function RealmBookLabels({ book, title }: { book: string; title: string }) {
  const admitted = useOperationAdmission('realm.book_labels', undefined, true) === 'available';
  const canWrite = useOperationAdmission('realm.decide_book_label', undefined, true) === 'available';
  const { state, subject, csrfToken } = useSession();
  const transport = useMemo<RealmLabelTransport | null>(() => {
    if (!admitted || state !== 'signed-in' || !subject) return null;
    const concepts = contentSubjectSearch('skos:Concept');
    return {
      canWrite: canWrite && !!csrfToken,
      viewer: subject,
      read: (realmId, query, signal) => readRealmLabels({ data: { reader: subject, realmId, query }, signal }),
      change: (realmId, change, key) =>
        canWrite && csrfToken
          ? changeRealmLabel({
              data: { reader: subject, realmId, change, key },
              headers: { 'X-CSRF-Token': csrfToken },
            })
          : Promise.resolve({ kind: 'denied' }),
      search: Object.assign(
        (text: string, signal: AbortSignal) => {
          const input = classifySubjectInput(text, window.location.origin);
          // A pasted identity can go straight to native review even when Search is closed.
          if (input.kind === 'exact')
            return Promise.resolve([
              { id: input.subjectId, title: input.subjectId, types: [], typeLabel: '', cover: null },
            ]);
          return concepts(text, signal);
        },
        { page: concepts.page, canSearchAll: concepts.canSearchAll },
      ),
    };
  }, [admitted, canWrite, state, subject, csrfToken]);
  return (
    transport && (
      <RealmBookLabelView
        key={JSON.stringify([book, getLocale(), subject, transport.canWrite])}
        book={book}
        title={title}
        transport={transport}
      />
    )
  );
}
