import type { Meta, StoryObj } from '@storybook/react-vite';
import { delta, preparePressings, pressingId } from '../../../kernel/fake/album-pressings';
import { resetLoansStoryMode, setLoansStoryMode } from '../../../kernel/fake/loans';
import accounts from '../../../kernel/recorded/accounts.json';
import { getLocale } from '../../../paraglide/runtime';
import { subjectHref } from '../../../subject/subject-href';
import { PageStory } from '../../page';

function Pressings({ member = true, pair = false }: { member?: boolean; pair?: boolean }) {
  return (
    <PageStory
      path={
        pair
          ? '/library/copies?subjectId=' + pressingId
          : subjectHref({ id: delta.id, label: delta.labels.en! }, getLocale()).href
      }
      visitor={member ? 'Signed In' : 'Signed Out'}
      {...(member ? { accountId: accounts.accounts[0]!.id } : {})}
      credentialMode={member ? 'session' : 'anonymous'}
      audienceFixture="music"
      ratingsFixture="subject-ratings-empty"
    />
  );
}

const meta = {
  title: 'Subjects/Music/Album pressings',
  id: 'pages-subjects-album-pressings',
  component: Pressings,
  beforeEach({ args }) {
    const clear = preparePressings(args.pair);
    setLoansStoryMode('copy');
    return () => {
      clear();
      resetLoansStoryMode();
    };
  },
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'Check SL-41 and SL-41-R. Compare the opening take on both. Retry the second page of SL-41-R, verify the sleeve citation and add a copy there. SL-41 already has a copy. SL-41-X opens with a different recording under the same title.',
      },
    },
  },
} satisfies Meta<typeof Pressings>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Collector: Story = {};
export const Guest: Story = { args: { member: false } };
// Compare both copies. Inspect each without saving, then clear only the first sleeve grade.
export const Condition: Story = { args: { pair: true }, name: 'Two copies of SL-41 with opposite grades' };
