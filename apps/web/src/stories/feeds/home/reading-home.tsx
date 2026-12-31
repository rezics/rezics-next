import type { ComponentProps } from 'react';
import { prepareStoryServerRequests } from '../../../../.storybook/react-start';
import { discussionReaderId } from '../../../kernel/fake/board-conversation';
import { useStoryVisitor } from '../../support/visitor';
import { PageStory } from '../../page';

// Route visits to the discussion and its recorded revision must use the same reader as Home.
export function ReadingHome(
  props: Pick<ComponentProps<typeof PageStory>, 'visitor' | 'path' | 'onReady' | 'homeFeedFixture'>,
) {
  const visitor = useStoryVisitor(props.visitor);
  return (
    <PageStory
      {...props}
      visitor={visitor}
      accountId={visitor === 'Signed In' ? discussionReaderId : undefined}
      credentialMode={visitor === 'Signed In' ? 'session' : 'anonymous'}
      homeFeedFixture={props.homeFeedFixture ?? 'reading'}
      prepareFixture={prepareStoryServerRequests}
    />
  );
}
