import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { useMemo } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { ProviderQueue } from '../../../features/import-review/provider-queue-view';
import { providerQueueFixture, type ProviderQueueScenario } from '../../../kernel/fake/provider-review-queue';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { AppShell } from '../../../shell/shell';
import { PageStory, PatternStory } from '../../page';
import { prepareStoryServerRequests } from '../../../../.storybook/react-start';
import { prepareProviderReview, providerReviewer } from '../../../kernel/fake/provider-review-visit';
import { ReviewJourney } from './review-journey';
import { chooseSelectOptionByName } from '../../support/select-option';
import { pickText } from '@rezics/composition';
import { languageName } from '../../../subject/language';

function QueueStory({
  scenario = 'loaded',
  fixture: supplied,
}: {
  scenario?: ProviderQueueScenario;
  fixture?: ReturnType<typeof providerQueueFixture>;
}) {
  const locale = getLocale();
  const fixture = useMemo(() => supplied ?? providerQueueFixture(scenario), [scenario, locale, supplied]);
  return (
    <PatternStory path="/imports/review" visitor="Signed In">
      <AppShell>
        <ProviderQueue
          key={`${scenario}:${locale}`}
          transport={fixture.transport}
          contexts={fixture.contexts}
          initial={fixture.initial}
          initialScope={fixture.scope}
        />
      </AppShell>
    </PatternStory>
  );
}
const meta = {
  title: 'Staff/Imports/Review Queue',
  id: 'pages-imports-review-queue',
  component: QueueStory,
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'Choose Wikidata and Global to compare the publication date of The Little Prince. Search for Book editors to try a named Context. Compare the dates and sources, accept the suggestion and review the public selection separately. The exact proposal and queue share a recorded visit. Change the language in the toolbar.',
      },
    },
  },
} satisfies Meta<typeof QueueStory>;
export default meta;
type Story = StoryObj<typeof meta>;
function writesFor(fixture: ReturnType<typeof providerQueueFixture>) {
  // The permission lookup is a read with a resource list in its request body.
  return fixture.calls.filter(
    (call) => call.method !== 'GET' && !(call.method === 'POST' && call.path === '/v1/viewerActions'),
  );
}

function reviewVisit(interrupt: boolean) {
  const prepareFixture = () => {
    const releaseRequests = prepareStoryServerRequests();
    const release = prepareProviderReview(interrupt);
    return () => {
      release();
      releaseRequests();
    };
  };
  return () => (
    <PageStory
      visitor="Signed In"
      accountId={providerReviewer}
      path="/imports/review"
      prepareFixture={prepareFixture}
      prepareSessionOnEntry
    />
  );
}
export const ChooseSource: Story = { render: reviewVisit(false) };
async function openDate(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await userEvent.click(await canvas.findByRole('button', { name: 'Wikidata' }));
  await userEvent.click(canvas.getByRole('button', { name: m.prq_global() }));
  const show = canvas.getByRole('button', { name: m.prq_load() });
  await waitFor(() => expect(show).toBeEnabled());
  await userEvent.click(show);
  const choice = await canvas.findByRole('checkbox');
  const row = within(choice.closest('li')!);
  expect(row.getByRole('group', { name: m.context_selected_values() })).toHaveTextContent('1943');
  expect(row.getByRole('group', { name: m.candidate_proposed() })).toHaveTextContent('1946');
  return { canvas, choice, row };
}

export const PublicationDate: Story = {
  name: 'Compare a publication date',
  render: reviewVisit(false),
  play: async ({ canvasElement }) => {
    await openDate(canvasElement);
  },
};

export const InterruptedRead: Story = {
  name: 'Accepted suggestion with a failed selection check',
  render: reviewVisit(true),
  play: async ({ canvasElement }) => {
    const { canvas, choice } = await openDate(canvasElement);
    await userEvent.click(choice);
    await userEvent.click(canvas.getByRole('button', { name: m.candidate_accept() }));
    const dialog = await within(canvasElement.ownerDocument.body).findByRole('alertdialog');
    await userEvent.click(within(dialog).getByRole('button', { name: m.provider_confirm_accept() }));
    expect(await canvas.findByText(m.provider_reading_failed())).toBeVisible();
    expect(canvas.getByText(m.provider_accepted())).toBeVisible();
    expect(canvas.queryByRole('button', { name: m.provider_retry_failed() })).toBeNull();
    expect(canvas.queryByRole('group', { name: m.context_selected_values() })).toBeNull();
  },
};

export const ExactReturn: Story = {
  name: 'Return from the exact date proposal',
  tags: ['interaction'],
  render: reviewVisit(false),
  play: async ({ canvasElement }) => {
    const { canvas, row } = await openDate(canvasElement);
    const link = row.getByRole('link', { name: m.prq_open_candidate() });
    const address = link.getAttribute('href');
    link.focus();
    await userEvent.keyboard('{Enter}');
    const back = await canvas.findByRole('link', { name: m.prq_return_to_queue() });
    back.focus();
    await userEvent.keyboard('{Enter}');
    const returned = await canvas.findByRole('link', { name: m.prq_open_candidate() });
    await waitFor(() => expect(returned).toHaveFocus());
    expect(returned.getAttribute('href')).toBe(address);
    expect(returned.closest('li')).toHaveAttribute('aria-current', 'location');
  },
};

export const Loaded: Story = {
  name: 'Read Accepted Candidates',
  tags: ['interaction'],
  loaders: [() => ({ fixture: providerQueueFixture('loaded') })],
  render: (args, { loaded }) => <QueueStory {...args} fixture={loaded.fixture} />,
  play: async ({ canvasElement, loaded }) => {
    const canvas = within(canvasElement);
    const fixture = loaded.fixture as ReturnType<typeof providerQueueFixture>;
    await userEvent.click(await canvas.findByRole('button', { name: m.search_filters() }));
    const status = await canvas.findByRole('combobox', { name: m.prq_status() });
    await expect(status).toHaveTextContent(m.prq_pending());
    await chooseSelectOptionByName(status, m.prq_accepted());
    await expect(status).toHaveAttribute('aria-expanded', 'false');
    await expect(status).toHaveTextContent(m.prq_accepted());
    await expect(canvas.queryByRole('checkbox')).not.toBeInTheDocument();
    await userEvent.click(canvas.getByRole('button', { name: m.prq_load() }));
    const candidate = await canvas.findByRole('checkbox');
    const entry = within(candidate.closest('li')!);
    expect(entry.getByText(m.prq_accepted())).toBeVisible();
    const actions = canvas.getByText(m.prq_actions_current(), { exact: false });
    expect(actions).not.toHaveTextContent(m.candidate_accept());
    expect(actions).toHaveTextContent(m.candidate_reject());
    const link = entry.getByRole('link', { name: m.prq_open_candidate() }) as HTMLAnchorElement;
    const address = new URL(link.href);
    expect(address.searchParams.get('candidate')).toBe(fixture.native.candidate.id);
    expect(address.searchParams.get('reviewProperty')).toBe(fixture.native.candidate.statement.property.id);
    expect(address.searchParams.get('context')).toBe(fixture.scope.context);
    expect(address.searchParams.get('returnTo')).toBe('queue');
    const reads = fixture.calls.filter((call) => call.path.startsWith('/v1/review-candidates?'));
    expect(reads).toHaveLength(1);
    const query = new URL(reads[0]!.path, 'https://queue.test').searchParams;
    expect(query.get('status')).toBe('accepted_unselected');
    expect(query.get('context')).toBe(fixture.scope.context);
    await userEvent.click(candidate);
    const accept = canvas.getByRole('button', { name: m.candidate_accept() });
    await expect(candidate).toBeChecked();
    await expect(accept).toBeDisabled();
    await expect(canvas.getByRole('button', { name: m.candidate_reject() })).toBeEnabled();
    expect(fixture.effects).not.toContain('decision');
    await userEvent.click(candidate);
    await expect(candidate).not.toBeChecked();
  },
};
export const ReturnedSuggestion: Story = {
  name: 'Return to an Exact Suggestion on a Later Page',
  tags: ['interaction'],
  loaders: [() => ({ fixture: providerQueueFixture('comparison') })],
  render: (_args, { loaded }) => {
    const fixture = loaded.fixture as ReturnType<typeof providerQueueFixture>;
    const candidate = fixture.suggestions[1]!;
    return (
      <PatternStory path="/imports/review" visitor="Signed In">
        <AppShell>
          <ProviderQueue
            transport={fixture.transport}
            contexts={fixture.contexts}
            initialReturn={{
              id: 'return-to-language',
              scope: fixture.scope,
              contextLabel: m.prq_global(),
              history: { addresses: [undefined, fixture.next], index: 1, truncated: false },
              candidate: {
                subject: fixture.native.id,
                candidate: candidate.id,
                property: candidate.statement.property.id,
              },
            }}
          />
        </AppShell>
      </PatternStory>
    );
  },
  play: async ({ canvasElement, loaded }) => {
    const canvas = within(canvasElement);
    const fixture = loaded.fixture as ReturnType<typeof providerQueueFixture>;
    await userEvent.click(await canvas.findByRole('button', { name: m.wikiqueue_returned() }));
    const target = canvas.getAllByRole('checkbox')[1]!.closest('li')!;
    expect(target).toHaveAttribute('aria-current', 'location');
    const identity = pickText(fixture.native.publicRead.subject.labels, getLocale()).text;
    expect(within(target).getByRole('link', { name: identity })).toHaveFocus();
  },
};

export const MovedSuggestion: Story = {
  ...ReturnedSuggestion,
  name: 'Suggestion no longer on this page',
  play: async ({ canvasElement, loaded }) => {
    const canvas = within(canvasElement);
    const fixture = loaded.fixture as ReturnType<typeof providerQueueFixture>;
    await canvas.findByRole('button', { name: m.wikiqueue_returned() });
    fixture.setScenario('empty');
    await userEvent.click(canvas.getByRole('button', { name: m.library_window_number({ page: 1 }) }));
    expect(await canvas.findByText(m.prq_return_moved())).toBeVisible();
    expect(canvas.queryByRole('button', { name: m.wikiqueue_returned() })).toBeNull();
    expect(canvas.queryByText(m.wikiqueue_jump())).toBeNull();
    const cursors = fixture.calls
      .filter((call) => call.path.startsWith('/v1/review-candidates?'))
      .map((call) => new URL(call.path, 'https://queue.test').searchParams.get('cursor'));
    expect(cursors).toEqual([fixture.next, null]);
    expect(writesFor(fixture)).toHaveLength(0);
  },
};
export const Preparing: Story = {
  name: 'Reach suggestions after preparation',
  tags: ['interaction'],
  args: { scenario: 'preparing' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    expect(
      await canvas.findByRole('link', {
        name: pickText(providerQueueFixture().native.publicRead.subject.labels, getLocale()).text,
      }),
    ).toBeTruthy();
  },
};
export const Empty: Story = {
  name: 'No Candidates',
  args: { scenario: 'empty' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('heading', { name: m.prq_empty() })).toBeVisible();
    expect(canvas.getByRole('button', { name: m.prq_refresh() })).toBeEnabled();
    expect(canvas.queryByRole('button', { name: m.candidate_accept() })).toBeNull();
    expect(canvas.queryByText(m.provider_visible_only({ limit: 20 }))).toBeNull();
  },
};
export const Denied: Story = {
  name: 'Review Permission Denied',
  args: { scenario: 'denied' },
  play: async ({ canvasElement }) => {
    expect(within(canvasElement).queryByRole('button', { name: m.prq_prepare() })).toBeNull();
  },
};
export const Unavailable: Story = {
  name: 'Request Queue Preparation',
  tags: ['interaction'],
  args: { scenario: 'unavailable' },
  loaders: [() => ({ fixture: providerQueueFixture('unavailable') })],
  render: (args, { loaded }) => <QueueStory {...args} fixture={loaded.fixture} />,
  play: async ({ canvasElement, loaded }) => {
    const canvas = within(canvasElement);
    const fixture = loaded.fixture as ReturnType<typeof providerQueueFixture>;
    const release = fixture.deferNext('queue');
    await userEvent.click(canvas.getByRole('button', { name: m.prq_prepare() }));
    await waitFor(() => expect(fixture.effects).toContain('queue'));
    await userEvent.click(canvas.getByRole('button', { name: m.search_collection_check_stop() }));
    release();
    const resume = await canvas.findByRole('button', { name: m.search_collection_check_start() });
    await userEvent.click(resume);
    await canvas.findByRole('link', {
      name: pickText(providerQueueFixture().native.publicRead.subject.labels, getLocale()).text,
    });
    expect(canvas.queryByRole('button', { name: m.prq_prepare() })).toBeNull();
    expect(writesFor(fixture).map((call) => call.path)).toEqual(['/v1/review-candidates:prepare']);
  },
};
export const Invalid: Story = {
  name: 'Invalid Queue Request',
  args: { scenario: 'invalid' },
};
export const Loading: Story = { args: { scenario: 'loading' } };
export const Decision: Story = {
  name: 'Accept one proposal and lose access on refresh',
  tags: ['interaction'],
  args: { scenario: 'comparison' },
  loaders: [() => ({ fixture: providerQueueFixture('comparison') })],
  render: (args, { loaded }) => <QueueStory {...args} fixture={loaded.fixture} />,
  play: async ({ canvasElement, loaded }) => {
    const canvas = within(canvasElement);
    const fixture = loaded.fixture as ReturnType<typeof providerQueueFixture>;
    await userEvent.click(canvas.getByRole('button', { name: m.search_filters() }));
    await userEvent.click(canvas.getByRole('button', { name: m.prq_load() }));
    const checkboxes = await canvas.findAllByRole('checkbox');
    expect(checkboxes).toHaveLength(2);
    const rows = canvas.getAllByRole('listitem').filter((row) => row.getAttribute('data-slot') === 'list-row');
    expect(rows).toHaveLength(2);
    const identity = pickText(fixture.native.publicRead.subject.labels, getLocale()).text;
    for (const row of rows) expect(within(row).getByRole('link', { name: identity })).toBeVisible();
    expect(within(rows[0]!).getByRole('group', { name: m.context_selected_values() })).toHaveTextContent('1943');
    expect(within(rows[0]!).getByRole('group', { name: m.candidate_proposed() })).toHaveTextContent('1946');
    const languages = within(rows[1]!).getByRole('group', { name: m.context_selected_values() });
    expect(languages).toHaveTextContent(languageName('fr', getLocale())!);
    expect(languages).toHaveTextContent(languageName('en', getLocale())!);
    expect(within(rows[1]!).getByRole('group', { name: m.candidate_proposed() })).toHaveTextContent(
      languageName('de', getLocale())!,
    );
    expect(fixture.calls.filter((call) => call.path.startsWith(`/v1/subjects/${fixture.native.id}?`))).toHaveLength(1);
    expect(writesFor(fixture)).toHaveLength(0);
    await userEvent.click(checkboxes[1]!);
    await userEvent.click(canvas.getByRole('button', { name: m.candidate_accept() }));
    const dialog = await within(canvasElement.ownerDocument.body).findByRole('alertdialog');
    await waitFor(async () => {
      await expect(dialog).toBeVisible();
      await expect(dialog).toHaveAttribute('data-open');
    });
    expect(within(dialog).getAllByRole('heading', { level: 3, name: identity })).toHaveLength(1);
    expect(dialog).toHaveTextContent(identity);
    expect(dialog).toHaveTextContent(
      pickText(fixture.native.publicRead.related['schema:inLanguage']!.labels, getLocale()).text,
    );
    const before = within(dialog).getByRole('group', { name: m.context_selected_values() });
    expect(before).toHaveTextContent(languageName('fr', getLocale())!);
    expect(before).toHaveTextContent(languageName('en', getLocale())!);
    const proposed = within(dialog).getByRole('group', { name: m.candidate_proposed() });
    expect(proposed).toHaveTextContent(languageName('de', getLocale())!);
    expect(dialog.scrollWidth).toBeLessThanOrEqual(dialog.clientWidth + 1);
    expect(dialog).toHaveTextContent('Q25338');
    expect(dialog).toHaveTextContent('2026-10-31');
    expect(dialog).toHaveTextContent('wikidata-2');
    expect(dialog).not.toHaveTextContent('2026-10-30');
    expect(dialog).not.toHaveTextContent('1946');
    expect(writesFor(fixture)).toHaveLength(0);
    await userEvent.click(within(dialog).getByRole('button', { name: m.provider_confirm_accept() }));
    expect(await canvas.findByText(m.provider_accepted())).toBeTruthy();
    const writes = writesFor(fixture);
    expect(writes).toHaveLength(1);
    expect(writes[0]!.method).toBe('POST');
    expect(writes[0]!.path).toBe(`/v1/subjects/${fixture.native.id}/candidates/${fixture.suggestions[1]!.id}:accept`);
    expect(writes[0]!.body).toEqual({ context: fixture.scope.context, expected_head: null });
    expect(
      fixture.native.publicRead.subject.statements['schema:inLanguage']!.map((statement) => statement.value),
    ).toEqual([
      { type: 'value', content: 'fr' },
      { type: 'value', content: 'en' },
    ]);
    const refresh = await canvas.findByRole('button', { name: m.provider_refresh() });
    await waitFor(() => expect(refresh).toBeEnabled());
    fixture.setReadingStatus(403);
    await userEvent.click(refresh);
    expect(await canvas.findByText(m.provider_missing())).toBeVisible();
    expect(canvas.queryByText(m.wikiqueue_jump())).toBeNull();
    expect(canvas.queryByText(identity)).toBeNull();
    expect(canvasElement).not.toHaveTextContent('1943');
    expect(canvasElement).not.toHaveTextContent('Q25338');
  },
};

export const NamedCurrentContext: Story = {
  name: 'Source and Current Context',
  tags: ['interaction'],
  loaders: [() => ({ fixture: providerQueueFixture('comparison') })],
  render: (_args, { loaded }) => <ReviewJourney fixture={loaded.fixture as ReturnType<typeof providerQueueFixture>} />,
  play: async ({ canvasElement, loaded }) => {
    const fixture = loaded.fixture as ReturnType<typeof providerQueueFixture>;
    const canvas = within(canvasElement);
    const label = pickText(fixture.editorial.labels, getLocale()).text;
    await userEvent.click(await canvas.findByRole('button', { name: 'Wikidata' }));
    await expect(canvas.getByRole('button', { name: 'Wikidata' })).toHaveAttribute('aria-pressed', 'true');
    const search = canvas.getByRole('textbox', { name: m.provider_scope_search() });
    await userEvent.type(search, 'Book');
    await userEvent.keyboard('{Enter}');
    const choose = await canvas.findByRole('button', { name: m.rwqueuechoice_choose({ label }) });
    await userEvent.click(choose);
    await canvas.findByText(m.provider_scope_selected({ label }));
    await userEvent.click(canvas.getByRole('button', { name: m.prq_load() }));
    const checks = await waitFor(() => {
      const choices = canvas.getAllByRole('checkbox');
      expect(choices).toHaveLength(2);
      return choices;
    });
    const exact = fixture.calls.filter((call) => call.path === `/v1/contexts/${fixture.editorial.id}/lifecycle`);
    expect(exact).toHaveLength(2); // Choice and independent current resolution before queue.
    const subjectRead = fixture.calls.find((call) => call.path.startsWith(`/v1/subjects/${fixture.native.id}?`))!;
    expect(new URL(subjectRead.path, 'https://queue.test').searchParams.get('context')).toBe(fixture.editorial.id);
    expect(canvasElement).toHaveTextContent(label);
    expect(canvasElement).toHaveTextContent('Wikidata');
    await userEvent.click(checks[0]!);
    const readsBeforeJump = fixture.calls.length;
    const jump = canvas.getByText(m.wikiqueue_jump());
    await userEvent.click(jump);
    const destinations = within(jump.closest('details')!).getAllByRole('button');
    expect(destinations).toHaveLength(2);
    destinations[1]!.focus();
    await userEvent.keyboard('{Enter}');
    const second = within(checks[1]!.closest('li')!);
    const identity = pickText(fixture.native.publicRead.subject.labels, getLocale()).text;
    expect(second.getByRole('link', { name: identity })).toHaveFocus();
    expect(second.getByText(m.prq_pending())).toBeVisible();
    expect(second.queryByRole('link', { name: m.prq_open_candidate() })).toBeNull();
    expect(checks[0]!).toBeChecked();
    await userEvent.click(second.getByRole('button', { name: m.wikiqueue_back() }));
    expect(jump).toHaveFocus();
    await userEvent.click(jump);
    expect(fixture.calls).toHaveLength(readsBeforeJump);
    const selection = canvas.getByRole('button', { name: m.rw_editions_review_selection() });
    selection.focus();
    await userEvent.keyboard('{Enter}');
    expect(canvas.getByRole('group', { name: m.provider_selection() })).toHaveFocus();
    await userEvent.tab();
    expect(canvas.getByRole('button', { name: m.candidate_accept() })).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    const body = within(canvasElement.ownerDocument.body);
    const dialog = await body.findByRole('alertdialog');
    expect(dialog).toHaveTextContent(label);
    expect(dialog).toHaveTextContent('Wikidata');
    expect(dialog).toHaveTextContent('1946');
    expect(dialog).toHaveTextContent('Q25338');
    await userEvent.tab();
    expect(dialog.contains(canvasElement.ownerDocument.activeElement)).toBe(true);
    expect(writesFor(fixture)).toHaveLength(0);
    await userEvent.click(within(dialog).getByRole('button', { name: m.provider_confirm_accept() }));
    await canvas.findByText(m.provider_accepted());
    const writes = fixture.calls.filter((call) => call.path.endsWith(':accept'));
    expect(writes).toHaveLength(1);
    expect(writes[0]!.body).toEqual({ context: fixture.editorial.id, expected_head: null });
    expect(canvasElement).toHaveTextContent(label);
    const refresh = await canvas.findByRole('button', { name: m.provider_refresh() });
    await waitFor(() => expect(refresh).toBeEnabled());
    await userEvent.click(refresh);
    expect(fixture.calls.filter((call) => call.path.endsWith(':accept'))).toHaveLength(1);
    expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth);
  },
};

export const ResumeContext: Story = {
  name: 'Distinguish Matching Contexts and Resume a Search',
  tags: ['interaction'],
  loaders: [() => ({ fixture: providerQueueFixture('comparison') })],
  render: (_args, { loaded }) => <ReviewJourney fixture={loaded.fixture as ReturnType<typeof providerQueueFixture>} />,
  play: async ({ canvasElement, loaded }) => {
    const fixture = loaded.fixture as ReturnType<typeof providerQueueFixture>;
    const canvas = within(canvasElement);
    const label = pickText(fixture.editorial.labels, getLocale()).text;
    const other = { ...fixture.editorial, id: '019a1b2c-3d4e-7000-8000-002000000001' };
    const cursor = 'opaque+/directory==';
    fixture.setDirectory([], cursor);
    await userEvent.click(await canvas.findByRole('button', { name: 'Wikidata' }));
    await userEvent.type(canvas.getByRole('textbox', { name: m.provider_scope_search() }), 'Book{Enter}');
    const next = await canvas.findByRole('button', {
      name: [m.search_window_next(), m.library_window_number({ page: 2 }), m.setup_context_results_label()].join(' · '),
    });
    fixture.setDirectory([other, fixture.editorial]);
    await userEvent.click(next);
    const choices = await canvas.findAllByRole('button', { name: m.rwqueuechoice_choose({ label }) });
    expect(choices).toHaveLength(2);
    const firstCode = shortenIdentifier(other.id, [fixture.editorial.id]);
    const secondCode = shortenIdentifier(fixture.editorial.id, [other.id]);
    expect(firstCode).not.toBe(secondCode);
    expect(choices[0]!).toHaveAccessibleDescription(new RegExp(firstCode));
    expect(choices[1]!).toHaveAccessibleDescription(new RegExp(secondCode));
    await userEvent.click(choices[1]!);
    expect(await canvas.findByText(m.provider_scope_selected({ label }))).toBeVisible();
    expect(canvas.getByText(secondCode)).toBeVisible();
    const status = canvas.getByRole('combobox', { name: m.prq_status() });
    await chooseSelectOptionByName(status, m.prq_accepted());
    await userEvent.click(canvas.getByRole('button', { name: m.rwqueuechoice_change() }));
    const search = canvas.getByRole('textbox', { name: m.provider_scope_search() });
    expect(search).toHaveValue('Book');
    expect(search).toHaveFocus();
    expect(canvas.getByRole('button', { name: m.prq_load() })).toBeDisabled();
    const current = await canvas.findByText(m.setup_context_selected());
    expect(current.closest('li')).toHaveAttribute('aria-current', 'true');
    expect(current.closest('li')).toHaveTextContent(secondCode);
    expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth);
    await userEvent.keyboard('{Escape}');
    expect(canvas.getByRole('button', { name: m.rwqueuechoice_change() })).toHaveFocus();
    expect(canvas.getByRole('button', { name: m.prq_load() })).toBeEnabled();
    expect(canvas.queryByRole('textbox', { name: m.provider_scope_search() })).toBeNull();
    expect(canvas.getByText(m.provider_scope_selected({ label }))).toBeVisible();
    const directory = fixture.calls.filter((call) => call.path.startsWith('/v1/contexts?'));
    expect(directory.map((call) => new URL(call.path, 'https://queue.test').searchParams.get('cursor'))).toEqual([
      null,
      cursor,
      cursor,
    ]);
    expect(writesFor(fixture)).toHaveLength(0);
  },
};
