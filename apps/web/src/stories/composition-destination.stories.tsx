import type { Meta } from '@storybook/react-vite';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { within } from 'storybook/test';
import { littlePrinceRealm } from '../kernel/fake/little-prince-readers';
import { communitySubject } from '../kernel/fake/subject-community';
import { m } from '../paraglide/messages.js';
import { PageStory, newThreadReady } from './page';

const meta = {
  title: 'Community/Authoring/Composition Destination',
  id: 'pages-threads-composition-destination',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;

export const Discussion = {
  render: () => (
    <PageStory visitor="Signed In" credentialMode="session" path={`/discussions/new/${littlePrinceRealm.realmId}`} />
  ),
  play: newThreadReady,
};

export const Review = {
  render: () => (
    <PageStory
      visitor="Signed In"
      credentialMode="session"
      path={`/subjects/${communitySubject.id}/publish/${PAGE_GLOBAL_CONTEXT}/review`}
    />
  ),
  play: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await within(canvasElement).findByRole('heading', { level: 1, name: m.thread_review_write() });
  },
};
