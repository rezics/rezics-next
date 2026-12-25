import { useCallback } from 'react';
import { prepareStoryServerRequests } from '../../../../.storybook/react-start';
import { inboxStoryRecipient, prepareInboxVisit } from '../../../kernel/fake/notifications';
import { PageStory } from '../../page';

/** Preserve one fixture across the actual router's list, source, detail and Back visits. */
export function InboxVisit({ fixture, path }: { fixture: string; path?: string }) {
  const prepareFixture = useCallback(() => {
    const releaseRequests = prepareStoryServerRequests();
    const releaseVisit = prepareInboxVisit(fixture);
    return () => {
      releaseVisit();
      releaseRequests();
    };
  }, [fixture]);
  return (
    <PageStory
      visitor="Signed In"
      accountId={inboxStoryRecipient}
      credentialMode="session"
      prepareFixture={prepareFixture}
      path={path ?? `/inbox?fixture=${fixture}`}
    />
  );
}
