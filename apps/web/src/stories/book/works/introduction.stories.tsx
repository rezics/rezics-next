import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { ABOUT_POST, REVIEW_SUMMARY_POST } from '@rezics/definitions/about-post';
import { StatementEditor } from '../../../features/catalogue/statement-editor-view';
import { statementFixture } from '../../../kernel/fake/catalogue-statements';
import { candidateFixture } from '../../../kernel/fake/subject-candidates';
import { atlasEditorial, atlasIntroduction, book, bookId, bookSubjectRead } from '../../../kernel/fixtures/book-showcase';
import { getLocale } from '../../../paraglide/runtime.js';
import { m } from '../../../paraglide/messages.js';
import { AppShell } from '../../../shell/shell';
import { exactRevisionHref } from '../../../threads/exact-revision-href';
import { PatternStory } from '../../page';

function Correction({ property = ABOUT_POST }: { property?: typeof ABOUT_POST | typeof REVIEW_SUMMARY_POST }) {
  const selected = property === ABOUT_POST ? atlasIntroduction : atlasEditorial;
  const locale = getLocale();
  const fixture = useMemo(() => {
    const base = candidateFixture('ready', locale, property, bookSubjectRead(book.id, locale));
    base.candidate.source = null;
    base.candidate.statement.references = [{
      hash: 'atlas',
      parts: [{
        property: { id: 'schema:url', data_type: 'url' },
        value: { type: 'value', content: window.location.origin + exactRevisionHref(selected, locale) },
      }],
    }];
    return statementFixture('ready', locale, property, base);
  }, [locale, property, selected]);
  const query = useQuery({
    queryKey: ['book-post-correction', property, locale],
    queryFn: fixture.editor.read,
    retry: false,
  });
  if (!query.data) return <p role="status">{m.candidate_loading()}</p>;
  return (
    <StatementEditor
      key={locale}
      initial={query.data}
      locale={locale}
      transport={fixture.editor}
      review={() => fixture.review}
    />
  );
}

const meta = {
  title: 'Book/Works/Introduction',
  id: 'pages-book-introduction',
  parameters: { layout: 'fullscreen' },
  render: () => (
    <PatternStory visitor="Signed In">
      <AppShell>
        <Correction />
      </AppShell>
    </PatternStory>
  ),
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const SelectEditorialSummary: Story = {
  name: 'Select an editorial review summary',
  render: () => (
    <PatternStory visitor="Signed In">
      <AppShell><Correction property={REVIEW_SUMMARY_POST} /></AppShell>
    </PatternStory>
  ),
};

export const CurrentRevision: Story = {};
export const ReplaceRevision: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const input = await canvas.findByRole('textbox', { name: m.subject_about_link() });
    const next = { ...atlasIntroduction, revisionId: bookId(2141) };
    await userEvent.clear(input);
    await userEvent.type(input, window.location.origin + exactRevisionHref(next, getLocale()));
    await userEvent.keyboard('{Enter}');
    await expect(input).toHaveFocus();
    await expect(canvas.getByRole('button', { name: m.correction_submit() })).toBeEnabled();
    await expect(canvas.getByRole('combobox', { name: m.authored_language() })).toHaveValue('en');
    await expect(canvas.getByRole('link', { name: m.edition_publication_open_revision() })).toHaveAttribute(
      'href', exactRevisionHref(next, getLocale()),
    );
    await userEvent.click(canvas.getByRole('button', { name: m.correction_submit() }));
    await userEvent.click(await canvas.findByRole('button', { name: m.correction_review() }));
    const review = within(await canvas.findByRole('region', { name: m.candidate_title() }));
    const confirm = async (action: string) => {
      await userEvent.click(await review.findByRole('button', { name: action }));
      const decision = await review.findByRole('region', { name: m.candidate_confirm_title({ action }) });
      await userEvent.click(within(decision).getByRole('button', { name: action }));
    };
    const current = () => review.getByRole('heading', { name: m.candidate_current() }).parentElement!;
    await confirm(m.candidate_accept());
    await review.findByText(m.candidate_accepted());
    await expect(current()).toHaveTextContent(atlasIntroduction.revisionId.slice(-8));
    await userEvent.click(review.getByRole('button', { name: m.candidate_reload() }));
    await waitFor(() => expect(review.getByRole('checkbox', { checked: false })).toBeEnabled());
    const previous = review.getByRole('checkbox', { checked: true });
    await userEvent.click(review.getByRole('checkbox', { checked: false }));
    await expect(previous).not.toBeChecked();
    await confirm(m.candidate_adopt());
    await review.findByText(m.candidate_selection_confirmed());
    await expect(current()).toHaveTextContent(next.revisionId.slice(-8));
    await expect(review.getByRole('link', { name: m.candidate_view_public() })).toHaveAttribute(
      'href', expect.stringContaining(book.id),
    );
  },
};
