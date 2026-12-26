import type { Meta, StoryObj } from '@storybook/react-vite';
import { PageStory } from '../../page';
import { author, placedChapterPath, prepareManuscript } from './studio-manuscript-fixture';

const meta = {
  title: 'Content/Studio/Play a draft',
  id: 'connected-studio-narrata-trial',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;

const prepareTrial = prepareManuscript('trial');

export const Draft: StoryObj<typeof meta> = {
  name: 'The signal desk, quay and rail junction',
  render: () => (
    <PageStory
      path={placedChapterPath}
      visitor="Signed In"
      accountId={author.accountId}
      credentialMode="session"
      prepareFixture={prepareTrial}
    />
  ),
};
