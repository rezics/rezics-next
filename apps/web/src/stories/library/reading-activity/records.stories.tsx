import { expect, within } from 'storybook/test';
import { m } from '../../../paraglide/messages.js';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { prepareStoryServerRequests } from '../../../../.storybook/react-start';
import { prepareRecords, profileId } from '../../../kernel/fake/library-records';
import { PageStory } from '../../page';

export default {
  title: 'Library/Reading Activity/Records',
  id: 'pages-library-records',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
function records(path: string, fail = false, archive = false) {
  const prepareFixture = () => {
    const release = prepareStoryServerRequests();
    const reset = prepareRecords(fail, archive);
    return () => {
      reset();
      release();
    };
  };
  return () => (
    <PageStory
      visitor="Signed In"
      accountId="01a17a3a-20f5-72aa-9f14-f4cc56678189"
      path={'/library/records' + path}
      credentialMode="session"
      prepareFixture={prepareFixture}
    />
  );
}
export const Owner: StoryObj = { render: records('') };
export const TrackedArchive: StoryObj = { render: records('', false, true) };
export const PublicProfile: StoryObj = {
  render: records('?accountId=' + profileId),
  play: async ({ canvasElement }) => {
    const main = within(await within(canvasElement).findByRole('main'));
    await main.findByRole('link', { name: 'The Little Prince' });
    await expect(main.queryByRole('button', { name: new RegExp(m.saved_manage_audience()) })).toBeNull();
    await expect(main.queryByText(m.library_collection_visibility())).toBeNull();
    await expect(main.getByRole('link', { name: m.library_nav_following() })).toHaveAttribute(
      'href',
      expect.stringContaining('accountId=' + profileId),
    );
  },
};
export const Retry: StoryObj = { render: records('?audience=private', true) };
export const FollowingRetry: StoryObj = { render: records('?kind=following', true) };
export const Following: StoryObj = { render: records('?kind=following') };
export const PublicFollows: StoryObj = { render: records('?kind=following&audience=public') };
