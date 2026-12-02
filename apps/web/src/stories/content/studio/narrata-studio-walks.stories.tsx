import type { Meta, StoryObj } from '@storybook/react-vite';
import type { DocumentNode } from '@rezics/document';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { narrataChoiceCopy } from '../../../studio/narrata-choice-copy';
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
    const copy = narrataChoiceCopy(getLocale());
    const language: StormLedgerLanguage = getLocale().startsWith('zh') ? 'zh-Hans' : 'en';
    const otherLanguage = language === 'en' ? 'zh-Hans' : 'en';
    const firstLabel = language === 'en' ? 'Save the trapped runner' : '救出受困的传令员';
    const editedLabel = language === 'en' ? 'Save the trapped runner first' : '先救出传令员';
    const newLabel = language === 'en' ? 'Wait for the signal' : '等待信号';
    const languageSelect = await canvas.findByRole('combobox', {
      name: language === 'en' ? 'Chapter language' : '章节语言',
    });
    const authoredBlocks = () => {
      const editor = canvasElement.querySelector('.tiptap') as
        | (HTMLElement & { editor?: { getJSON(): DocumentNode } })
        | null;
      return editor?.editor?.getJSON().content ?? [];
    };

    async function choices() {
      const trigger = await canvas.findByRole('button', { name: copy.title });
      await waitFor(() => expect(trigger).toBeEnabled());
      await userEvent.click(trigger);
      const scope = within(await page.findByRole('dialog', { name: copy.title }));
      const add = await scope.findByRole('button', { name: copy.addChoice });
      await waitFor(() => expect(add).toBeVisible());
      return scope;
    }

    async function dialogClosed() {
      await waitFor(() => expect(page.queryByRole('dialog', { name: copy.title })).toBeNull());
    }

    let dialog = await choices();
    await userEvent.click(dialog.getAllByRole('button', { name: copy.editChoice })[0]!);
    const first = within(dialog.getByRole('group', { name: `${copy.option} 1` }));
    const label = first.getByRole('textbox', { name: copy.optionLabel });
    await expect(label).toHaveValue(firstLabel);
    await expect(first.getByRole('combobox', { name: copy.destination })).toHaveValue('storm-1-1-6');
    await userEvent.click(first.getByText(copy.advanced));
    await expect(first.getByRole('textbox', { name: copy.effects })).toHaveValue(
      JSON.stringify([{ target: { scope: 'shared', name: 'runnerRescued' }, value: { kind: 'literal', value: true } }]),
    );
    await userEvent.clear(label);
    await userEvent.type(label, editedLabel);
    await userEvent.click(dialog.getByRole('button', { name: copy.save }));
    await dialogClosed();

    dialog = await choices();
    await waitFor(() => expect(dialog.getByText(new RegExp(editedLabel))).toBeVisible());
    await userEvent.click(dialog.getByRole('button', { name: copy.addChoice }));
    const newLabelField = await dialog.findByRole('textbox', { name: copy.optionLabel });
    await waitFor(() => expect(newLabelField).toBeVisible());
    newLabelField.focus();
    await waitFor(() => expect(newLabelField).toHaveFocus());
    await userEvent.keyboard(newLabel);
    await waitFor(() => expect(newLabelField).toHaveValue(newLabel));
    const destination = dialog.getByRole('combobox', { name: copy.destination });
    await userEvent.selectOptions(destination, 'storm-1-1-13');
    await waitFor(() => expect(destination).toHaveValue('storm-1-1-13'));
    const position = dialog.getByRole('combobox', { name: copy.position });
    await userEvent.selectOptions(position, 'passage-1');
    await waitFor(() => expect(position).toHaveValue('passage-1'));
    await userEvent.click(dialog.getByRole('button', { name: copy.save }));
    await dialogClosed();

    await waitFor(() => {
      expect(authoredBlocks().slice(0, 3)).toMatchObject([
        { type: 'paragraph', attrs: { id: 'passage-1' } },
        {
          type: 'extensionBlock',
          attrs: {
            id: expect.any(String),
            definition: 'narrata-choice',
            fallback: narrataChoiceCopy(language).fallback,
          },
        },
        { type: 'extensionBlock', attrs: { id: 'choice-marker-1' } },
      ]);
    });
    const newMarkerId = authoredBlocks()[1]!.attrs!.id;
    const saveChapter = canvas.getByRole('button', { name: m.studio_workspace_save() });
    await waitFor(() => expect(saveChapter).toBeEnabled());
    await userEvent.click(saveChapter);
    await waitFor(() => expect(saveChapter).toBeDisabled());

    await userEvent.selectOptions(languageSelect, otherLanguage);
    await canvas.findByRole('heading', { name: stormLedgerChapter(1, otherLanguage) });
    dialog = await choices();
    const otherLabel = otherLanguage === 'en' ? 'Save the trapped runner' : '救出受困的传令员';
    await waitFor(() => expect(dialog.getByText(new RegExp(otherLabel))).toBeVisible());
    await expect(dialog.getByRole('button', { name: copy.placeChoice })).toBeVisible();
    await userEvent.click(dialog.getByRole('button', { name: copy.close }));
    await dialogClosed();

    await userEvent.selectOptions(languageSelect, language);
    await canvas.findByRole('heading', { name: stormLedgerChapter(1, language) });
    await waitFor(() => expect(authoredBlocks()[1]?.attrs?.id).toBe(newMarkerId));

    await userEvent.selectOptions(canvas.getByRole('combobox', { name: language === 'en' ? 'District' : '地区' }), '7');
    await userEvent.selectOptions(canvas.getByRole('combobox', { name: language === 'en' ? 'Section' : '分区' }), '4');
    await userEvent.selectOptions(
      canvas.getByRole('combobox', { name: language === 'en' ? 'Chapter' : '章节' }),
      '1000',
    );
    await expect(await canvas.findByRole('heading', { name: stormLedgerChapter(1000, language) })).toBeVisible();
  },
};
