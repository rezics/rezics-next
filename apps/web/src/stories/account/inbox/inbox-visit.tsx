import { useCallback } from 'react';
import { prepareReplyVisit } from '../../support/linked-replies';
import { inboxStoryRecipient, prepareInboxVisit, type ReplyOpening } from '../../../kernel/fake/notifications';
import { prepareRoutedReadingFixture } from '../../../kernel/fake/settings-preferences-reading';
import { PageStory } from '../../page';

/** Preserve one fixture across the actual router's list, source, detail and Back visits. */
export function InboxVisit({ fixture, path, opening }: { fixture: string; path?: string; opening?: ReplyOpening }) {
  const prepareFixture = useCallback(() => {
    const releaseReplies = prepareReplyVisit({
      id: inboxStoryRecipient,
      displayName: 'Ellis Chen',
      handle: null,
      avatar: null,
    });
    const releaseSettings =
      fixture === 'discussion-alerts' ? prepareRoutedReadingFixture(inboxStoryRecipient) : undefined;
    const releaseVisit = prepareInboxVisit(fixture, opening);
    return () => {
      releaseSettings?.();
      releaseVisit();
      releaseReplies();
    };
  }, [fixture, opening]);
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
