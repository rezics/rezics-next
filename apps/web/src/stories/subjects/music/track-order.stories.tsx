import type { Meta, StoryObj } from '@storybook/react-vite';
import { folio, prepareEvidenceRetry, prepareShortWindows, prepareTrackOrder } from '../../../kernel/fake/track-order';
import { getLocale } from '../../../paraglide/runtime';
import { subjectHref } from '../../../subject/subject-href';
import { PageStory } from '../../page';

function Album() {
  return (
    <PageStory
      path={subjectHref({ id: folio.id, label: folio.labels.en! }, getLocale()).href}
      visitor="Signed Out"
      credentialMode="anonymous"
      audienceFixture="music"
      ratingsFixture="subject-ratings-empty"
    />
  );
}
const meta = {
  title: 'Subjects/Music/Track order',
  id: 'pages-subjects-track-order',
  component: Album,
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'Check RI-07 and RI-07-D. Compare their lists and retry the second page. Follow the repeated recording to the insert on disc two. RI-07-P has no indexed tracks.',
      },
    },
  },
} satisfies Meta<typeof Album>;
export default meta;
export const Reissue: StoryObj<typeof meta> = { beforeEach: prepareTrackOrder };
export const Unnumbered: StoryObj<typeof meta> = {
  beforeEach: prepareShortWindows,
  parameters: {
    docs: {
      description: {
        story:
          'Check RI-07 and RI-07-D. Find Behind the fold across five short windows on the reissue. Its position, duration and source are unknown. Compare both appearances of The glass kiln with a sleeve timing near 4 min 40 sec.',
      },
    },
  },
};

export const EvidenceRetry: StoryObj<typeof meta> = {
  beforeEach: prepareEvidenceRetry,
  parameters: {
    docs: {
      description: {
        story:
          'Compare RI-07 with RI-07-D. Find lens, continue on B and check A 1 and B 21. Open the checked title on B, retry its unavailable source and return to compare with B 2.',
      },
    },
  },
};
