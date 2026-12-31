import { visitedPageName } from '../../support/visited-page-name';
import { useStoryMember } from '../../support/visitor';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { catalogueContributor } from '../../../kernel/fake/catalogue-actions';
import { prepareSubjectCollections } from '../../../kernel/fake/collection-subject-choice';
import { likeVisit } from '../../support/like-visit';
import { collectionReadStoryIds } from '../../../kernel/fake/collection-read-stories';
import {
  interruptSceneContinuation,
  musicSubjects,
  narrowSceneReview,
  narrowSceneDownload,
  relocateSceneReview,
} from '../../../kernel/fake/music-showcase';
import accounts from '../../../kernel/recorded/accounts.json';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { subjectHref } from '../../../subject/subject-href';
import { PublicAudioContext } from '../../../features/catalogue/music-playback';
import { audioSamples } from '../../support/audio-samples';
import { PageStory } from '../../page';

function previewAudio(id: string) {
  if (id === musicSubjects.recording.id) return audioSamples[0].url;
  if (id === musicSubjects.early.id) return audioSamples[1].url;
}

function MusicShowcase({
  entry = 'album',
  member: fixedMember,
}: {
  entry?: keyof typeof musicSubjects;
  member?: boolean;
}) {
  const member = useStoryMember(fixedMember);
  const item = musicSubjects[entry];
  const path = subjectHref({ id: item.id, label: item.labels.en! }, getLocale());
  return (
    <PublicAudioContext.Provider value={previewAudio}>
      <PageStory
        path={path.href}
        visitor={member ? 'Signed In' : 'Signed Out'}
        {...(member ? { accountId: entry === 'songbook' ? catalogueContributor : accounts.accounts[0]!.id } : {})}
        credentialMode={member ? 'session' : 'anonymous'}
        audienceFixture="music"
        ratingsFixture={entry === 'sparse' ? 'subject-ratings-empty' : 'subject-ratings-global'}
      />
    </PublicAudioContext.Provider>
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
          'An invented live album, its editions, recordings and concert on the public Subject routes. The two Low Water recordings use CC0 bird and wave previews from Freesound in place of the fictional performances.',
      },
    },
  },
} satisfies Meta<typeof MusicShowcase>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Album: Story = { name: 'Subject' };
export const SceneMusic: Story = {
  name: 'From a scene to an edition',
  args: { entry: 'crossing' },
  parameters: {
    docs: {
      description: {
        story:
          'Compare both cuts at 04:12. Follow the festival recording to the download and check its catalogue number. Return to the cue, then find the same take in the closing credits on the next page.',
      },
    },
  },
};
export const PagedTracks: Story = {
  name: 'Tracks on two pages',
  args: { entry: 'recital' },
  parameters: {
    docs: {
      description: {
        story:
          'Open the other tracks on this page with Enter. Continue from Prelude No. 6, collapse the preview, then use Next page to reach the final four tracks.',
      },
    },
  },
};
export const TrackDisclosureKeyboard: Story = {
  args: { entry: 'recital' },
  tags: ['!dev'],
  play: async ({ canvas, userEvent }) => {
    const show = await canvas.findByRole('button', { name: m.music_listing_expand({ count: 20 }) }, { timeout: 12000 });
    const tracks = within(canvas.getByRole('list', { name: m.album_tracks_title() }));
    await expect(tracks.getAllByRole('listitem')).toHaveLength(5);
    show.focus();
    await userEvent.keyboard('{Enter}');
    await expect(tracks.getByRole('link', { name: /^Prelude No\. 6\b/ })).toHaveFocus();
    await expect(tracks.getAllByRole('listitem')).toHaveLength(20);
    await userEvent.tab();
    await userEvent.keyboard('{Enter}');
    await expect(tracks.getByRole('heading', { name: m.music_listing_track({ position: '6' }) })).toHaveFocus();

    canvas.getByRole('button', { name: m.music_listing_collapse({ count: 5 }) }).focus();
    await userEvent.keyboard(' ');
    await expect(show).toHaveFocus();
    await expect(tracks.getAllByRole('listitem')).toHaveLength(5);
    await userEvent.keyboard('{Enter}');
    await userEvent.keyboard('{Escape}');
    await expect(tracks.getByRole('button', { name: /Prelude No\. 6$/ })).toHaveFocus();

    canvas.getByRole('button', { name: visitedPageName('next') }).focus();
    await userEvent.keyboard('{Enter}');
    await canvas.findByRole('link', { name: /^Prelude No\. 21\b/ });
    await expect(canvas.getByRole('heading', { name: m.album_tracks_title() })).toHaveFocus();
    const lastPage = within(canvas.getByRole('list', { name: m.album_tracks_title() }));
    await expect(lastPage.getAllByRole('listitem')).toHaveLength(4);
  },
};

export const SameTitleEditions: Story = {
  name: 'Two vinyl pressings and a CD',
  args: { entry: 'reissue' },
  parameters: {
    docs: {
      description: {
        story:
          'Check the three editions of Soundings. Find the 2024 vinyl, open its title and verify catalogue number NQ-12-LP. Return to compare it with the original pressing.',
      },
    },
  },
};
export const Visitor: Story = { globals: { visitor: 'guest' } };
export const AlbumWithoutRecordings: Story = {
  globals: { visitor: 'member' },
  args: { entry: 'songbook', member: true },
  play: async ({ canvasElement }) => {
    const link = await within(canvasElement).findByRole('link', { name: /^Tide tables/ }, { timeout: 12000 });
    const destination = new URL(link.getAttribute('href')!, location.origin);
    await expect(destination.origin).toBe(location.origin);
    await expect(destination.pathname).toContain('/subjects/');
    await expect(destination.searchParams.get('via')).toContain(musicSubjects.songbook.id);
    await expect(link).not.toHaveAttribute('target', '_blank');
    await expect(canvasElement.querySelector('[data-slot=album-track-reader] audio')).toBeNull();
  },
};
export const SparseAlbum: Story = { args: { entry: 'sparse' } };
export const Edition: Story = { args: { entry: 'edition' } };
export const Recording: Story = { args: { entry: 'recording' } };
export const RecordingScenes: Story = {
  name: 'Follow a recording to another scene',
  render: () => (
    <PageStory
      path={
        subjectHref({ id: musicSubjects.recording.id, label: musicSubjects.recording.labels.en! }, getLocale()).href
      }
      visitor="Signed Out"
      credentialMode="anonymous"
      audienceFixture="music"
      prepareFixture={interruptSceneContinuation}
    />
  ),
  parameters: {
    docs: {
      description: {
        story:
          'Follow the closing credits to cue 13, then return. Compare the two recordings in A light on shore. Expand the list and retry the interrupted second page to reach Across the strait.',
      },
    },
  },
};
export const CueSheet: Story = {
  name: 'Revisit two uses of one recording',
  render: () => (
    <PageStory
      path={
        subjectHref({ id: musicSubjects.recording.id, label: musicSubjects.recording.labels.en! }, getLocale()).href
      }
      visitor="Signed Out"
      credentialMode="anonymous"
      audienceFixture="music"
      prepareFixture={narrowSceneReview}
    />
  ),
  parameters: {
    docs: {
      description: {
        story:
          'Keep the first two uses of Low Water in this tab. Open the cue sheet. The saved page now shows only the first use. Retry to see both times again and reopen the closing credits.',
      },
    },
  },
};
export const CuePaper: Story = {
  name: 'Review a cue sheet before download',
  render: () => (
    <PageStory
      path={
        subjectHref({ id: musicSubjects.recording.id, label: musicSubjects.recording.labels.en! }, getLocale()).href
      }
      visitor="Signed Out"
      credentialMode="anonymous"
      audienceFixture="music"
      prepareFixture={narrowSceneDownload}
    />
  ),
  parameters: {
    docs: {
      description: {
        story:
          'Keep the first two uses of Low Water. Open the sheet and preview the text. On download the second credit disappears. Accept the current first credit, preview the gap and download again.',
      },
    },
  },
};
export const RelocateCue: Story = {
  name: 'Update a cue after it changes pages',
  render: () => (
    <PageStory
      path={
        subjectHref({ id: musicSubjects.recording.id, label: musicSubjects.recording.labels.en! }, getLocale()).href
      }
      visitor="Signed Out"
      credentialMode="anonymous"
      audienceFixture="music"
      prepareFixture={relocateSceneReview}
    />
  ),
  parameters: {
    docs: {
      description: {
        story:
          'Keep the first two uses of Low Water in this tab. Open the cue sheet. Use the current first credit. Close and start again. On page 2 find the ending at 42:18 and update cue 2. Reopen the sheet to revisit it.',
      },
    },
  },
};
export const NoScenes: Story = { name: 'Recording without visible scenes', args: { entry: 'unplaced' } };
export const Composition: Story = { args: { entry: 'composition' } };
const saving = likeVisit(false);
function preparePlaylist() {
  const releaseLike = saving.prepareFixture();
  const releaseCollections = prepareSubjectCollections(false, 'music');
  return () => {
    releaseCollections();
    releaseLike();
  };
}
export const Reprise: Story = {
  name: 'Add a recording again',
  render: () => (
    <PageStory
      visitor="Signed In"
      {...saving}
      prepareFixture={preparePlaylist}
      path={
        subjectHref({ id: musicSubjects.recording.id, label: musicSubjects.recording.labels.en! }, getLocale()).href
      }
      audienceFixture="music"
    />
  ),
};
export const Playlist: Story = {
  render: () => (
    <PublicAudioContext.Provider value={previewAudio}>
      <PageStory
        visitor="Signed Out"
        path={'/collections/' + collectionReadStoryIds.playlist}
        audienceFixture="music"
      />
    </PublicAudioContext.Provider>
  ),
};
export const Compositions: Story = {
  name: 'Playlist of compositions',
  render: () => (
    <PageStory
      visitor="Signed Out"
      path={'/collections/' + collectionReadStoryIds.compositions}
      audienceFixture="music"
    />
  ),
};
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
