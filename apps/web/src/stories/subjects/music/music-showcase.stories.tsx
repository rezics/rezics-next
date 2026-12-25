import type { Meta, StoryObj } from '@storybook/react-vite';
import { musicIdentities, musicSubjects } from '../../../kernel/fake/music-showcase';
import accounts from '../../../kernel/recorded/accounts.json';
import { getLocale } from '../../../paraglide/runtime.js';
import { subjectHref } from '../../../subject/subject-href';
import { PageStory } from '../../page';

// Keep the opener's checks and track inspection mounted when a real link opens another tab.
function musicTab(destination: URL, member: boolean) {
  const [, locale, resource, id] = destination.pathname.split('/');
  if (locale !== getLocale() || resource !== 'subjects' || !id || !musicIdentities.has(id)) return;
  const preview = new URL('iframe.html', window.location.href);
  preview.searchParams.set('viewMode', 'story');
  preview.searchParams.set('id', 'pages-subjects-music-showcase--' + (member ? 'exact-member' : 'exact'));
  preview.searchParams.set('globals', 'locale:' + locale);
  preview.searchParams.set('subject', destination.pathname + destination.search + destination.hash);
  return preview;
}
const guestTab = (url: URL) => musicTab(url, false);
const memberTab = (url: URL) => musicTab(url, true);

function MusicShowcase({
  entry = 'album',
  member = false,
}: {
  entry?: keyof typeof musicSubjects | 'exact';
  member?: boolean;
}) {
  const item = musicSubjects[entry === 'exact' ? 'edition' : entry];
  const target = entry === 'exact' ? new URLSearchParams(window.location.search).get('subject') : null;
  const path = subjectHref({ id: item.id, label: item.labels.en! }, getLocale());
  return (
    <PageStory
      path={
        target?.startsWith('/' + getLocale() + '/subjects/') && musicIdentities.has(target.split('/')[3] ?? '')
          ? target
          : path.href
      }
      visitor={member ? 'Signed In' : 'Signed Out'}
      {...(member ? { accountId: accounts.accounts[0]!.id } : {})}
      credentialMode={member ? 'session' : 'anonymous'}
      previewNewTabs={member ? memberTab : guestTab}
      audienceFixture="music"
      ratingsFixture={entry === 'sparse' ? 'subject-ratings-empty' : 'subject-ratings-global'}
    />
  );
}

const meta = {
  title: 'Subjects/Music/Albums and performances',
  id: 'pages-subjects-music-showcase',
  component: MusicShowcase,
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'An invented live album, its editions, recordings and concert on the public Subject routes. All examples use the released catalogue vocabulary and synthetic responses.',
      },
    },
  },
} satisfies Meta<typeof MusicShowcase>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Album: Story = { name: 'Subject', args: { member: true } };
export const SameTitleEditions: Story = {
  name: 'Two vinyl pressings and a CD',
  args: { entry: 'reissue' },
  parameters: {
    docs: {
      description: {
        story:
          'Check the three editions of Soundings. Find the 2024 vinyl, open its title in another tab and verify catalogue number NQ-12-LP. Return to compare it with the original pressing.',
      },
    },
  },
};
export const Exact: Story = { args: { entry: 'exact' }, tags: ['!dev', '!test'] };
export const ExactMember: Story = { args: { entry: 'exact', member: true }, tags: ['!dev', '!test'] };
export const Visitor: Story = {};
export const SparseAlbum: Story = { args: { entry: 'sparse' } };
export const Edition: Story = { args: { entry: 'edition' } };
export const Recording: Story = { args: { entry: 'recording' } };
export const Concert: Story = { args: { entry: 'event' } };
export const SummerSessions: Story = {
  name: 'One festival, two stages',
  args: { entry: 'festival' },
  parameters: {
    docs: {
      description: {
        story:
          'Find the outdoor stage, visit its page, return and check the indoor venue. The lead names only the places a visitor can see without revealing spoilers.',
      },
    },
  },
};
export const Venue: Story = { args: { entry: 'venue' } };
export const Area: Story = { args: { entry: 'area' } };
export const Instrument: Story = { args: { entry: 'instrument' } };
