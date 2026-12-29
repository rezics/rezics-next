import { expect, userEvent, within } from 'storybook/test';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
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
    const reset = prepareRecords(fail, archive, new URLSearchParams(path).get('accountId') === profileId);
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
    await expect(await main.findByRole('link', { name: '@mira' })).toHaveAttribute('href', `/${getLocale()}/@mira`);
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
export const ReadOnlyFollows: StoryObj = { ...Following, parameters: { admitted: [] } };
export const PublicFollows: StoryObj = { render: records('?kind=following&audience=public') };

export const MakeUnavailableFollowPrivate: StoryObj = {
  ...PublicFollows,
  tags: ['!dev', 'interaction'],
  async play({ canvasElement }) {
    const page = within(canvasElement);
    const reference = '…' + profileId.slice(-6);
    const action = m.library_follow_make_private();
    const trigger = await page.findByRole('button', {
      name: (name) => name.startsWith(action) && name.endsWith(reference),
    });
    const unverified = page.getByText('…678186').closest('li')!;
    await expect(unverified).toHaveTextContent(m.library_follow_unverified());
    await expect(within(unverified).queryByRole('button')).toBeNull();

    await userEvent.click(trigger);
    const dialog = await within(canvasElement.ownerDocument.body).findByRole('dialog');
    await expect(dialog).toHaveTextContent(reference);
    await expect(within(dialog).queryByRole('radio')).toBeNull();
    await userEvent.click(within(dialog).getByRole('button', { name: action }));

    // The reply was lost. The receipt must identify the follow that left Public.
    const destination = await page.findByRole('link', {
      name: m.library_collection_visibility() + ' · ' + m.library_visibility_private(),
    });
    await expect(destination.closest('[role="status"]')).toHaveTextContent(reference);
    await userEvent.click(destination);
    const saved = (await page.findByText(reference, { selector: 'li bdi' })).closest('li')!;
    await expect(saved).toHaveTextContent(m.library_follow_private_only());
    await expect(within(saved).queryByRole('button')).toBeNull();
    await expect(within(saved).queryByRole('link')).toBeNull();
  },
};
