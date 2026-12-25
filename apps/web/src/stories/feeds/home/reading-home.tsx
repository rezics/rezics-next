import type { ComponentProps } from 'react';
import { prepareStoryServerRequests } from '../../../../.storybook/react-start';
import { discussionReaderId } from '../../../kernel/fake/board-conversation';
import { PageStory } from '../../page';

// The discussion reached from Home checks the signed-in reader before requesting reply status.
export function ReadingHome(
  props: Pick<ComponentProps<typeof PageStory>, 'visitor' | 'path' | 'onReady' | 'homeFeedFixture'>,
) {
  return (
    <PageStory
      {...props}
      accountId={props.visitor === 'Signed In' ? discussionReaderId : undefined}
      prepareSessionOnEntry={props.visitor === 'Signed In'}
      homeFeedFixture={props.homeFeedFixture ?? 'reading'}
      prepareFixture={prepareStoryServerRequests}
    />
  );
}
