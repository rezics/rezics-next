import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { videoCopy } from '../../../studio/video/copy';
import { useState } from 'react';
import { getLocale } from '../../../paraglide/runtime.js';
import { VideoServicesContext, type VideoAddress } from '../../../studio/video/session';
import { PageStory } from '../../page';
import { searchWorks, realms, releaseRealm, videoExample, videoId } from './studio-video-fixture';

const meta = {
  title: 'Studio/Videos',
  id: 'pages-studio-video',
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'Private Studio examples with local catalogue labels and submission records. Review, publication and withdrawal change only this visit. Conversion uses the local worker. This example discards output bytes and has no protected playback grant.',
      },
    },
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

function Example({ start, interrupt = false }: { start: VideoAddress; interrupt?: boolean }) {
  const [services] = useState(() => ({ client: videoExample(interrupt), searchWorks, realms, releaseRealm }));
  const search = new URLSearchParams(start).toString();
  return (
    <VideoServicesContext.Provider value={services}>
      <PageStory
        path={'/studio/video' + (search ? '?' + search : '')}
        visitor="Signed In"
        accountId={videoId(56)}
        credentialMode="session"
      />
    </VideoServicesContext.Provider>
  );
}

export const Queue: Story = { render: () => <Example start={{}} /> };
export const Intake: Story = { render: () => <Example start={{ create: '1' }} /> };
export const LostReview: Story = {
  render: () => <Example start={{ submissionId: videoId(3) }} interrupt />,
  tags: ['interaction', '!dev'],
  play: async ({ canvasElement }) => {
    const copy = videoCopy(getLocale());
    const approve = await within(canvasElement).findByRole('button', { name: copy.approve });
    const canvas = within(approve.closest<HTMLElement>('.video-studio')!);
    await userEvent.click(approve);
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(approve).toHaveFocus());
    await userEvent.click(approve);
    const reason = 'Confirmed captions and rights for this trailer.';
    await userEvent.type(canvas.getByRole('textbox', { name: copy.reason }), reason);
    const confirm = canvas.getByRole('button', { name: copy.confirm + ' · ' + copy.approve });
    await userEvent.click(confirm);
    const replay = await canvas.findByRole('button', { name: copy.retryWrite });
    await expect(confirm).toBeDisabled();
    await expect(canvas.queryByRole('button', { name: copy.publish })).toBeNull();
    await userEvent.click(replay);
    // The example rejects a new key once the original revision has changed.
    await expect(await canvas.findByRole('button', { name: copy.publish })).toBeEnabled();
    await expect(canvas.getByText(reason)).toBeVisible();
    await expect(canvas.queryByRole('button', { name: copy.withdraw })).toBeNull();
  },
};
export const RealmScope: Story = {
  name: 'Publish in the Cinema Context',
  render: () => <Example start={{ queue: 'managed', submissionId: videoId(6) }} />,
};
export const Replace: Story = { render: () => <Example start={{ submissionId: videoId(2) }} /> };
export const Appeal: Story = { render: () => <Example start={{ submissionId: videoId(5) }} /> };
export const InterruptedTransfer: Story = { render: () => <Example start={{ submissionId: videoId(4) }} /> };
