import type { Meta, StoryObj } from '@storybook/react-vite';
import { useRef, useState } from 'react';
import { expect, fn, screen, userEvent, waitFor, within } from 'storybook/test';
import { Button } from '@rezics/ui/shadcn/button';
import { dismissed, settled, withSurface } from '../stories/support.tsx';
import { ReportDialog, type ReportDialogProps } from './report-dialog.tsx';

const retryMessage = 'The moderation service is temporarily unavailable.';

function ReportDemo({
  open: initiallyOpen,
  onOpenChange,
  onSubmit,
  failFirst = false,
  ...props
}: ReportDialogProps & { failFirst?: boolean }) {
  const [open, setOpen] = useState(initiallyOpen);
  const launcher = useRef<HTMLButtonElement>(null);
  const attempts = useRef(0);
  return (
    <>
      <Button
        ref={launcher}
        onClick={() => {
          setOpen(true);
          onOpenChange(true);
        }}
      >
        Report this content
      </Button>
      <ReportDialog
        {...props}
        open={open}
        finalFocus={() => launcher.current ?? false}
        onOpenChange={(next) => {
          setOpen(next);
          onOpenChange(next);
        }}
        onSubmit={async (submission) => {
          await onSubmit(submission);
          if (failFirst && attempts.current++ === 0) throw new Error(retryMessage);
        }}
      />
    </>
  );
}

function VerificationDemo(args: ReportDialogProps) {
  const [verified, setVerified] = useState(args.verified);
  return (
    <ReportDemo
      {...args}
      verified={verified}
      verification={
        <div aria-label="Human verification" className="flex flex-col gap-2" role="group">
          <p>Complete this host supplied challenge.</p>
          <Button onClick={() => setVerified(true)} size="sm" className="ui-control-sm" variant="outline">
            Complete verification
          </Button>
        </div>
      }
    />
  );
}

const meta = {
  title: 'Overlays/Report Dialog',
  component: ReportDialog,
  decorators: [withSurface],
  render: (args) => <ReportDemo key={String(args.open)} {...args} />,
  args: {
    open: true,
    verified: true,
    maxDetails: 2000,
    onOpenChange: fn<ReportDialogProps['onOpenChange']>().mockName('onOpenChange'),
    onSubmit: fn<ReportDialogProps['onSubmit']>(async () => undefined).mockName('onSubmit'),
  },
  argTypes: {
    open: { control: 'boolean', description: 'Start with the dialog open in this example.' },
    verified: { control: 'boolean', description: 'Host verification state. A report requires a verified submission.' },
    maxDetails: { control: { type: 'number', min: 0, step: 1 }, description: 'Maximum length of additional details.' },
    fixedReason: {
      options: ['choice', 'off-topic', 'inappropriate', 'spam', 'illegal-activity', 'other'],
      mapping: { choice: undefined, 'off-topic': 'off_topic', 'illegal-activity': 'illegal' },
      control: {
        type: 'select',
        labels: {
          choice: 'Let the reader choose',
          'off-topic': 'Off topic',
          inappropriate: 'Inappropriate',
          spam: 'Spam',
          'illegal-activity': 'Illegal activity',
          other: 'Other',
        },
      },
      description: 'Preselect a reason and omit the choice list.',
    },
    onSubmit: {
      control: false,
      description:
        'Submit the reason, details and exact rule reference when selected. A rejection leaves the draft open.',
    },
    onOpenChange: { control: false, description: 'Handle requested open and close changes.' },
  },
  parameters: {
    controls: { include: ['open', 'verified', 'maxDetails', 'fixedReason'] },
    docs: { story: { inline: false, iframeHeight: 700 } },
  },
} satisfies Meta<ReportDialogProps>;
export default meta;
type Story = StoryObj<typeof meta>;

export const ReportReasons: Story = {
  async play() {
    const dialog = await settled(await screen.findByRole('dialog', { name: 'Report this content' }));
    const group = within(dialog).getByRole('radiogroup', { name: 'Why are you reporting this?' });
    const reasons: [string, string][] = [
      ['Off topic', 'This content does not belong in this discussion.'],
      ['Inappropriate', 'This content is harmful or unsuitable.'],
      ['Spam', 'This content is repetitive or promotional.'],
      ['Illegal activity', 'This content may break the law.'],
      ['Other', 'The issue does not fit the options above.'],
    ];
    for (const [name, description] of reasons) {
      const radio = within(group).getByRole('radio', { name });
      await expect(radio).toBeVisible();
      await expect(within(group).getByText(description)).toBeVisible();
    }
  },
};

export const CommunityRules: Story = {
  args: {
    rules: {
      state: 'available',
      postId: '0192f3a0-6c1e-7b2a-9d4e-000000000701',
      revisionId: '0192f3a0-6c1e-7b2a-9d4e-000000000702',
      sections: [
        { blockId: 'spoilers', title: 'Mark spoilers', description: 'Hide plot details for the current reading.' },
        { blockId: 'sources', title: 'Credit sources', description: 'Include the title and author with each excerpt.' },
        { blockId: 'ads', title: 'No advertisements', description: '' },
      ],
    },
  },
};

export const DetailsRequired: Story = {
  args: { maxDetails: 12 },
};

export const RequiredReasonDetails: Story = {
  ...DetailsRequired,
  tags: ['!dev', 'interaction'],
  async play() {
    const dialog = await settled(await screen.findByRole('dialog', { name: 'Report this content' }));
    const details = within(dialog).getByRole('textbox', { name: 'Additional details' });
    const submit = within(dialog).getByRole('button', { name: 'Submit report' });
    await expect(details).not.toBeRequired();
    await expect(submit).toBeDisabled();

    await userEvent.click(within(dialog).getByRole('radio', { name: 'Off topic' }));
    await expect(details).not.toBeRequired();
    await userEvent.click(within(dialog).getByRole('radio', { name: 'Illegal activity' }));
    await expect(details).toBeRequired();
    await expect(submit).toBeDisabled();
    await userEvent.type(details, 'Too long for this limit');
    await expect(details).toHaveValue('Too long for');
    await expect(within(dialog).getByRole('status', { name: 'Character count' })).toHaveTextContent(
      '12 of 12 characters',
    );
    await expect(submit).toBeEnabled();

    await userEvent.clear(details);
    await userEvent.click(within(dialog).getByRole('radio', { name: 'Other' }));
    await expect(details).toBeRequired();
    await expect(submit).toBeDisabled();
  },
};

export const VerificationSlot: Story = {
  args: { verified: false },
  render: (args) => <VerificationDemo key={`${args.open}:${args.verified}`} {...args} />,
};

export const CompleteVerification: Story = {
  ...VerificationSlot,
  tags: ['!dev', 'interaction'],
  async play({ args }) {
    const dialog = await settled(await screen.findByRole('dialog', { name: 'Report this content' }));
    const submit = within(dialog).getByRole('button', { name: 'Submit report' });
    await userEvent.click(within(dialog).getByRole('radio', { name: 'Spam' }));
    await expect(within(dialog).getByRole('group', { name: 'Human verification' })).toBeVisible();
    await expect(submit).toBeDisabled();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Complete verification' }));
    await expect(submit).toBeEnabled();
    await expect(args.onSubmit).not.toHaveBeenCalled();
    await userEvent.click(submit);
    await expect(args.onSubmit).toHaveBeenCalledTimes(1);
    await expect(args.onSubmit).toHaveBeenCalledWith({ reason: 'spam', details: '' });
  },
};

export const SubmitStates: Story = {
  render: (args) => <ReportDemo key={String(args.open)} {...args} failFirst />,
};

export const RetrySubmission: Story = {
  ...SubmitStates,
  tags: ['!dev', 'interaction'],
  async play({ args, canvas, mount }) {
    const firstRequest = Promise.withResolvers<void>();
    const onSubmit = fn<ReportDialogProps['onSubmit']>(async () => undefined)
      .mockName('onSubmit')
      .mockImplementationOnce(() => firstRequest.promise);
    await mount(<ReportDemo {...args} open={false} onSubmit={onSubmit} />);
    const opener = canvas.getByRole('button', { name: 'Report this content' });
    await userEvent.tab();
    await expect(opener).toHaveFocus();
    await userEvent.keyboard('{Enter}');

    const dialog = await settled(await screen.findByRole('dialog', { name: 'Report this content' }));
    const details = within(dialog).getByRole('textbox', { name: 'Additional details' });
    const reason = within(dialog).getByRole('radio', { name: 'Illegal activity' });
    const payload = { reason: 'illegal', details: 'This listing promotes a prohibited sale.' };
    await userEvent.click(reason);
    await userEvent.type(details, payload.details);

    const submit = within(dialog).getByRole('button', { name: 'Submit report' });
    await userEvent.click(submit);
    await expect(submit).toHaveAttribute('aria-busy', 'true');
    await expect(onSubmit).toHaveBeenCalledTimes(1);
    await expect(onSubmit).toHaveBeenCalledWith(payload);
    await userEvent.keyboard('{Escape}');
    await expect(dialog).toBeVisible();
    await expect(args.onOpenChange).toHaveBeenCalledTimes(1);
    await expect(args.onOpenChange).toHaveBeenCalledWith(true);

    firstRequest.reject(new Error(retryMessage));
    await expect(await within(dialog).findByRole('alert')).toHaveTextContent(retryMessage);
    await expect(details).toHaveValue(payload.details);
    await expect(reason).toBeChecked();

    await userEvent.click(submit);
    await expect(onSubmit).toHaveBeenCalledTimes(2);
    await expect(onSubmit).toHaveBeenLastCalledWith(payload);
    await expect(await within(dialog).findByRole('status', { name: 'Thank you for your report.' })).toHaveTextContent(
      'Our moderation team will review it.',
    );
    await dismissed(dialog);
    await waitFor(() => expect(opener).toHaveFocus());
    await expect(args.onOpenChange).toHaveBeenLastCalledWith(false);
  },
};
