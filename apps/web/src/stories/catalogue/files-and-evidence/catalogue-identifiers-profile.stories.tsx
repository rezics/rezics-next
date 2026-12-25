import { subjectHref } from '../../../subject/subject-href';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useMemo, useState, type ComponentProps } from 'react';
import { pickText } from '@rezics/composition';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { IdentifiersProfile } from '../../../features/catalogue/identifiers-profile-view';
import { EditorialEntry } from '../../../features/catalogue/editorial-entry';
import { IdentifierOriginChoice } from '../../../features/catalogue/identifier-current-visit-view';
import {
  identifierOriginHref,
  identifierRouteHref,
  type IdentifierVisitOrigin,
} from '../../../features/catalogue/identifier-current-visit';
import {
  identifiersProfileFixture,
  identifiersSubject,
  identifiersCandidate,
  identifiersCitation,
  type IdentifiersScenario,
} from '../../../kernel/fake/catalogue-identifiers-profile';
import { getLocale } from '../../../paraglide/runtime';
import { m } from '../../../paraglide/messages.js';
import { AppShell } from '../../../shell/shell';
import { inspectedEdition, prepareEditionCorrection, editionContributor } from '../../../kernel/fake/book-identifiers';
import { bookSource } from '../../../kernel/fixtures/book-showcase';
import { PageStory, PatternStory } from '../../page';

function Example({ scenario = 'ready' }: { scenario?: IdentifiersScenario }) {
  const locale = getLocale();
  const fixture = useMemo(() => identifiersProfileFixture(scenario, locale), [scenario, locale]);
  return (
    <PatternStory visitor={scenario === 'signed-out' ? 'Signed Out' : 'Signed In'}>
      <AppShell>
        <IdentifiersProfile
          key={`${scenario}:${locale}`}
          id={identifiersSubject}
          locale={locale}
          session={scenario === 'signed-out' ? 'signed-out' : 'signed-in'}
          transport={fixture.transport}
          review={fixture.review}
        />
      </AppShell>
    </PatternStory>
  );
}

function OriginVisitExample({ unsupported = false }: { unsupported?: boolean }) {
  const locale = getLocale();
  const [global, setGlobal] = useState(false);
  const fixture = useMemo(() => identifiersProfileFixture('ready', locale), [locale]);
  const origin: IdentifierVisitOrigin = unsupported
    ? { context: '9f4c6b04-7496-4e14-89bc-41abf931e662', kind: 'unsupported' }
    : {
        context: '0ac7c5d7-1f67-4d02-8a72-0676044ecb19',
        realm: 'b7d92525-081e-42e1-9cb8-ef72b1492a25',
        realmTitle: 'Example Realm',
        state: 'current',
        kind: 'realm',
      };
  const subject = { id: identifiersSubject, label: pickText(fixture.publicRead.subject.labels, locale).text };
  return (
    <PatternStory visitor="Signed In">
      <AppShell>
        {global ? (
          <IdentifiersProfile
            key={`${locale}:${unsupported}`}
            id={identifiersSubject}
            locale={locale}
            session="signed-in"
            transport={fixture.transport}
            review={fixture.review}
            origin={origin}
            editorHref={identifierRouteHref(locale, identifiersSubject, subjectHref(subject, locale).params.slug, {
              origin,
            })}
            originHref={unsupported ? undefined : identifierOriginHref(subject, locale, origin)}
            globalHref={identifierOriginHref(subject, locale)}
          />
        ) : (
          <IdentifierOriginChoice
            publicLabel={subject.label}
            locale={locale}
            origin={origin}
            originHref={unsupported ? undefined : identifierOriginHref(subject, locale, origin)}
            globalHref={identifierOriginHref(subject, locale)}
            onChooseGlobal={() => setGlobal(true)}
          />
        )}
      </AppShell>
    </PatternStory>
  );
}

function OriginEntryExample() {
  const locale = getLocale();
  return (
    <PatternStory visitor="Signed In">
      <AppShell>
        <EditorialEntry
          id={identifiersSubject}
          label="A book"
          locale={locale}
          context="0ac7c5d7-1f67-4d02-8a72-0676044ecb19"
          realm="b7d92525-081e-42e1-9cb8-ef72b1492a25"
        >
          {null}
        </EditorialEntry>
      </AppShell>
    </PatternStory>
  );
}
const meta = {
  title: 'Catalogue/Files and Evidence/Ordinary Identifier Evidence Editor',
  id: 'pages-catalogue-ordinary-identifier-evidence-editor',
  component: IdentifiersProfile,
  subcomponents: { IdentifierOriginChoice },
  render: (args: ComponentProps<typeof Example>) => <Example {...args} />,
  parameters: {
    layout: 'fullscreen',
    viewport: {
      options: {
        phone390: { name: 'Phone 390', styles: { width: '390px', height: '844px' } },
        desktop1280: { name: 'Desktop 1280', styles: { width: '1280px', height: '900px' } },
      },
    },
    docs: {
      description: {
        component:
          'IdentifiersProfile uses synthetic payloads through production fact and candidate adapters. The Realm and unsupported context examples show IdentifierOriginChoice before the reader opens the Global editor. The routed hardback opens the ISBN source and returns to the same claim. The proposal examples distinguish acceptance from public selection. Locale, theme and viewport use globals.',
      },
    },
  },
} satisfies Meta<ComponentProps<typeof IdentifiersProfile> & ComponentProps<typeof Example>>;
export default meta;
type Story = StoryObj<typeof Example>;

export const RouteEntry: Story = {
  render: () => {
    const edition = inspectedEdition;
    const work = { id: edition.id, label: pickText(edition.labels, getLocale()).text };
    return (
      <PageStory
        visitor="Signed In"
        prepareFixture={prepareEditionCorrection}
        credentialMode="session"
        accountId={editionContributor}
        path={`${subjectHref(work, getLocale()).href}/identifiers`}
      />
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const open = await canvas.findByRole('button', { name: m.identifiers_inspect_open() });
    open.focus();
    await userEvent.keyboard('{Enter}');
    expect(canvas.getByRole('heading', { name: m.identifiers_public_heading(), level: 2 })).toBeVisible();
    expect(canvas.queryByRole('button', { name: m.identifiers_inspect_open() })).toBeNull();
    const visit = within(canvas.getByRole('region', { name: m.identifiers_public_heading() }));
    const isbn = within(await visit.findByRole('region', { name: `${m.identifiers_public_heading()} ISBN-13` }));
    expect(isbn.getByText('9784991000027')).toBeVisible();
    isbn.getByRole('button', { name: m.identifiers_inspect_exact() }).focus();
    await userEvent.keyboard('{Enter}');
    expect(visit.getByRole('link', { name: bookSource })).toHaveAttribute('href', bookSource);
    visit.getByRole('button', { name: m.identifiers_inspect_return() }).focus();
    await userEvent.keyboard('{Enter}');
    await waitFor(() =>
      expect(
        within(visit.getByRole('region', { name: `${m.identifiers_public_heading()} ISBN-13` })).getByRole('button', {
          name: m.identifiers_inspect_exact(),
        }),
      ).toHaveFocus(),
    );
    await userEvent.click(visit.getByRole('button', { name: m.catalogue_file_inspection_close() }));
    expect(open).toHaveFocus();
    const field = within(await canvas.findByRole('region', { name: 'ISBN-13' }));
    expect(field.getByText('9784991000027')).toBeVisible();
    expect(canvas.queryByText(m.correction_actions_unavailable())).toBeNull();
    expect(field.getByRole('button', { name: m.facts_edit_field() })).toBeEnabled();
  },
};
export const CurrentEvidence: Story = {};
export const SelectedRealmOrigin: Story = { render: () => <OriginVisitExample /> };
export const UnsupportedSelectedContext: Story = { render: () => <OriginVisitExample unsupported /> };
export const EntryCarriesSelectedOrigin: Story = {
  render: () => <OriginEntryExample />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(await canvas.findByRole('button', { name: m.contribute_title() }));
    const group = await waitFor(
      () =>
        body.queryByRole('button', { name: m.contribute_edit() }) ??
        body.getByRole('menuitem', { name: m.contribute_edit() }),
    );
    await userEvent.click(group);
    const entry = await waitFor(
      () =>
        body.queryByRole('link', { name: m.identifiers_title() }) ??
        body.getByRole('menuitem', { name: m.identifiers_title() }),
    );
    expect(entry.getAttribute('href')).toContain('originContext=0ac7c5d7-1f67-4d02-8a72-0676044ecb19');
    expect(entry.getAttribute('href')).toContain('originRealm=b7d92525-081e-42e1-9cb8-ef72b1492a25');
  },
};
export const DeliberateGlobalCorrection: Story = {
  render: () => <OriginVisitExample />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: m.identifiers_global_choice() }));
    await expect(canvas.findByRole('region', { name: /ISBN-13/u })).resolves.toBeVisible();
  },
};
export const ExactCurrentValue: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const fixture = identifiersProfileFixture();
    const label = pickText(fixture.release.properties['schema:sameAs']!.labels, getLocale()).text;
    const field = within(await canvas.findByRole('region', { name: label }));
    await userEvent.click(field.getByRole('button', { name: m.facts_edit_field() }));
    const values = field.getAllByRole('textbox', { name: m.correction_url() });
    await expect(values[0]!).toHaveValue(identifiersCitation);
    await expect(values[1]!).toHaveValue(identifiersCitation);
  },
};
export const Empty: Story = { args: { scenario: 'empty' } };
export const Loading: Story = { args: { scenario: 'loading' } };
export const SignedOut: Story = { args: { scenario: 'signed-out' } };
export const Denied: Story = { args: { scenario: 'denied' } };
export const Unavailable: Story = { args: { scenario: 'unavailable' } };
export const StaleMetadata: Story = { args: { scenario: 'stale' } };

const correctedIsbn = '978-4-00-000001-7';
async function stageIsbn(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  const field = within(await canvas.findByRole('region', { name: 'ISBN-13' }));
  await userEvent.click(field.getByRole('button', { name: m.facts_edit_field() }));
  const value = field.getAllByRole('textbox', { name: m.correction_value() })[0]!;
  await userEvent.clear(value);
  await userEvent.type(value, correctedIsbn);
  return { canvas, field, value };
}
async function propose(canvasElement: HTMLElement) {
  const result = await stageIsbn(canvasElement);
  await userEvent.click(result.canvas.getByRole('button', { name: m.facts_review() }));
  await userEvent.click(result.canvas.getByRole('button', { name: m.facts_submit() }));
  return result;
}
export const Proposed: Story = {
  play: async ({ canvasElement }) => {
    const { field } = await propose(canvasElement);
    await expect(field.findByText(m.correction_proposed())).resolves.toBeVisible();
    expect(field.getByRole('link', { name: m.correction_review() }).getAttribute('href')).toContain(
      `/identifiers?reviewProperty=schema%3Aisbn&candidate=${identifiersCandidate}`,
    );
  },
};
export const Invalid: Story = {
  args: { scenario: 'invalid' },
  play: async ({ canvasElement }) => {
    const { field, value } = await propose(canvasElement);
    await expect(field.findByText(m.correction_invalid())).resolves.toBeVisible();
    expect(value).toHaveValue(correctedIsbn);
  },
};
export const UncertainRetry: Story = {
  args: { scenario: 'uncertain' },
  play: async ({ canvasElement }) => {
    const { canvas, field, value } = await propose(canvasElement);
    await expect(field.findByText(m.facts_uncertain())).resolves.toBeVisible();
    expect(value).toBeDisabled();
    await userEvent.click(canvas.getByRole('button', { name: m.facts_submit() }));
    await expect(field.findByText(m.correction_proposed())).resolves.toBeVisible();
  },
};
export const PartialResults: Story = {
  args: { scenario: 'partial' },
  play: async ({ canvasElement }) => {
    const { canvas, field } = await stageIsbn(canvasElement);
    const fixture = identifiersProfileFixture();
    const label = pickText(fixture.release.properties['schema:url']!.labels, getLocale()).text;
    const url = within(canvas.getByRole('region', { name: label }));
    await userEvent.click(url.getByRole('button', { name: m.facts_edit_field() }));
    const value = url.getByRole('textbox', { name: m.correction_url() });
    await userEvent.type(value, identifiersCitation);
    await userEvent.click(url.getByRole('button', { name: m.correction_cite_url() }));
    await userEvent.type(
      url.getAllByRole('textbox', { name: m.correction_url() })[1]!,
      'https://catalogue.example/citations/edition-1',
    );
    await userEvent.click(canvas.getByRole('button', { name: m.facts_review() }));
    await userEvent.click(canvas.getByRole('button', { name: m.facts_submit() }));
    await expect(field.findByText(m.correction_proposed())).resolves.toBeVisible();
    await expect(url.findByText(m.correction_denied())).resolves.toBeVisible();
    expect(value).toHaveValue(identifiersCitation);
  },
};
export const ExactCandidateContinuation: Story = {
  args: { scenario: 'continued' },
  play: async ({ canvasElement }) => {
    const { canvas, field } = await propose(canvasElement);
    await userEvent.click(await field.findByRole('link', { name: m.correction_review() }));
    await expect(canvas.findByText(m.correction_exact_missing())).resolves.toBeVisible();
    expect(canvas.queryByRole('button', { name: m.candidate_accept() })).toBeNull();
    await userEvent.click(canvas.getByRole('button', { name: m.candidate_more() }));
    await confirmAcceptance(canvas);
    await userEvent.click(canvas.getByRole('button', { name: m.candidate_reload() }));
    await expect(canvas.findByRole('checkbox', { name: /978-4-00-000001-7/ })).resolves.toBeVisible();
  },
};
async function accept(canvasElement: HTMLElement) {
  const { canvas, field } = await propose(canvasElement);
  await userEvent.click(await field.findByRole('link', { name: m.correction_review() }));
  await confirmAcceptance(canvas);
  return canvas;
}
async function confirmAcceptance(canvas: ReturnType<typeof within>) {
  await userEvent.click(await canvas.findByRole('button', { name: m.candidate_accept() }));
  await waitFor(() => expect(canvas.getAllByRole('button', { name: m.candidate_accept() })).toHaveLength(2));
  await userEvent.click(canvas.getAllByRole('button', { name: m.candidate_accept() })[1]!);
  await expect(canvas.findByText(m.candidate_accepted())).resolves.toBeVisible();
}
export const AcceptedAwaitingSelection: Story = {
  play: async ({ canvasElement }) => {
    await accept(canvasElement);
  },
};
async function adopt(canvasElement: HTMLElement, pending: boolean) {
  const canvas = await accept(canvasElement);
  await userEvent.click(canvas.getByRole('button', { name: m.candidate_reload() }));
  const old = await canvas.findByRole('checkbox', { name: /978-4-00-000000-0/ });
  await userEvent.click(old);
  await userEvent.click(canvas.getByRole('checkbox', { name: /978-4-00-000001-7/ }));
  await userEvent.click(canvas.getByRole('button', { name: m.candidate_adopt() }));
  await waitFor(() => expect(canvas.getAllByRole('button', { name: m.candidate_adopt() })).toHaveLength(2));
  await userEvent.click(canvas.getAllByRole('button', { name: m.candidate_adopt() })[1]!);
  await expect(
    canvas.findByText(pending ? m.candidate_pending() : m.candidate_selection_confirmed()),
  ).resolves.toBeVisible();
}
export const Selected: Story = {
  play: async ({ canvasElement }) => {
    await adopt(canvasElement, false);
  },
};
export const PendingReading: Story = {
  args: { scenario: 'pending' },
  play: async ({ canvasElement }) => {
    await adopt(canvasElement, true);
  },
};
export const ReaderUnavailable: Story = {
  args: { scenario: 'reader-unavailable' },
  play: async ({ canvasElement }) => {
    await adopt(canvasElement, true);
  },
};
