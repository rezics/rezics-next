import { chooseSelectOptionByName } from '../../support/select-option';
import type { Meta, StoryObj } from '@storybook/react-vite';
import type { DocumentNode } from '@rezics/document';
import { readChoice, sameChoices } from '@rezics/narrata';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { choiceCopy } from '../../../studio/narrata-choice-copy';
import { stormLedgerChapter, type StormLedgerLanguage } from './narrata-studio-fixture';
import { NarrataStudioReview } from './narrata-studio-review';

const meta = {
  title: 'Content/Studio/Interactive Choices Interactions',
  id: 'walks-studio-narrata-choices',
  tags: ['interaction'],
  component: NarrataStudioReview,
  parameters: { layout: 'fullscreen' },
} satisfies Meta<typeof NarrataStudioReview>;
export default meta;
type Story = StoryObj<typeof meta>;

export const EditsAndPlacesChoice: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const page = within(canvasElement.ownerDocument.body);
    const copy = choiceCopy[getLocale()];
    const language: StormLedgerLanguage = getLocale().startsWith('zh') ? 'zh-Hans' : 'en';
    const otherLanguage = language === 'en' ? 'zh-Hans' : 'en';
    const editedLabel = language === 'en' ? 'Save the trapped runner first' : '先救出传令员';
    const blocks = () => {
      const editor = canvasElement.querySelector('.tiptap') as
        | (HTMLElement & { editor?: { getJSON(): DocumentNode } })
        | null;
      return editor?.editor?.getJSON().content ?? [];
    };
    // Tiptap can replace the first set of node views before the chapter is painted.
    await canvas.findAllByRole('button', { name: copy.edit });
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    const trigger = canvas.getAllByRole('button', { name: copy.edit })[0]!;
    const before = readChoice(blocks()[1]!)!;
    await userEvent.click(trigger);
    const dialog = within(await page.findByRole('dialog', { name: copy.edit }));
    const label = await dialog.findByRole('textbox', { name: `${copy.option} 1` });
    await expect(label).toHaveValue(before.options[0]!.label);
    await userEvent.clear(label);
    await userEvent.type(label, editedLabel);
    await chooseSelectOptionByName(dialog.getByRole('combobox', { name: copy.after }), copy.start);
    await userEvent.click(dialog.getByRole('button', { name: m.editor_apply() }));

    await waitFor(() => expect(canvas.getByText(editedLabel)).toBeVisible());
    const moved = readChoice(blocks()[0]!)!;
    await expect(sameChoices([before], [moved])).toBe(true);
    await expect(moved.options[0]!.label).toBe(editedLabel);
    const save = canvas.getByRole('button', { name: m.studio_workspace_save() });
    await waitFor(() => expect(save).toBeEnabled());
    await userEvent.click(save);
    await waitFor(() => expect(save).toBeDisabled());

    await userEvent.click(canvas.getByText(language === 'en' ? /^Browse 1,000/ : /^浏览 1,000/));
    const languages = canvas.getByRole('combobox', { name: language === 'en' ? 'Chapter language' : '章节语言' });
    await chooseSelectOptionByName(languages, otherLanguage === 'en' ? 'English' : '简体中文');
    await canvas.findByRole('heading', { name: stormLedgerChapter(1, otherLanguage) });
    const otherLabel = otherLanguage === 'en' ? 'Save the trapped runner' : '救出受困的传令员';
    await expect(await canvas.findByText(otherLabel)).toBeVisible();
    await expect(sameChoices([before], [readChoice(blocks()[1]!)!])).toBe(true);
    await chooseSelectOptionByName(languages, language === 'en' ? 'English' : '简体中文');
    await expect(await canvas.findByText(editedLabel)).toBeVisible();
    await expect(readChoice(blocks()[0]!)).toEqual(moved);
  },
};
