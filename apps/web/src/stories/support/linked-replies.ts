import { prepareStoryServerRequests } from '../../../.storybook/react-start';
import { prepareLinkedReplies } from '../../kernel/fake/authored-replies';
import thread from '../../kernel/recorded/thread.json';
import type { ThreadPageAuthor } from '../../threads/thread-page';

export function prepareReplyVisit(author: ThreadPageAuthor, ids = [thread.thread.id]) {
  const releaseRequests = prepareStoryServerRequests();
  const releaseReplies = prepareLinkedReplies(author, ids);
  return () => {
    releaseReplies();
    releaseRequests();
  };
}
