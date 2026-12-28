import type { Meta, StoryObj } from '@storybook/react-vite';
import {
  folio,
  prepareEditionPages,
  prepareEvidenceRetry,
  prepareShortWindows,
  prepareTrackOrder,
} from '../../../kernel/fake/track-order';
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

export const EditionPages: StoryObj<typeof meta> = {
  beforeEach: () => prepareEditionPages('compare'),
  parameters: {
    docs: {
      description: {
        story:
          'Expand Editions. Choose option 20 (RI-07), then compare with option 1 on the next page (RI-07-D). Check the second disc and return to the first pressing.',
      },
    },
  },
};

export const RevisedEdition: StoryObj<typeof meta> = {
  beforeEach: () => prepareEditionPages('changed'),
  parameters: {
    docs: {
      description: {
        story:
          'RI-07 changes when you turn the page. Try to compare the old selection with RI-07-D, then choose again.',
      },
    },
  },
};

export const RepeatedEdition: StoryObj<typeof meta> = {
  beforeEach: () => prepareEditionPages('repeated'),
  parameters: {
    docs: {
      description: {
        story: 'Option 20 and the next membership on page two both point to RI-07. Check the next distinct pressing.',
      },
    },
  },
};
