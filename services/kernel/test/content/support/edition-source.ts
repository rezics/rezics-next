import { encodeReceiptKey } from '../../../src/command/receipt-key.ts';
import { testReceiptKeys } from '../../support/receipt-keys.ts';
import { GLOBAL_CONTEXT } from '../../../src/semantic/contract/global-context.ts';

type Create = <T extends Record<string, unknown>>(path: string, body: unknown) => Promise<T>;
type Subject = { subject: { id: string } };

/** Keep the pinned subject and an unassociated comparison subject independent of the source Realm. */
export async function createEditionSource(
  create: Create,
  label: string,
  visibility: 'public' | 'protected' = 'public',
) {
  const scheme = await create<Subject>('/v1/subjects', {
    type: 'skos:ConceptScheme',
    labels: { en: 'Edition topics' },
  });
  const concept = await create<Subject>('/v1/subjects', {
    type: 'skos:Concept',
    labels: { en: label },
    statements: {
      'skos:inScheme': [{ property: { id: 'skos:inScheme' }, value: { type: 'value', content: scheme.subject.id } }],
    },
  });
  const { realm } = await create<{ realm: { realmId: string } }>('/v1/realms', {
    title: 'Edition realm',
    visibility,
    contextId: GLOBAL_CONTEXT,
  });
  return { scheme: scheme.subject.id, subjectId: concept.subject.id, placeId: realm.realmId };
}

/** The operation retains its original key. Its receipt stores only the principal-bound token. */
export function editionReceiptKey(authorId: string, key: string, kind = 'content.edition.publish') {
  return encodeReceiptKey(testReceiptKeys(), kind, { kind: 'account', id: authorId }, key);
}
