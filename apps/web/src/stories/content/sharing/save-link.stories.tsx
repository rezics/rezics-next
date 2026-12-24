import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import { prepareClassicBookFixture } from '../../../kernel/fake/classic-books';
import { mergedEditionId } from '../../../kernel/fake/book-showcase';
import { bookEditions } from '../../../kernel/fixtures/book-showcase';
import { validSubjectId } from '../../../library/save-link';
import { m } from '../../../paraglide/messages.js';
import { getLocale, isLocale } from '../../../paraglide/runtime.js';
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
    await expect(await canvas.findByRole('link', { name: m.save_to_rezics_preview() })).toHaveAttribute(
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
