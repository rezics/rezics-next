import { chooseSelectValue } from '../../support/select-option';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useMemo } from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { SubjectFrame } from '../../../features/pages/subject-frame';
import { viewTabLabels } from '../../../features/pages/route-support';
import { SubjectTermsPage } from '../../../features/catalogue/subject-terms-page';
import { prepareBookShowcase } from '../../../kernel/fake/book-showcase';
import { editorialEntryFailure, editorialSubject } from '../../../kernel/fake/editorial-entry';
import { book } from '../../../kernel/fixtures/book-showcase';
import { pageText } from '../../../features/pages/reading-values';
import { candidateContext } from '../../../features/catalogue/candidate-context';
import { AppShell } from '../../../shell/shell';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { subjectHref } from '../../../subject/subject-href';
import { PageStory, PatternStory, pagePaths, pageReady } from '../../page';
import { openReadingOverviewTools } from './reading-overview-tools';

type Scenario = 'ready' | 'signed-out' | 'denied' | 'unavailable';
function ContributeStory({ scenario = 'ready' }: { scenario?: Scenario }) {
  const locale = getLocale();
  const transport = useMemo(
    () => editorialEntryFailure(scenario === 'denied' ? 'denied' : 'unavailable', locale),
    [scenario, locale],
  );
  if (scenario === 'ready' || scenario === 'signed-out')
    return <PageStory visitor={scenario === 'signed-out' ? 'Signed Out' : 'Signed In'} path={pagePaths.subject} />;
  const title = pageText(editorialSubject.labels, locale);
  const href = `${subjectHref({ id: editorialSubject.id, label: title.text }, locale).href}/terms`;
  return (
    <PatternStory visitor="Signed In" path={href}>
      <AppShell>
        <section className="space-y-8">
          <SubjectFrame
            frame={{
              id: editorialSubject.id,
              type: editorialSubject.type,
              title,
              summary: null,
              context: editorialSubject.context,
            }}
            locale={locale}
            unlabelled={m.subject_value_unlabelled()}
            tabs={[]}
            tabLabels={viewTabLabels()}
            view="overview"
          />
          <SubjectTermsPage id={editorialSubject.id} locale={locale} session="signed-in" transport={transport} />
        </section>
      </AppShell>
    </PatternStory>
  );
}
const meta = {
  title: 'Catalogue/Contributions/Contribute',
  id: 'pages-catalogue-contribute',
  component: ContributeStory,
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'Open Contribute to review a selection, correct the current subject or create a related entry. On a book overview, History is available alongside current facts.',
      },
    },
  },
} satisfies Meta<typeof ContributeStory>;
export default meta;
type Story = StoryObj<typeof meta>;

async function open(canvasElement: HTMLElement, visitor: 'signed-in' | 'signed-out' = 'signed-in') {
  await pageReady({ canvasElement });
  const canvas = within(canvasElement);
  if (visitor === 'signed-in') {
    await waitFor(() => expect(canvasElement.querySelector('[data-session-slot]')).toBeInTheDocument());
  } else {
    await canvas.findByRole('link', { name: m.account_sign_in() });
  }
  const history = await canvas.findByRole('link', { name: m.wikientry_history() });
  await expect(history).toBeVisible();
  await openReadingOverviewTools(canvasElement);
  const findTrigger = () => canvas.findByRole('button', { name: m.contribute_title() });
  const trigger = await findTrigger();
  await expect(canvas.getAllByRole('link', { name: m.wikientry_history() })).toHaveLength(1);
  // History uses the router's encoded pathname. Menu anchors use the Subject's Unicode slug.
  const historyPath = decodeURI(history.getAttribute('href')!.split('?', 1)[0]!);
  await expect(historyPath).toMatch(new RegExp(`^/${getLocale()}/subjects/[^/]+/[^/]+/changes$`));
  trigger.focus();
  await expect(trigger).toHaveFocus();
  await userEvent.keyboard('{Enter}');
  const body = within(canvasElement.ownerDocument.body);
  const panel = await waitFor(
    () => body.queryByRole('dialog', { name: m.contribute_title() }) ?? body.getByRole('menu'),
  );
  return { body, panel, findTrigger, history, base: historyPath.slice(0, -'/changes'.length) };
}
function firstLevelLink(panel: HTMLElement, name: string) {
  return within(panel).getByRole(panel.getAttribute('role') === 'dialog' ? 'link' : 'menuitem', { name });
}
async function group(canvasElement: HTMLElement, label: string, visitor?: 'signed-in' | 'signed-out') {
  const { body, panel } = await open(canvasElement, visitor);
  const sheet = panel.getAttribute('role') === 'dialog';
  const control = within(panel).getByRole(sheet ? 'button' : 'menuitem', { name: label });
  control.focus();
  if (sheet) await userEvent.keyboard('{Enter}');
  else await userEvent.keyboard('{ArrowRight}');
  return { body };
}
export const Ready: Story = {};
export const Creation: Story = {
  play: async ({ canvasElement }) => {
    const { body } = await group(canvasElement, m.contribute_create());
    await waitFor(() =>
      expect(
        body.queryByRole('link', { name: m.catalogue_create_title() }) ??
          body.getByRole('menuitem', { name: m.catalogue_create_title() }),
      ).toHaveAttribute('href', `/${getLocale()}/catalogue/new`),
    );
  },
};
export const Editing: Story = {
  play: async ({ canvasElement }) => {
    const { body } = await group(canvasElement, m.contribute_edit());
    const link = await waitFor(() => {
      const entry =
        body.queryByRole('link', { name: m.catalogue_terms_title() }) ??
        body.getByRole('menuitem', { name: m.catalogue_terms_title() });
      expect(entry).toBeVisible();
      return entry;
    });
    expect(link.getAttribute('href')).toContain('/terms');
  },
};
export const Review: Story = {
  render: () => (
    <PageStory visitor="Signed In" path={subjectHref(book, getLocale()).href} prepareFixture={prepareBookShowcase} />
  ),
  play: async ({ canvasElement }) => {
    const { panel, base } = await open(canvasElement);
    const tools = canvasElement.querySelector<HTMLElement>('[data-slot="reading-overview-tools"]')!;
    await expect(within(tools).queryByRole('link', { name: m.context_title(), hidden: true })).toBeNull();
    await expect(within(tools).queryByRole('link', { name: m.relation_title(), hidden: true })).toBeNull();
    await expect(base).toContain(`/subjects/${book.id}/`);
    await expect(firstLevelLink(panel, m.candidate_entry())).toHaveAttribute(
      'href',
      `${base}/details#candidate-review`,
    );
    await expect(firstLevelLink(panel, m.context_title())).toHaveAttribute(
      'href',
      `${base}/context-review?context=${candidateContext}`,
    );
  },
};
export const Explanation: Story = {
  play: async ({ canvasElement }) => {
    const { panel, history, base } = await open(canvasElement);
    await expect(firstLevelLink(panel, m.wikientry_sources())).toHaveAttribute('href', `${base}/sources`);
    const changes = new URL(history.getAttribute('href')!, 'https://rezics.test');
    await expect(changes.pathname).toContain(`/subjects/${editorialSubject.id}/`);
    await expect(changes.searchParams.get('via')).toBe(`${new URL(base, changes.origin).pathname}#connections`);
    await expect(panel.querySelector('a[href*="/changes"]')).toBeNull();
  },
};
export const Keyboard: Story = {
  play: async ({ canvasElement }) => {
    const { panel, findTrigger } = await open(canvasElement);
    await waitFor(() => expect(panel).not.toHaveAttribute('data-starting-style'));
    await userEvent.keyboard('{Escape}');
    const trigger = await findTrigger();
    await waitFor(() => expect(trigger).toHaveFocus());
  },
};
export const SignedOut: Story = {
  args: { scenario: 'signed-out' },
  play: async ({ canvasElement }) => {
    const { body } = await group(canvasElement, m.contribute_edit(), 'signed-out');
    await waitFor(() => {
      const entry =
        body.queryByRole('link', { name: m.catalogue_terms_title() }) ??
        body.getByRole('menuitem', { name: m.catalogue_terms_title() });
      const href = new URL(entry.getAttribute('href')!, 'https://rezics.test');
      expect(href.pathname).toBe('/auth/sign-in');
      expect(href.searchParams.get('return_to')).toContain('/terms');
    });
  },
};
export const SignedOutReview: Story = {
  render: () => (
    <PageStory visitor="Signed Out" path={subjectHref(book, getLocale()).href} prepareFixture={prepareBookShowcase} />
  ),
  play: async ({ canvasElement }) => {
    const { panel, base } = await open(canvasElement, 'signed-out');
    await expect(firstLevelLink(panel, m.wikientry_sources())).toHaveAttribute('href', `${base}/sources`);
    for (const [label, target] of [
      [m.candidate_entry(), `${base}/details#candidate-review`],
      [m.context_title(), `${base}/context-review?context=${candidateContext}`],
    ] as const) {
      const signIn = new URL(firstLevelLink(panel, label).getAttribute('href')!, 'https://rezics.test');
      await expect(signIn.pathname).toBe('/auth/sign-in');
      await expect(signIn.searchParams.get('return_to')).toBe(target);
    }
  },
};
export const Denied: Story = {
  args: { scenario: 'denied' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await chooseSelectValue(await canvas.findByRole('combobox', { name: m.catalogue_create_language() }), 'en');
    const field = within(canvas.getByRole('group', { name: m.catalogue_create_label() }));
    await chooseSelectValue(field.getByRole('combobox'), 'set');
    await userEvent.clear(field.getByRole('textbox'));
    await userEvent.type(field.getByRole('textbox'), 'A retained correction');
    await userEvent.click(canvas.getByRole('button', { name: m.catalogue_terms_save() }));
    await expect(await canvas.findByText(m.catalogue_terms_denied())).toBeVisible();
    expect(field.getByRole('textbox')).toHaveValue('A retained correction');
  },
};
export const Unavailable: Story = {
  args: { scenario: 'unavailable' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText(m.catalogue_create_unavailable())).toBeVisible();
    expect(canvas.queryByRole('button', { name: m.catalogue_terms_save() })).toBeNull();
  },
};
