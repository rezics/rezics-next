import { useMemo } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { ProviderQueue } from '../../../features/import-review/provider-queue-view';
import { providerQueueFixture, type ProviderQueueScenario } from '../../../kernel/fake/provider-review-queue';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { AppShell } from '../../../shell/shell';
import { PatternStory } from '../../page';
import { ReviewJourney } from './review-journey';
import { selectSharedOption } from '../../shared-select-interaction';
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
  title: 'Imports/Official Review/Review Queue',
  id: 'pages-imports-review-queue',
  component: QueueStory,
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'The signed-in official provider review route chooses a provider and a current Context before loading a queue. Queue cases reuse the generated-client fixture. Source and Current Context mounts the route component with a fixture adapter and verifies choice, consent and readback. Change the language in the toolbar.',
      },
    },
  },
} satisfies Meta<typeof QueueStory>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Loaded: Story = {
  name: 'Read Accepted Candidates',
  tags: ['interaction'],
  loaders: [() => ({ fixture: providerQueueFixture('loaded') })],
  render: (args, { loaded }) => <QueueStory {...args} fixture={loaded.fixture} />,
  play: async ({ canvasElement, loaded }) => {
    const canvas = within(canvasElement);
    const fixture = loaded.fixture as ReturnType<typeof providerQueueFixture>;
    const status = await canvas.findByRole('combobox', { name: m.prq_status() });
    await expect(status).toHaveTextContent(m.prq_pending());
    await selectSharedOption(status, m.prq_accepted());
    await expect(status).toHaveAttribute('aria-expanded', 'false');
    await expect(status).toHaveTextContent(m.prq_accepted());
    await expect(canvas.queryByRole('checkbox')).not.toBeInTheDocument();
    await userEvent.click(canvas.getByRole('button', { name: m.prq_load() }));
    const candidate = await canvas.findByRole('checkbox');
    expect(canvas.getAllByText(m.prq_accepted())).toHaveLength(2);
    const reads = fixture.calls.filter((call) => call.path.startsWith('/v1/review-candidates?'));
    expect(reads).toHaveLength(1);
    const query = new URL(reads[0]!.path, 'https://queue.test').searchParams;
    expect(query.get('status')).toBe('accepted_unselected');
    expect(query.get('context')).toBe(fixture.scope.context);
    const accept = canvas.getByRole('button', { name: m.candidate_accept() });
    await expect(accept).toBeDisabled();
    await userEvent.click(candidate);
    await expect(candidate).toBeChecked();
    await expect(accept).toBeDisabled();
    await expect(canvas.getByRole('button', { name: m.candidate_reject() })).toBeEnabled();
    expect(fixture.effects).not.toContain('decision');
    await userEvent.click(candidate);
    await expect(candidate).not.toBeChecked();
  },
};
export const Preparing: Story = {
  name: 'Continue a Preparing Queue',
  tags: ['interaction'],
  args: { scenario: 'preparing' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: m.prq_retry() }));
    await userEvent.click(await canvas.findByRole('button', { name: m.prq_continue() }));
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
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: m.prq_prepare() }));
    expect(await canvas.findByText(m.prq_preparing())).toBeTruthy();
  },
};
export const Invalid: Story = {
  name: 'Invalid Queue Request',
  args: { scenario: 'invalid' },
};
export const Loading: Story = { args: { scenario: 'loading' } };
export const Decision: Story = {
  name: 'Compare and Accept One Proposal',
  tags: ['interaction'],
  args: { scenario: 'comparison' },
  loaders: [() => ({ fixture: providerQueueFixture('comparison') })],
  render: (args, { loaded }) => <QueueStory {...args} fixture={loaded.fixture} />,
  play: async ({ canvasElement, loaded }) => {
    const canvas = within(canvasElement);
    const fixture = loaded.fixture as ReturnType<typeof providerQueueFixture>;
    await userEvent.click(canvas.getByRole('button', { name: m.prq_load() }));
    const checkboxes = await canvas.findAllByRole('checkbox');
    expect(checkboxes).toHaveLength(2);
    const rows = canvas.getAllByRole('listitem').filter((row) => row.hasAttribute('data-slot'));
    expect(rows).toHaveLength(2);
    const identity = pickText(fixture.native.publicRead.subject.labels, getLocale()).text;
    for (const row of rows) expect(within(row).getByRole('link', { name: identity })).toBeVisible();
    expect(within(rows[0]!).getByRole('region', { name: m.context_selected_values() })).toHaveTextContent('1943');
    expect(within(rows[0]!).getByRole('region', { name: m.candidate_proposed() })).toHaveTextContent('1946');
    const languages = within(rows[1]!).getByRole('region', { name: m.context_selected_values() });
    expect(languages).toHaveTextContent(languageName('fr', getLocale())!);
    expect(languages).toHaveTextContent(languageName('en', getLocale())!);
    expect(within(rows[1]!).getByRole('region', { name: m.candidate_proposed() })).toHaveTextContent(
      languageName('de', getLocale())!,
    );
    expect(fixture.calls.filter((call) => call.path.startsWith(`/v1/subjects/${fixture.native.id}?`))).toHaveLength(1);
    expect(fixture.calls.every((call) => call.method === 'GET')).toBe(true);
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
    expect(dialog).toHaveTextContent(languageName('de', getLocale())!);
    expect(dialog).toHaveTextContent('Q25338');
    expect(dialog).toHaveTextContent('2026-10-31');
    expect(dialog).toHaveTextContent('wikidata-2');
    expect(dialog).not.toHaveTextContent('2026-10-30');
    expect(dialog).not.toHaveTextContent('1946');
    expect(fixture.calls.every((call) => call.method === 'GET')).toBe(true);
    await userEvent.click(within(dialog).getByRole('button', { name: m.provider_confirm_accept() }));
    expect(await canvas.findByText(m.provider_accepted())).toBeTruthy();
    const writes = fixture.calls.filter((call) => call.method === 'POST');
    expect(writes).toHaveLength(1);
    expect(writes[0]!.path).toBe(`/v1/subjects/${fixture.native.id}/candidates/${fixture.suggestions[1]!.id}:accept`);
    expect(writes[0]!.body).toEqual({ context: fixture.scope.context, expected_head: null });
    expect(
      fixture.native.publicRead.subject.statements['schema:inLanguage']!.map((statement) => statement.value),
    ).toEqual([
      { type: 'value', content: 'fr' },
      { type: 'value', content: 'en' },
    ]);
    fixture.setReadingStatus(403);
    await userEvent.click(canvas.getByRole('button', { name: m.prq_refresh() }));
    expect(await canvas.findAllByText(m.provider_missing())).toHaveLength(3);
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
    await userEvent.type(canvas.getByRole('combobox', { name: m.prq_source() }), 'wikidata');
    const search = canvas.getByRole('textbox', { name: m.provider_scope_search() });
    await userEvent.type(search, 'Book');
    await userEvent.keyboard('{Enter}');
    const choose = await canvas.findByRole('button', { name: m.provider_scope_choose() });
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
    expect(fixture.calls.every((call) => call.method === 'GET')).toBe(true);
    await userEvent.click(within(dialog).getByRole('button', { name: m.provider_confirm_accept() }));
    await canvas.findByText(m.provider_accepted());
    const writes = fixture.calls.filter((call) => call.path.endsWith(':accept'));
    expect(writes).toHaveLength(1);
    expect(writes[0]!.body).toEqual({ context: fixture.editorial.id, expected_head: null });
    expect(canvasElement).toHaveTextContent(label);
    await userEvent.click(canvas.getByRole('button', { name: m.provider_refresh() }));
    expect(fixture.calls.filter((call) => call.path.endsWith(':accept'))).toHaveLength(1);
    expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth);
  },
};

export const NamedEnglish: Story = {
  name: 'Named English',
  ...NamedCurrentContext,
  tags: ['!dev', 'interaction'],
  globals: { locale: 'en' },
};

export const NamedGerman: Story = {
  name: 'Named German',
  ...NamedCurrentContext,
  tags: ['!dev', 'interaction'],
  globals: { locale: 'de' },
};

export const NamedSpanish: Story = {
  name: 'Named Spanish',
  ...NamedCurrentContext,
  tags: ['!dev', 'interaction'],
  globals: { locale: 'es' },
};

export const NamedFrench: Story = {
  name: 'Named French',
  ...NamedCurrentContext,
  tags: ['!dev', 'interaction'],
  globals: { locale: 'fr' },
};

export const NamedJapanese: Story = {
  name: 'Named Japanese',
  ...NamedCurrentContext,
  tags: ['!dev', 'interaction'],
  globals: { locale: 'ja' },
};

export const NamedKorean: Story = {
  name: 'Named Korean',
  ...NamedCurrentContext,
  tags: ['!dev', 'interaction'],
  globals: { locale: 'ko' },
};

export const NamedSimplifiedChinese: Story = {
  name: 'Named Simplified Chinese',
  ...NamedCurrentContext,
  tags: ['!dev', 'interaction'],
  globals: { locale: 'zh-Hans' },
};

export const NamedTraditionalChinese: Story = {
  name: 'Named Traditional Chinese',
  ...NamedCurrentContext,
  tags: ['!dev', 'interaction'],
  globals: { locale: 'zh-Hant' },
};
