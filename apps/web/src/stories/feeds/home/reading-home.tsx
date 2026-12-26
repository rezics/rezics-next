import type { ComponentProps } from 'react';
import { prepareStoryServerRequests } from '../../../../.storybook/react-start';
import { discussionReaderId } from '../../../kernel/fake/board-conversation';
import { PageStory } from '../../page';

// Route visits to the discussion and its recorded revision must use the same reader as Home.
export function ReadingHome(
  props: Pick<ComponentProps<typeof PageStory>, 'visitor' | 'path' | 'onReady' | 'homeFeedFixture'>,
) {
  return (
    <PageStory
      {...props}
      accountId={props.visitor === 'Signed In' ? discussionReaderId : undefined}
      credentialMode={props.visitor === 'Signed In' ? 'session' : 'anonymous'}
      homeFeedFixture={props.homeFeedFixture ?? 'reading'}
      prepareFixture={prepareStoryServerRequests}
    />
  );
}
