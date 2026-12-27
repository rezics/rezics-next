import type { Meta, StoryObj } from '@storybook/react-vite';
import { folio, prepareTrackOrder } from '../../../kernel/fake/track-order';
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
  beforeEach: prepareTrackOrder,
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
export const Reissue: StoryObj<typeof meta> = {};
