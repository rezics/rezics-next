import type {
  RealmPublicationPreparation,
  PublicationPresentation,
} from '../../community/realm-publication-preparation';

export type StoryDecision = RealmPublicationPreparation['current'];

// A single illustrative decision. Reuse the generated contract, never infer authority from shelf visibility.
export function storyPublicationReview(
  accountId: string,
  realm: RealmPublicationPreparation['realm'],
  subjectId: string,
  presentation: PublicationPresentation,
  current: StoryDecision,
): RealmPublicationPreparation {
  const head = current?.publicationId ?? null;
  const command = (suffix: string) => ({
    method: 'POST' as const,
    subjectId,
    expectedHead: head,
    ifMatch: head === null ? null : JSON.stringify(head),
    href: `/v1/realms/${realm.realmId}/publications${suffix}`,
  });
  return {
    realm,
    subject: {
      originalId: subjectId,
      currentId: subjectId,
      presentation: { original: presentation, terminal: structuredClone(presentation) },
    },
    current,
    commands: {
      publish: command(''),
      withdraw: head ? command(`/${subjectId}:withdraw`) : null,
      reject: head ? command(`/${subjectId}:reject`) : null,
    },
    viewer: { accountId, clientId: 'fixture', authnEpoch: 1 },
    recovery: { requestIdentity: 'unknown', replay: 'original-command' },
  };
}
