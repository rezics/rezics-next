import { visitedPageName } from '../../support/visited-page-name';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { m } from '../../../paraglide/messages.js';
import { BookStory, bookReady } from '../../support/book-showcase-story';

const meta = {
  title: 'Book/Works/Personal Rating Search',
  parameters: { layout: 'fullscreen' },
  render: () => <BookStory state="personal-rating-search" />,
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const PrivateCriterion: Story = {
  name: 'A private question on a later page',
  play: async (context) => {
    await bookReady(context);
    const trigger = await waitFor(() => {
      const button = context.canvasElement.querySelector<HTMLElement>(
        '[data-slot="subject-primary-actions"] [data-slot="personal-rating-trigger"]',
      );
      expect(button).toBeVisible();
      return button!;
    });
    await userEvent.click(trigger);
    const dialog = await within(context.canvasElement.ownerDocument.body).findByRole('dialog', {
      name: m.subject_rating_control_label(),
    });
    const editor = within(dialog);
    const click = async (name: string | RegExp | ReturnType<typeof visitedPageName>) => {
      const button = await editor.findByRole('button', { name });
      await waitFor(() => expect(button).toBeEnabled());
      await userEvent.click(button);
    };
    await click(m.rating_personal_title());
    await editor.findByText('Characterization');
    const search = editor.getByRole('textbox', { name: m.rating_personal_prefix() });
    await userEvent.type(search, 'Voice %{Enter}');
    await expect(await editor.findByText(m.rating_personal_no_match())).toBeVisible();
    await userEvent.type(search, '{End}{Backspace}{Backspace}{Enter}');
    await click(visitedPageName('next'));
    const distinction = /Can I tell the two voices apart/;
    await expect(await editor.findByRole('button', { name: distinction })).toBeVisible();
    await click(distinction);
    await expect(await editor.findByRole('radio', { checked: true })).toHaveAttribute('value', '0');

    await click(m.rating_personal_title());
    await editor.findByRole('button', { name: distinction });
    const field = editor.getByRole('textbox', { name: m.rating_personal_prefix() });
    await expect(field).toHaveValue('Voice');
    await expect(editor.getByRole('button', { name: visitedPageName('first') })).toBeVisible();
    await userEvent.type(field, ' in scene 20{Enter}');
    await waitFor(() => expect(editor.getAllByText('Voice in scene 20')).toHaveLength(2));
    await expect(editor.queryByRole('button', { name: visitedPageName('first') })).toBeNull();
    await click(distinction);
    await expect(await editor.findByRole('radio', { checked: true })).toHaveAttribute('value', '0');
  },
};
