import { prepareStoryServerRequests } from '../../../.storybook/react-start';
import { likeReader, prepareLikes } from '../../kernel/fake/like-choice';

export function likeVisit(records: boolean | 'discussions') {
  return {
    accountId: likeReader,
    credentialMode: 'session' as const,
    prepareFixture() {
      const requests = prepareStoryServerRequests();
      const release = prepareLikes(records);
      return () => {
        release();
        requests();
      };
    },
  };
}
