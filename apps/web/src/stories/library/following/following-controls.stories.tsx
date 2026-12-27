import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fireEvent, fn, userEvent, waitFor, within } from 'storybook/test';
import { FollowControl } from '../../../library/follow-control';
import type { FollowWriteInput, FollowWriteResult } from '../../../library/follow-records';
import { m } from '../../../paraglide/messages.js';
import { PatternStory } from '../../page';

const meta = {
  title: 'Library/Following/Follow Control',
  id: 'patterns-following-follow-control',
  component: FollowControl,
  tags: ['autodocs'],
  parameters: { layout: 'padded' },
  decorators: [
    (Story) => (
      <PatternStory>
        <Story />
      </PatternStory>
    ),
  ],
  args: {
    targetId: '01a17a3b-70ea-712a-9ff7-81fc6a9381b6',
    initial: { state: 'ready', following: false },
    canFollow: true,
    canRemove: true,
    ready: true,
    write: async (input: FollowWriteInput): Promise<FollowWriteResult> => ({ ok: true, following: input.following }),
  },
} satisfies Meta<typeof FollowControl>;
export default meta;
type Story = StoryObj<typeof meta>;
const retryWrite = fn<(input: FollowWriteInput) => Promise<FollowWriteResult>>();

export const Options: Story = {
  args: { panelTarget: 'Mira @mira_reader' },
};

const attempt = fn<(input: FollowWriteInput) => Promise<FollowWriteResult>>();
export const CancelPublicChoice: Story = {
  args: { write: attempt },
  beforeEach: () => {
    attempt.mockReset().mockResolvedValue({ ok: true, following: true });
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);
    const follow = canvas.getByRole('button', { name: m.library_follow() });
    follow.focus();
    await userEvent.keyboard('{Shift>}{F10}{/Shift}');
    const options = within(await body.findByRole('dialog'));
    await userEvent.click(options.getByText(m.library_visibility_public()));
    await expect(options.getAllByRole('radio')[1]!).toHaveAttribute('aria-checked', 'true');
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(follow).toHaveFocus());
    await expect(attempt).not.toHaveBeenCalled();
    await userEvent.click(follow);
    await expect(attempt).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ audience: 'private' }));
  },
};

const lostReply = fn<(input: FollowWriteInput) => Promise<FollowWriteResult>>();
export const HoldAndRetry: Story = {
  args: { write: lostReply },
  beforeEach: () => {
    lostReply
      .mockReset()
      .mockRejectedValueOnce(new Error('Response lost'))
      .mockResolvedValue({ ok: true, following: true });
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);
    const follow = canvas.getByRole('button', { name: m.library_follow() });
    const touch = { pointerId: 2, pointerType: 'touch', isPrimary: true, button: 0 };
    await fireEvent.pointerDown(follow, touch);
    const options = within(await body.findByRole('dialog'));
    await fireEvent.pointerUp(follow, touch);
    await fireEvent.click(follow, { detail: 1 });
    await expect(lostReply).not.toHaveBeenCalled();
    await userEvent.click(options.getByText(m.library_visibility_public()));
    const name = m.library_follow_publicly();
    await userEvent.click(options.getByRole('button', { name }));
    await expect(await canvas.findByRole('alert')).toHaveTextContent(m.library_follow_unconfirmed({ action: name }));
    await expect(lostReply.mock.calls[0]![0].audience).toBe('public');
    const retry = await canvas.findByRole('button', { name });
    await expect(canvas.queryByRole('button', { name: m.library_follow_visibility() })).toBeNull();
    await waitFor(() => expect(body.queryByRole('dialog')).toBeNull());
    retry.focus();
    await userEvent.keyboard('{Shift>}{F10}{/Shift}');
    await expect(body.queryByRole('dialog')).toBeNull();
    await userEvent.click(retry);
    await expect(lostReply.mock.calls[1]![0]).toEqual(lostReply.mock.calls[0]![0]);
  },
};

export const FollowAndRemove: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: m.library_follow() }));
    await expect(canvas.getByRole('status')).toHaveTextContent(m.library_following());
    await expect(canvas.getAllByRole('button')).toHaveLength(1);
    await userEvent.click(canvas.getByRole('button', { name: m.library_follow_unfollow() }));
    await expect(canvas.getByText(m.library_follow_removed())).toBeVisible();
    await expect(canvas.getByRole('button', { name: m.library_follow() })).toBeEnabled();
  },
};

export const DeleteOnly: Story = {
  args: { initial: { state: 'forbidden' }, canFollow: false },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByRole('button', { name: m.library_follow() })).toBeNull();
    await userEvent.click(canvas.getByRole('button', { name: m.library_follow_unfollow() }));
    await expect(canvas.getByText(m.library_follow_removed())).toBeVisible();
  },
};

export const UnavailableTarget: Story = {
  args: { initial: { state: 'ready', following: true }, canFollow: false },
  render: (args) => (
    <div className="flex flex-wrap items-center justify-between gap-4">
      <p>{m.library_subject_unavailable()}</p>
      <FollowControl {...args} menuTitle={m.library_follow_more_actions({ title: m.library_subject_unavailable() })} />
    </div>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(
      canvas.getByRole('button', {
        name: m.library_follow_more_actions({ title: m.library_subject_unavailable() }),
      }),
    );
    const body = within(canvasElement.ownerDocument.body);
    const remove = await body.findByRole('menuitem', { name: m.library_follow_unfollow() });
    await userEvent.click(remove);
    await expect(canvas.getByText(m.library_follow_removed())).toBeVisible();
  },
};

export const Loading: Story = {
  args: { initial: { state: 'pending' } },
};

export const Pending: Story = {
  args: { initial: { state: 'ready', following: true }, write: () => new Promise<FollowWriteResult>(() => {}) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: m.library_follow_unfollow() }));
    await expect(canvas.getByText(m.library_follow_pending())).toBeVisible();
    await expect(canvas.getByRole('button', { name: m.library_follow_unfollow() })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
  },
};

export const AmbiguousRetry: Story = {
  args: {
    initial: { state: 'ready', following: true },
    write: retryWrite,
  },
  beforeEach: () => {
    retryWrite
      .mockReset()
      .mockRejectedValueOnce(new Error('Response lost'))
      .mockResolvedValue({ ok: true, following: false });
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: m.library_follow_unfollow() }));
    await expect(canvas.getByRole('alert')).toHaveTextContent(
      m.library_follow_unconfirmed({ action: m.library_follow_unfollow() }),
    );
    await expect(canvas.getByText(m.library_following(), { exact: true })).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: m.library_follow_unfollow() }));
    await expect(canvas.getByText(m.library_follow_removed())).toBeVisible();
    const calls = retryWrite.mock.calls;
    await expect(calls).toHaveLength(2);
    await expect(calls[1]![0]).toEqual(calls[0]![0]);
  },
};

export const Conflict: Story = {
  args: { initial: { state: 'ready', following: true }, write: async () => ({ ok: false, reason: 'conflict' }) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: m.library_follow_unfollow() }));
    await expect(canvas.getByRole('alert')).toHaveTextContent(m.library_follow_conflict());
    await expect(canvas.getByRole('button', { name: m.library_follow_unfollow() })).toBeDisabled();
  },
};

export const Revoked: Story = {
  args: { initial: { state: 'ready', following: true }, write: async () => ({ ok: false, reason: 'forbidden' }) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: m.library_follow_unfollow() }));
    await expect(canvas.getByRole('alert')).toHaveTextContent(m.library_follow_forbidden());
    await expect(canvas.getByText(m.library_following(), { exact: true })).toBeVisible();
  },
};
