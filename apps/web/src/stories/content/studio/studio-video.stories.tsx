import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fireEvent, userEvent, waitFor, within } from 'storybook/test';
import { videoCopy } from '../../../studio/video/copy';
import { useState } from 'react';
import { getLocale } from '../../../paraglide/runtime.js';
import { VideoServicesContext, type VideoAddress } from '../../../studio/video/session';
import { PageStory } from '../../page';
import {
  searchWorks,
  galleryVisit,
  realms,
  releaseRealm,
  videoExample,
  videoId,
  lastSubmission,
  festivalCut,
} from './studio-video-fixture';

const meta = {
  title: 'Studio/Videos',
  id: 'pages-studio-video',
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'Private Studio examples with local catalogue labels and submission records. Review, publication and work restrictions change only this visit. Conversion uses the local worker. This example discards output bytes and has no protected playback grant.',
      },
    },
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

function Example({
  start,
  interrupt = false,
  moderatorOnly = false,
  savedWithoutRecord = false,
  contributor = false,
  localClip = false,
}: {
  start: VideoAddress;
  interrupt?: boolean;
  moderatorOnly?: boolean;
  savedWithoutRecord?: boolean;
  contributor?: boolean;
  localClip?: boolean;
}) {
  const [services] = useState(() => ({
    client: videoExample({ interrupt, moderatorOnly, savedWithoutRecord, contributor, localClip }),
    searchWorks,
    realms,
    releaseRealm,
  }));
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

export const LocalClip: Story = {
  render: () => <Example start={{ queue: 'mine', submissionId: videoId(7) }} localClip />,
};
export const Queue: Story = { render: () => <Example start={{}} /> };
export const Intake: Story = { render: () => <Example start={{ create: '1' }} /> };
async function galleryReady({ canvasElement }: { canvasElement: HTMLElement }) {
  await within(canvasElement).findByText('Observatory Signal', {}, { timeout: 10_000 });
}

export const GalleryIntake: Story = {
  play: galleryReady,
  name: 'Offer a public trailer from a game gallery',
  render: () => <Example start={galleryVisit} contributor />,
};
export const GalleryFull: Story = {
  play: galleryReady,
  name: 'Game gallery at the gameplay limit',
  render: () => <Example start={{ ...galleryVisit, statementId: videoId(10) }} contributor />,
};
export const GalleryReview: Story = {
  play: galleryReady,
  name: 'Review a staged gallery offer',
  render: () => <Example start={{ queue: 'review', submissionId: videoId(8) }} />,
};
export const GalleryApproved: Story = {
  play: galleryReady,
  name: 'Manage an approved gallery copy',
  render: () => <Example start={{ queue: 'managed', submissionId: videoId(9) }} />,
};
export const GalleryRejected: Story = {
  play: galleryReady,
  name: 'Gallery offer awaiting correction',
  render: () => <Example start={{ queue: 'mine', submissionId: videoId(10) }} />,
};
export const ChangeGalleryOffer: Story = {
  render: () => <Example start={galleryVisit} contributor />,
  tags: ['interaction', '!dev'],
  play: async ({ canvasElement }) => {
    const copy = videoCopy(getLocale());
    const page = within(canvasElement);
    const button = (name: string) => page.findByRole('button', { name });
    const checkbox = (name: string) => page.getByRole('checkbox', { name });
    await galleryReady({ canvasElement });
    const offer = checkbox(copy.contribute);
    await waitFor(() => expect(offer).toBeEnabled());
    await expect(offer).not.toBeChecked();
    await userEvent.click(checkbox(copy.master));
    await expect(offer).toBeDisabled();
    await userEvent.click(checkbox(copy.master));
    await userEvent.click(offer);
    await expect(checkbox(copy.embed)).toBeChecked();
    await expect(checkbox(copy.embed)).toBeDisabled();
    await expect(checkbox(copy.master)).toBeDisabled();
    await expect(page.getByRole('textbox', { name: copy.context })).toBeDisabled();
    await userEvent.type(page.getByRole('textbox', { name: copy.evidence + ' *' }), 'Gallery rights, licence 36');
    await userEvent.click(await button(copy.create));
    await expect(await page.findByText(copy.galleryTerms)).toBeVisible();
    await userEvent.click(await button(copy.edit));
    const saved = await page.findByRole('checkbox', { name: copy.contribute });
    await expect(saved).toBeChecked();
    await userEvent.click(saved);
    await expect(checkbox(copy.embed)).not.toBeChecked();
    await userEvent.click(await button(copy.save));
    await expect(await button(copy.edit)).toBeEnabled();
    await expect(page.queryByText(copy.gameGallery)).toBeNull();
    await userEvent.click(await button(copy.edit));
    await expect(await page.findByRole('checkbox', { name: copy.contribute })).not.toBeChecked();
  },
};
export const ExistingCuts: Story = {
  name: 'Compare hosted and external cuts',
  render: () => <Example start={{ subjectId: videoId(55), create: '1' }} />,
};
export const SavedTransfer: Story = {
  name: 'Continue after a saved transfer start and seal',
  render: () => <Example start={{ subjectId: videoId(55), create: '1' }} savedWithoutRecord />,
};
export const DropRetention: Story = {
  render: () => <Example start={{ submissionId: videoId(7) }} />,
  tags: ['interaction', '!dev'],
  play: async ({ canvasElement }) => {
    const copy = videoCopy(getLocale());
    const page = within(canvasElement);
    await userEvent.click(await page.findByRole('button', { name: copy.edit }));
    const master = await page.findByRole('checkbox', { name: copy.master });
    const save = page.getByRole('button', { name: copy.save });
    await expect(master).toBeChecked();
    await expect(save).toBeDisabled();
    await userEvent.click(master);
    await expect(master).not.toBeChecked();
    await expect(master).toBeDisabled();
    await userEvent.click(save);
    await expect(await page.findByLabelText(copy.choose)).toBeEnabled();
  },
};
export const MatchExternalCut: Story = {
  render: () => <Example start={{ subjectId: videoId(55), create: '1' }} />,
  tags: ['interaction', '!dev'],
  play: async ({ canvasElement }) => {
    const copy = videoCopy(getLocale());
    const page = within(canvasElement);
    const find = await page.findByRole('radio', { name: copy.findCuts });
    const canvas = within(find.closest<HTMLElement>('.video-studio')!);
    const select = () => canvas.findByRole('button', { name: copy.selectCut + ' ' + festivalCut });
    const submit = canvas.getByRole('button', { name: copy.create });
    await userEvent.click(find);
    await userEvent.click(await select());
    await expect(submit).toBeDisabled();
    await userEvent.click(canvas.getByRole('checkbox', { name: copy.confirmCut }));
    const context = canvas.getByRole('textbox', { name: copy.context });
    await userEvent.type(context, videoId(96));
    await expect(canvas.getByRole('radio', { name: copy.newCut })).toBeChecked();
    await expect(canvas.queryByRole('checkbox', { name: copy.confirmCut })).toBeNull();
    await userEvent.clear(context);
    await userEvent.click(canvas.getByRole('radio', { name: copy.findCuts }));
    await userEvent.click(await select());
    await userEvent.click(canvas.getByRole('checkbox', { name: copy.confirmCut }));
    await userEvent.type(canvas.getByRole('textbox', { name: copy.evidence + ' *' }), 'Licence 36');
    await userEvent.click(submit);
    await userEvent.click(await page.findByRole('button', { name: copy.edit }));
    await expect(await page.findByRole('radio', { name: copy.keepCut })).toBeChecked();
    await expect(await page.findByText(festivalCut)).toBeVisible();
  },
};
export const SavedReview: Story = {
  render: () => <Example start={{ submissionId: videoId(3) }} savedWithoutRecord />,
};
export const ReviewReadInterrupted: Story = {
  render: () => <Example start={{ submissionId: videoId(3) }} savedWithoutRecord interrupt />,
  tags: ['interaction', '!dev'],
  play: async ({ canvasElement }) => {
    const copy = videoCopy(getLocale());
    const page = within(canvasElement);
    await userEvent.click(await page.findByRole('button', { name: copy.approve }));
    await userEvent.type(page.getByRole('textbox', { name: copy.reason }), 'Verified the caption licence.');
    await userEvent.click(page.getByRole('button', { name: copy.confirm + ' · ' + copy.approve }));
    const retry = await page.findByRole('button', { name: copy.retry });
    await expect(page.queryByRole('button', { name: copy.retryWrite })).toBeNull();
    await expect(page.getByText(copy.success)).toBeVisible();
    await userEvent.click(retry);
    await expect(await page.findByRole('button', { name: copy.publish })).toBeEnabled();
  },
};
export const Verification: Story = {
  render: () => <Example start={{ submissionId: videoId(12) }} />,
};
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
    await expect(await canvas.findByText(copy.current)).toBeVisible();
    await expect(canvas.getByRole('textbox', { name: copy.reason })).toHaveValue(reason);
    await expect(confirm).toBeDisabled();
    await expect(canvas.queryByRole('button', { name: copy.publish })).toBeNull();
    await userEvent.click(replay);
    // The example rejects a new key once the original revision has changed.
    await expect(await canvas.findByRole('button', { name: copy.publish })).toBeEnabled();
    await expect(canvas.getByText(reason)).toBeVisible();
    await expect(canvas.queryByRole('button', { name: copy.withdraw })).toBeNull();
  },
};
export const ExternalOnly: Story = {
  name: 'Moderate a work with only external destinations',
  render: () => <Example start={{ subjectId: videoId(57) }} moderatorOnly />,
};
export const AfterErasure: Story = {
  render: () => <Example start={{ submissionId: videoId(5) }} interrupt />,
  tags: ['interaction', '!dev'],
  play: async ({ canvasElement }) => {
    const copy = videoCopy(getLocale());
    const canvas = within(canvasElement);
    const button = (name: string) => canvas.findByRole('button', { name });
    const reason = () => canvas.findByRole('textbox', { name: copy.reason });
    await userEvent.click(await button(copy.workRestrictions));
    await userEvent.type(await reason(), 'Licence withdrawn across all releases.');
    await userEvent.click(await button(copy.confirm + ' · ' + copy.suspend + ' · ' + copy.work));
    await userEvent.click(await button(copy.retryWrite));
    await expect(await canvas.findByText(copy.suspended)).toBeVisible();
    await userEvent.click(await button(copy.delete));
    await userEvent.click(await button(copy.confirm + ' · ' + copy.delete));
    await userEvent.click(await canvas.findByText(copy.workRestrictions, { selector: 'summary' }));
    await userEvent.type(canvas.getByRole('combobox', { name: copy.subjectLink }), lastSubmission.title);
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(await body.findByRole('option', { name: new RegExp(lastSubmission.title) }));
    await expect(await canvas.findByText(copy.suspended)).toBeVisible();
    await userEvent.type(await reason(), 'New licence verified.');
    await userEvent.click(await button(copy.confirm + ' · ' + copy.restore + ' · ' + copy.work));
    await expect(await canvas.findByText(copy.noRestriction)).toBeVisible();
  },
};
export const RealmScope: Story = {
  name: 'Publish in the Cinema Context',
  render: () => <Example start={{ queue: 'managed', submissionId: videoId(6) }} />,
};
export const ReplacementReadInterrupted: Story = {
  name: 'Retry the previous release after a scheduled switch',
  render: () => <Example start={{ submissionId: videoId(2) }} interrupt />,
  play: async ({ canvasElement }) => {
    const page = within(canvasElement);
    const copy = videoCopy(getLocale());
    await userEvent.click(await page.findByRole('button', { name: copy.replace }));
    const choice = await waitFor(() => {
      const action = page
        .getAllByRole('button', { name: copy.replace })
        .find((button) => !button.hasAttribute('disabled'));
      if (!action) throw new Error('Waiting for a replacement target');
      return action;
    });
    await userEvent.click(choice);
    const field = canvasElement.querySelector('input[name="startsAt"]')!;
    const date = new Date();
    date.setUTCFullYear(date.getUTCFullYear() + 1);
    date.setUTCMonth(8, 18);
    date.setUTCHours(12, 0, 0, 0);
    const switchTime = date.toISOString().slice(0, 19);
    await fireEvent.change(field, { target: { value: switchTime } });
    await userEvent.click(page.getByRole('button', { name: copy.check }));
    await userEvent.click(await page.findByRole('button', { name: copy.schedule }));
    const review = within(await page.findByRole('region', { name: copy.replace }));
    await userEvent.click(await review.findByRole('button', { name: copy.retry }));
    await expect(await review.findByText(copy.active)).toBeVisible();
    await expect(review.getByText(copy.scheduled)).toBeVisible();
    await expect(review.getAllByText(switchTime.replace('T', ' '), { selector: 'time' })).toHaveLength(2);
  },
};
export const Replace: Story = { render: () => <Example start={{ submissionId: videoId(2) }} /> };
export const Appeal: Story = { render: () => <Example start={{ submissionId: videoId(5) }} /> };
export const InterruptedTransfer: Story = { render: () => <Example start={{ submissionId: videoId(4) }} /> };
