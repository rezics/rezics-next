import type { Meta, StoryObj } from '@storybook/react-vite';
import posts from '../../../kernel/recorded/thread-posts.json';
import thread from '../../../kernel/recorded/thread.json';
import { getLocale } from '../../../paraglide/runtime.js';
import { threadLocation } from '../../../threads/thread-href';
import { PageStory } from '../../page';

const reply = posts.posts[1]!;

// The reader checks the browser address as well as the router before moving focus.
function receiveReply() {
  const original = new URL(window.location.href);
  const visit = new URL(original);
  visit.searchParams.set('post', reply.id);
  visit.hash = `post-${reply.id}`;
  window.history.replaceState(window.history.state, '', visit);
  return () => window.history.replaceState(window.history.state, '', original);
}

const meta = {
  title: 'Content/Sharing/Shared reply',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;

export const OpenReply: StoryObj<typeof meta> = {
  name: 'Follow a link to the second post as a visitor',
  render: () => (
    <PageStory
      visitor="Signed Out"
      prepareFixture={receiveReply}
      path={threadLocation(getLocale(), thread.thread, undefined, reply.id)}
    />
  ),
};
