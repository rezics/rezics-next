import { useCallback } from 'react';
import { inboxStoryRecipient, prepareInboxVisit } from '../../../kernel/fake/notifications';
import { PageStory } from '../../page';

/** Preserve one fixture across the actual router's list, source, detail and Back visits. */
export function InboxVisit({ fixture }: { fixture: string }) {
  const prepareFixture = useCallback(() => prepareInboxVisit(fixture), [fixture]);
  return (
    <PageStory
      visitor="Signed In"
      accountId={inboxStoryRecipient}
      credentialMode="session"
      prepareFixture={prepareFixture}
      path={`/inbox?fixture=${fixture}`}
    />
  );
}
