import type { Meta, StoryObj } from '@storybook/react-vite';
import { mangaSubjects, prepareNarrativeShowcase } from '../../../kernel/fake/a-narrative-showcase';
import accounts from '../../../kernel/recorded/accounts.json';
import { getLocale } from '../../../paraglide/runtime.js';
import { subjectViewHref } from '../../../subject/subject-href';
import { PageStory } from '../../page';

function MangaShowcase({
  entry = 'series',
  view = 'overview',
  member = false,
}: {
  entry?: keyof typeof mangaSubjects;
  view?: 'overview' | 'contents';
  member?: boolean;
}) {
  const subject = mangaSubjects[entry];
  return (
    <PageStory
      path={subjectViewHref({ id: subject.id, label: subject.labels.en! }, getLocale(), view)}
      visitor={member ? 'Signed In' : 'Signed Out'}
      {...(member ? { accountId: accounts.accounts[0]!.id } : {})}
      credentialMode={member ? 'session' : 'anonymous'}
      previewNewTabs
      prepareFixture={prepareNarrativeShowcase}
      audienceFixture="manga"
      ratingsFixture={entry === 'sparse' ? 'subject-ratings-empty' : 'subject-ratings-global'}
    />
  );
}

const meta = {
  title: 'Subjects/Manga/Overview',
  id: 'pages-subjects-manga-showcase',
  component: MangaShowcase,
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'Follow the invented series After the Last Tram to eight volumes, their chapters and the characters appearing in its opening story arc.',
      },
    },
  },
} satisfies Meta<typeof MangaShowcase>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Series: Story = { args: { member: true } };
export const Visitor: Story = {};
export const SparseSeries: Story = { args: { entry: 'sparse' } };
export const Volume: Story = { args: { entry: 'volume' } };
export const Contents: Story = { args: { view: 'contents' } };
export const StoryArc: Story = { args: { entry: 'arc' } };
