import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import { prepareClassicBookFixture } from '../../../kernel/fake/classic-books';
import { mergedEditionId } from '../../../kernel/fake/book-showcase';
import { bookEditions } from '../../../kernel/fixtures/book-showcase';
import { validSubjectId } from '../../../library/save-link';
import { m } from '../../../paraglide/messages.js';
import { getLocale, isLocale } from '../../../paraglide/runtime.js';
import { pageHeadContext } from '../../../shell/head-context';
import { PageStory } from '../../page';
import { ClassicBookStory } from '../../support/classic-book-story';
import { lookupFixture } from '../../support/subject-lookup';

const meta = {
  title: 'Content/Sharing/Save to REZICS',
  id: 'pages-sharing-save-link',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

function preparePublisher() {
  const books = prepareClassicBookFixture();
  const lookup = lookupFixture();
  return () => {
    lookup();
    books();
  };
}

function previewName(locale = getLocale()) {
  return m.save_to_rezics_title({}, { locale }) + ' ' + m.save_to_rezics_preview();
}

function visitorTab(url: URL) {
  const [, locale, resource, id] = url.pathname.split('/');
  if (
    !locale ||
    !isLocale(locale) ||
    resource !== 'subjects' ||
    !id ||
    !validSubjectId(id) ||
    url.search !== '?slot=save'
  )
    return;
  const preview = new URL('iframe.html', window.location.href);
  preview.searchParams.set('viewMode', 'story');
  preview.searchParams.set('id', 'pages-sharing-save-link--visitor');
  preview.searchParams.set('args', 'subjectId:' + id);
  preview.searchParams.set('globals', 'locale:' + locale);
  return preview;
}

const publisher = () => (
  <PageStory path="/save" visitor="Signed Out" prepareFixture={preparePublisher} previewNewTabs={visitorTab} />
);

export const ChooseByTitle: Story = {
  name: 'Choose the right edition by title',
  render: publisher,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const page = within(canvasElement.ownerDocument.body);
    await userEvent.click(await canvas.findByRole('button', { name: m.save_to_rezics_find() }));
    const search = await page.findByRole('combobox', { name: m.wikidesk_find() });
    await expect(search).toHaveFocus();
    await userEvent.type(search, 'Atlas');
    const edition = await page.findByRole('option', { name: /English translation/i });
    await userEvent.click(within(edition).getByText(/English translation/i));
    await expect(await canvas.findByRole('link', { name: previewName() })).toHaveAttribute(
      'href',
      `/${getLocale()}/subjects/${bookEditions[2]!.id}?slot=save`,
    );
    await userEvent.click(canvas.getByRole('button', { name: m.save_to_rezics_change() }));
    const address = await canvas.findByRole('textbox', { name: m.save_to_rezics_input() });
    await expect(address).toHaveFocus();
    await expect(address).toHaveValue('');
    await expect(canvas.queryByRole('textbox', { name: 'URL' })).not.toBeInTheDocument();
    const first = bookEditions[0]!.id;
    await userEvent.type(address, first + '{Enter}');
    const path = `/${getLocale()}/subjects/${first}?slot=save`;
    await expect(await canvas.findByRole('textbox', { name: 'URL' })).toHaveValue(
      pageHeadContext('/save').origin + path,
    );
    await expect(canvas.getByRole('link', { name: previewName() })).toHaveAttribute('href', path);
  },
};

export const PastedAddress: Story = {
  name: 'Check a link pasted into title search',
  render: publisher,
  play: async ({ canvasElement, userEvent }) => {
    const canvas = within(canvasElement);
    const page = within(canvasElement.ownerDocument.body);
    const find = await canvas.findByRole('button', { name: m.save_to_rezics_find() });
    await userEvent.click(find);
    const privateAddress = 'https://outside.example/private?draft=1';
    await userEvent.paste(privateAddress);
    await userEvent.keyboard('{Enter}');
    await expect(await canvas.findByText(m.save_to_rezics_invalid())).toBeVisible();
    const address = canvas.getByRole('textbox', { name: m.save_to_rezics_input() });
    await expect(address).toHaveFocus();
    await expect(address).toHaveValue(privateAddress);
    await userEvent.click(find);
    const search = await page.findByRole('combobox', { name: m.wikidesk_find() });
    await expect(search).toHaveValue('');
    const path = `/${getLocale()}/subjects/${bookEditions[2]!.id}`;
    await userEvent.paste(pageHeadContext('/save').origin + path);
    await userEvent.keyboard('{Enter}');
    await expect(await canvas.findByRole('link', { name: previewName() })).toHaveAttribute('href', path + '?slot=save');
  },
};

export const Publisher: Story = {
  name: 'Create a link and preview as a visitor',
  render: publisher,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const input = await canvas.findByRole('textbox', { name: m.save_to_rezics_input() });
    await userEvent.type(input, '00000000-0000-4000-8000-000000000000{Enter}');
    await canvas.findByText(m.save_to_rezics_missing());
    await expect(canvas.queryByRole('button', { name: m.save_to_rezics_copy() })).not.toBeInTheDocument();
    await userEvent.click(canvas.getByRole('button', { name: m.save_to_rezics_change() }));
    const replacement = await canvas.findByRole('textbox', { name: m.save_to_rezics_input() });
    await userEvent.clear(replacement);
    await userEvent.type(replacement, mergedEditionId + '{Enter}');
    await expect(await canvas.findByRole('link', { name: previewName() })).toHaveAttribute(
      'href',
      `/${getLocale()}/subjects/${bookEditions[2]!.id}?slot=save`,
    );
  },
};

export const Visitor: StoryObj<{ subjectId: string }> = {
  name: 'Open a shared edition before signing in',
  args: { subjectId: bookEditions[2]!.id },
  render: ({ subjectId }) => (
    <PageStory
      path={`/subjects/${validSubjectId(subjectId) ? subjectId : bookEditions[2]!.id}?slot=save`}
      visitor="Signed Out"
      prepareFixture={prepareClassicBookFixture}
    />
  ),
};

export const Reader: Story = {
  name: 'Review a library change before saving',
  parameters: { admitted: ['personal_library'] },
  render: () => <ClassicBookStory query="?slot=save" />,
};
