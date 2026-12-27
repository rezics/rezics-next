import { expect, waitFor } from 'storybook/test';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { ConnectStory } from '../connect-story';
import { useRecord } from '../record';
import { annotated, fieldJournal } from './fixtures';
import { createCapture } from './runtime';

function Clipper({ view }: { view: 'saved' | 'annotation' | 'article' | 'empty' | 'subjects' | 'journal' }) {
  const record = useRecord();
  const [services] = useState(() =>
    createCapture(record, view === 'empty' ? { clips: [] } : view === 'journal' ? { clips: fieldJournal } : {}),
  );
  const initialAction = view === 'empty' || view === 'annotation' || view === 'journal' ? 'saved' : view;
  return (
    <ConnectStory
      section="clip"
      captureServices={services}
      capture={{ initialAction, initialClip: view === 'annotation' ? annotated : undefined }}
    />
  );
}

const meta = {
  title: 'Connect/Web clipper',
  component: Clipper,
  args: { view: 'saved' },
  render: (args) => <Clipper key={args.view} {...args} />,
  argTypes: {
    view: { control: 'select', options: ['saved', 'annotation', 'article', 'empty', 'subjects', 'journal'] },
  },
  parameters: {
    docs: {
      description: {
        component:
          'This fictional device holds a passage, a game citation and field notes. Changes stay in this example. Use Website integration for the paired page, text selection and template picker.',
      },
    },
  },
} satisfies Meta<typeof Clipper>;
export default meta;
type Story = StoryObj<typeof meta>;

export const SavedResearch: Story = { name: 'Saved research' };
export const PrivateAnnotation: Story = { args: { view: 'annotation' } };

export const ReviewAnotherClip: Story = {
  tags: ['!dev'],
  args: { view: 'annotation' },
  play: async ({ canvas, userEvent }) => {
    const review = async () => userEvent.click(await canvas.findByText(/^Copy for Knowledge/));
    const note = () => canvas.getByRole('link', { name: 'New Knowledge note' });
    const annotation = () => canvas.getByRole('checkbox', { name: /Include my annotation/ });
    const destination = import.meta.env.REZICS_WEB_ORIGIN + '/en/knowledge/new';
    await review();
    await expect(note()).toHaveAttribute('href', destination + '?subjectId=' + annotated.subjectId);
    await userEvent.click(annotation());
    await userEvent.click(canvas.getByRole('button', { name: 'Copy Markdown' }));
    await canvas.findByText('Markdown copied.');
    await userEvent.click(canvas.getByRole('button', { name: 'Dismiss preview action' }));

    await userEvent.click(canvas.getByRole('button', { name: 'Saved clips' }));
    await userEvent.click(await canvas.findByRole('button', { name: /Two ports.*Ferry times/ }));
    await review();
    await expect(note()).toHaveAttribute('href', destination);
    await expect(annotation()).not.toBeChecked();
    await expect(canvas.queryByText('Markdown copied.')).not.toBeInTheDocument();
    const preview = canvas.getByRole('textbox', { name: 'Markdown preview' }) as HTMLTextAreaElement;
    await expect(preview.value).not.toMatch(/harbor-club|My note/);
    await userEvent.click(canvas.getByRole('checkbox', { name: /source URL/ }));
    await expect(preview.value).toContain('reader=harbor-club');
  },
};

export const ArticlePreview: Story = {
  name: 'Preview an article clip',
  args: { view: 'article' },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: /^Article / }));
    await canvas.findByRole('button', { name: 'Save on device' });
  },
};
export const RelatedOnThisDevice: Story = {
  args: { view: 'subjects' },
  play: async ({ canvas, userEvent }) => {
    await userEvent.type(canvas.getByRole('searchbox', { name: 'Subject search' }), 'Tides');
    await userEvent.click(canvas.getByRole('button', { name: 'Search this device' }));
    await canvas.findByRole('button', { name: /^Listening to the breakwater/ });
  },
};
export const FirstVisit: Story = { args: { view: 'empty' } };

export const ReturnToSearch: Story = {
  args: { view: 'journal' },
  play: async ({ canvas, userEvent }) => {
    const search = canvas.getByRole('searchbox', { name: 'Search saved clips' });
    await userEvent.type(search, 'Field notes');
    const next = await canvas.findByRole('button', { name: 'Next' });
    await waitFor(() => expect(next).toBeEnabled());
    await userEvent.click(next);
    await userEvent.click(await canvas.findByRole('button', { name: /Two ports/ }));
    await userEvent.click(await canvas.findByRole('button', { name: 'Saved clips' }));
    const entry = await canvas.findByRole('button', { name: /Two ports/ });
    await expect(entry).toHaveFocus();
    await expect(canvas.getByRole('searchbox', { name: 'Search saved clips' })).toHaveValue('Field notes');
    await expect(canvas.queryByText('Tides on Steam')).not.toBeInTheDocument();
    await expect(canvas.getByText('Page 2')).toBeVisible();
  },
};
