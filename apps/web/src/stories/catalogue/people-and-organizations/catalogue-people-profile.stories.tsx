import { openResourceDetails } from '../../support/resource-details';
import { chooseSelectOptionByName } from '../../support/select-option';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { useMemo, useState } from 'react';
import { pickText } from '@rezics/composition';
import { PeopleProfileEditor } from '../../../features/catalogue/people-profile-view';
import { RelationEditor } from '../../../features/catalogue/relation-editor';
import { relationFields } from '../../../subject/relation-candidates';
import {
  peopleProfileFixture,
  peopleCreatedId,
  peoplePersonId,
  peopleOrganizationId,
  peopleWorkId,
  selectPeopleProfileStory,
  type PeopleScenario,
  type PeopleMode,
} from '../../../kernel/fake/catalogue-people-profile';
import definitions from '../../../kernel/recorded/definitions-release.json';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime';
import { AppShell } from '../../../shell/shell';
import { PageStory, PatternStory } from '../../page';
import { CandidateReaderBoundary } from '../../../subject/candidate-lifetime';
import { producerHistoryVisitReturn } from '../../../features/catalogue/producer-history/visit';
import { candidateContext } from '../../../features/catalogue/candidate-context';

const longPerson = `Mira 佐藤 미라 米拉 ميرا ${'PersonneSansEspaces'.repeat(12)}`;
const longWork = `Lantern Songs 灯籠の歌 등불의노래 燈籠之歌 ${'WerkOhneLeerzeichen'.repeat(12)}`;
type WorkReference = 'long' | 'missing' | 'no-credit' | 'reload-failure';

function ProfileStory({
  scenario = 'ready',
  mode = 'create',
  signedOut = false,
  session = 'signed-in',
  proposal = 'allowed',
  reference,
}: {
  scenario?: PeopleScenario;
  mode?: PeopleMode;
  signedOut?: boolean;
  session?: 'signed-in' | 'signed-out' | 'unknown' | 'unavailable';
  proposal?: 'allowed' | 'denied' | 'unavailable';
  reference?: WorkReference;
}) {
  const locale = getLocale();
  const fixture = useMemo(() => {
    const fixture = peopleProfileFixture(scenario, locale, mode);
    if (reference === 'long') {
      fixture.current.subject.labels = { en: longPerson, ja: longPerson, ko: longPerson, 'zh-Hant': longPerson };
      fixture.work.subject.labels = { en: longWork, ja: longWork, ko: longWork, 'zh-Hant': longWork };
    }
    // Explicit illustrative response variations over the existing fixture; no native proof.
    const load = fixture.transport.load;
    let reads = 0;
    fixture.transport = {
      ...fixture.transport,
      load: async () => {
        if (reference === 'reload-failure' && reads++ > 0) return { ok: false, reason: 'unavailable' };
        const read = await load();
        if (!read.ok) return read;
        const { actions: _fixtureAdvice, ...published } = read;
        return {
          ...published,
          ...(read.public && session === 'signed-in' && !signedOut && proposal !== 'unavailable'
            ? {
                actions: {
                  subject: {
                    state: 'available' as const,
                    actions: [{ action: 'subject:read', operations: ['subject.list_candidates'] }],
                  },
                  context: {
                    state: 'available' as const,
                    actions:
                      proposal === 'allowed' ? [{ action: 'statement:propose', operations: ['subject.propose'] }] : [],
                  },
                },
              }
            : {}),
          ...(reference === 'missing' ? { work: null } : {}),
          ...(reference === 'no-credit' ? { credits: [] } : {}),
        };
      },
    };
    return fixture;
  }, [scenario, locale, mode, reference, proposal, signedOut, session]);
  return (
    <PatternStory visitor={signedOut || session === 'signed-out' ? 'Signed Out' : 'Signed In'} path={profilePath(mode)}>
      <AppShell>
        <PeopleProfileEditor
          locale={locale}
          {...(mode !== 'create' ? { id: fixture.id } : {})}
          session={signedOut ? 'signed-out' : session}
          transport={fixture.transport}
          propose={fixture.propose}
          review={fixture.review}
          onNavigate={() => {}}
          relations={
            mode !== 'create' ? (
              <RelationEditor
                id={fixture.id}
                locale={locale}
                initial={{
                  ok: true,
                  public: fixture.current,
                  fields: relationFields(fixture.release, fixture.current.subject.type, locale),
                  names: Object.fromEntries(
                    Object.entries(fixture.release.properties).map(([id, property]) => [id, property.labels]),
                  ),
                  page: null,
                }}
                search={async () => []}
                transport={{
                  read: async () => ({ ok: false, reason: 'unavailable' }),
                  propose: async () => ({ ok: false, reason: 'unavailable' }),
                  confirm: async () => ({ ok: false, reason: 'unavailable' }),
                }}
              />
            ) : undefined
          }
        />
      </AppShell>
    </PatternStory>
  );
}

function profilePath(mode: PeopleMode) {
  return mode === 'create'
    ? '/catalogue/people'
    : mode === 'person'
      ? `/subjects/${peoplePersonId}/mira-sato/people`
      : `/subjects/${peopleOrganizationId}/paper-lantern-studio/people`;
}
function ProfileRoute({
  mode,
  guest = false,
  resume = false,
}: {
  mode: PeopleMode;
  guest?: boolean;
  resume?: boolean;
}) {
  const locale = getLocale();
  useMemo(() => selectPeopleProfileStory('ready', locale, mode), [locale, mode]);
  return (
    <PageStory
      visitor={guest ? 'Signed Out' : 'Signed In'}
      path={profilePath(mode) + (resume ? '#correction-field-schema:url' : '')}
    />
  );
}

const meta = {
  title: 'Catalogue/People and Organizations/Person and Organization Catalogue Editor',
  id: 'pages-catalogue-person-and-organization-catalogue-editor',
  component: ProfileStory,
  tags: ['autodocs'],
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
          'Released Person and Organization metadata over the existing native request seams. Route stories enter the actual application. Connected stories exercise creation and correction; fixture interactions do not establish native or visual acceptance. Relationship mutations in connected previews are unavailable; real routes bind the shared native relation editor.',
      },
    },
  },
} satisfies Meta<typeof ProfileStory>;
export default meta;
type Story = StoryObj<typeof meta>;

const urlLabel = () => pickText(definitions.release.properties['schema:url'].labels, getLocale()).text;
type Canvas = ReturnType<typeof within>;

async function enterOrganization(canvas: Canvas) {
  await chooseSelectOptionByName(
    await canvas.findByRole('combobox', { name: m.catalogue_create_type() }),
    pickText(definitions.release.types['schema:Organization'].labels, getLocale()).text,
  );
  const language = canvas.getByRole('textbox', { name: m.catalogue_create_language() });
  await userEvent.clear(language);
  await userEvent.type(language, 'en');
  await userEvent.type(canvas.getByRole('textbox', { name: m.catalogue_create_label() }), 'Paper Lantern Studio');
  return canvas.getByRole('button', { name: m.people_profile_add_fact({ field: urlLabel() }) });
}

function urlFields(canvas: Canvas) {
  const group = canvas.getByRole('button', { name: m.people_profile_remove_fact() }).closest('section')!;
  const fact = within(group);
  const reference = fact.getByRole('group', { name: `${m.correction_references()} 1` });
  const valueSection = fact
    .getAllByRole('group', { name: m.correction_value() })
    .find((row) => !reference.contains(row))!;
  return {
    group,
    value: within(valueSection).getByRole('textbox', { name: m.correction_url() }),
    citation: within(reference).getByRole('textbox', { name: m.correction_url() }),
  };
}
async function assertPeopleTarget(target: HTMLElement, region: HTMLElement, canvasElement: HTMLElement) {
  const document = canvasElement.ownerDocument;
  const view = document.defaultView;
  if (!view) throw new Error('People profile story requires a browser window.');
  const touchLayout = document.documentElement.clientWidth < 768 || view.matchMedia('(pointer: coarse)').matches;
  const rect = target.getBoundingClientRect();
  const bounds = region.getBoundingClientRect();
  await expect(target).toBeVisible();
  await expect(rect.height).toBeGreaterThanOrEqual(touchLayout ? 44 : 32);
  if (touchLayout) await expect(rect.width).toBeGreaterThanOrEqual(44);
  else await expect(rect.height).toBeLessThan(44);
  await expect(rect.left).toBeGreaterThanOrEqual(bounds.left - 1);
  await expect(rect.right).toBeLessThanOrEqual(bounds.right + 1);
  await expect(target.scrollWidth).toBeLessThanOrEqual(target.clientWidth + 1);
  await expect(target.scrollHeight).toBeLessThanOrEqual(target.clientHeight + 1);
}
async function fillAndAssertOwnedControls(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  const main = await canvas.findByRole('main');
  const heading = await within(main).findByRole('heading', { name: m.people_profile_credit() });
  const creditSection = heading.closest('section')!;
  const credit = within(creditSection);
  const work = credit.getByRole('link', { name: 'Lantern Songs' });
  const relations = credit.getByRole('link', { name: m.relation_title() });
  await expect(work.tagName).toBe('A');
  await expect(work).toHaveAttribute('href', expect.stringContaining(peopleWorkId));
  await expect(relations.tagName).toBe('A');
  await expect(relations).toHaveAttribute('href', expect.stringContaining('/relation-edit'));
  await assertPeopleTarget(work, creditSection, canvasElement);
  await assertPeopleTarget(relations, creditSection, canvasElement);

  work.focus();
  await userEvent.tab();
  await expect(relations).toHaveFocus();
  const view = canvasElement.ownerDocument.defaultView!;
  const focusStyle = view.getComputedStyle(relations);
  await expect(focusStyle.outlineWidth !== '0px' || focusStyle.boxShadow !== 'none').toBe(true);

  const add = await enterOrganization(canvas);
  await expect(add).toHaveAttribute('type', 'button');
  const initial = canvas.getByRole('heading', { name: m.people_profile_initial() }).closest('section')!;
  await assertPeopleTarget(add, initial, canvasElement);
  add.focus();
  await expect(add).toHaveFocus();
  const addFocusStyle = view.getComputedStyle(add);
  await expect(addFocusStyle.outlineWidth !== '0px' || addFocusStyle.boxShadow !== 'none').toBe(true);
  await userEvent.keyboard('{Enter}');

  const { group, value, citation } = urlFields(canvas);
  const remove = within(group).getByRole('button', { name: m.people_profile_remove_fact() });
  await expect(value).toHaveFocus();
  await expect(remove).toHaveAttribute('type', 'button');
  await expect(citation).toHaveAttribute('type', 'url');
  await assertPeopleTarget(remove, group, canvasElement);
  await assertPeopleTarget(citation, group, canvasElement);
  const longUrl = `https://example.org/${'studio-credit/'.repeat(8)}source`;
  await userEvent.type(value, longUrl);
  await userEvent.type(citation, longUrl);
  await expect(value).toHaveValue(longUrl);
  await expect(citation).toHaveValue(longUrl);
  await expect(main.scrollWidth).toBeLessThanOrEqual(main.clientWidth + 1);
  return canvas;
}
async function reviewAndSubmit(canvas: Canvas) {
  const submit = canvas.getByRole('button', { name: m.rw_catalogue_review() });
  submit.focus();
  await userEvent.keyboard('{Enter}');
  const review = await canvas.findByRole('region', { name: m.people_profile_review_title() });
  await expect(review).toHaveTextContent(
    pickText(definitions.release.types['schema:Organization'].labels, getLocale()).text,
  );
  await expect(within(review).getByText('Paper Lantern Studio')).toHaveAttribute('lang', 'en');
  await expect(canvas.queryByRole('link', { name: m.catalogue_create_open() })).not.toBeInTheDocument();
  await userEvent.click(canvas.getByRole('button', { name: m.catalogue_create_submit() }));
}
async function submit(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await userEvent.click(await enterOrganization(canvas));
  const { value, citation } = urlFields(canvas);
  await userEvent.type(value, 'https://example.org/studio');
  await userEvent.type(citation, 'https://example.org/credits');
  await reviewAndSubmit(canvas);
  return canvas;
}
export const Create: Story = {
  globals: {},
  play: async ({ canvasElement }) => {
    const canvas = await fillAndAssertOwnedControls(canvasElement);
    await reviewAndSubmit(canvas);
    await expect(await canvas.findByRole('link', { name: m.catalogue_create_open() })).toHaveAttribute(
      'href',
      `/${getLocale()}/subjects/${peopleCreatedId}/paper-lantern-studio`,
    );
    await expect(canvas.getByText('Paper Lantern Studio')).toBeVisible();
    await expect(canvas.findByRole('link', { name: m.relation_title() })).resolves.toBeVisible();
    await expect(canvasElement.querySelectorAll('main#main-content')).toHaveLength(1);
  },
};
export const Person: Story = { args: { mode: 'person' } };
export const Organization: Story = { args: { mode: 'organization' } };
export const CorrectCitedFact: Story = {
  args: { mode: 'person' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const field = within(await canvas.findByRole('region', { name: urlLabel() }));
    await userEvent.click(field.getByRole('button', { name: m.facts_edit_field() }));
    const input = field.getByDisplayValue('https://example.org/original');
    await expect(input).toHaveAccessibleName(m.correction_url());
    await expect(field.getByDisplayValue('https://example.org/credit')).toHaveAccessibleName(m.correction_url());
    await userEvent.clear(input);
    await userEvent.type(input, 'https://example.org/corrected');
    await userEvent.click(canvas.getByRole('button', { name: m.facts_review() }));
    const comparison = within(canvas.getByRole('region', { name: m.facts_review_title() }));
    await expect(comparison.getByRole('link', { name: 'https://example.org/original' })).toBeVisible();
    await expect(comparison.getByRole('link', { name: 'https://example.org/corrected' })).toBeVisible();
    await expect(comparison.getAllByRole('link', { name: 'https://example.org/credit' })).toHaveLength(2);
    await userEvent.click(canvas.getByRole('button', { name: m.facts_submit() }));
    await expect(await field.findByText(m.correction_proposed())).toBeVisible();
    await expect(field.getByRole('link', { name: 'https://example.org/original' })).toBeVisible();
    await userEvent.click(field.getByRole('link', { name: m.correction_review() }));
    const review = within(await canvas.findByRole('region', { name: m.candidate_title() }));
    const proposedHeading = await review.findByRole('heading', { name: m.candidate_proposed() });
    const currentHeading = await review.findByRole('heading', { name: m.candidate_current() });
    await expect(
      within(proposedHeading.parentElement!).getByRole('link', { name: 'https://example.org/corrected' }),
    ).toBeVisible();
    await expect(
      within(currentHeading.parentElement!).getByRole('link', { name: 'https://example.org/original' }),
    ).toBeVisible();
  },
};
export const Loading: Story = { args: { scenario: 'loading' } };
export const PersonLoading: Story = { args: { mode: 'person', scenario: 'loading' } };
export const OrganizationLoading: Story = { args: { mode: 'organization', scenario: 'loading' } };
export const Empty: Story = { args: { scenario: 'empty' } };
export const SignedOut: Story = { args: { signedOut: true } };
export const Denied: Story = {
  args: { scenario: 'denied' },
  play: async ({ canvasElement }) => {
    const canvas = await submit(canvasElement);
    await expect(await canvas.findByText(m.catalogue_create_denied())).toBeVisible();
    await expect(canvas.getByRole('textbox', { name: m.catalogue_create_label() })).toHaveValue('Paper Lantern Studio');
  },
};
export const Invalid: Story = {
  args: { scenario: 'invalid' },
  play: async ({ canvasElement }) => {
    const canvas = await submit(canvasElement);
    await expect(await canvas.findByText(m.catalogue_create_invalid())).toBeVisible();
  },
};
export const StaleMetadata: Story = { args: { scenario: 'stale' } };
export const Unavailable: Story = { args: { scenario: 'unavailable' } };
export const UncertainSubmit: Story = {
  args: { scenario: 'uncertain' },
  play: async ({ canvasElement }) => {
    const canvas = await submit(canvasElement);
    await expect(await canvas.findByText(m.catalogue_create_uncertain())).toBeVisible();
    await expect(canvas.getByRole('textbox', { name: m.catalogue_create_label() })).toBeDisabled();
    const { value, citation } = urlFields(canvas);
    await expect(value).toBeDisabled();
    await expect(citation).toBeDisabled();
    await userEvent.click(canvas.getByRole('button', { name: m.catalogue_create_retry() }));
    await expect(await canvas.findByRole('link', { name: m.catalogue_create_open() })).toBeVisible();
  },
};
export const CreatedReadbackUnavailable: Story = {
  args: { scenario: 'reader-unavailable' },
  play: async ({ canvasElement }) => {
    const canvas = await submit(canvasElement);
    await expect(await canvas.findByText(m.catalogue_create_reader_unavailable())).toBeVisible();
    await expect(canvas.getByText('Paper Lantern Studio')).toBeVisible();
  },
};
export const CreatedReadbackConcealed: Story = {
  args: { scenario: 'concealed' },
  play: async ({ canvasElement }) => {
    const canvas = await submit(canvasElement);
    await expect(await canvas.findByText(m.catalogue_create_concealed())).toBeVisible();
  },
};
export const CreateRoute: Story = { render: () => <ProfileRoute mode="create" /> };
async function jumpToSection(canvasElement: HTMLElement, name: string) {
  const sections = await waitFor(() => {
    const nav = canvasElement.querySelector<HTMLElement>('[data-slot="profile-sections"]');
    if (!nav) throw new Error('Waiting for the profile');
    return nav;
  });
  await userEvent.click(within(sections).getByText(m.thread_inspect_sections()));
  const control = within(sections).getByRole('button', { name });
  const address = canvasElement.ownerDocument.location.href;
  control.focus();
  await userEvent.keyboard('{Enter}');
  const target = canvasElement.ownerDocument.getElementById(control.getAttribute('aria-controls')!)!;
  await expect(target).toHaveFocus();
  await expect(canvasElement.ownerDocument.location.href).toEqual(address);
  return target;
}
export const PersonRoute: Story = {
  render: () => <ProfileRoute mode="person" />,
  play: async ({ canvasElement }) => {
    const occupations = await jumpToSection(canvasElement, m.people_occupations_title());
    await expect(occupations).toHaveAttribute('data-slot', 'people-group-occupations');
    await jumpToSection(canvasElement, m.facts_title());
  },
};
export const OrganizationRoute: Story = {
  render: () => <ProfileRoute mode="organization" />,
  play: async ({ canvasElement }) => {
    const history = await jumpToSection(canvasElement, m.producer_history_title());
    const destination = new URL((within(history).getByRole('link') as HTMLAnchorElement).href);
    await expect(destination.pathname).toContain('/producer');
    const via = destination.searchParams.get('via');
    await expect(
      producerHistoryVisitReturn(via, { id: peopleOrganizationId, locale: getLocale(), context: candidateContext }),
    ).toBe(via);
    await expect(via).toContain('#connections');
  },
};
export const ProposalDenied: Story = {
  args: { mode: 'person', proposal: 'denied' },
  play: async ({ canvasElement }) => {
    const facts = within(await jumpToSection(canvasElement, m.facts_title()));
    await expect(facts.getByText(m.correction_denied())).toBeVisible();
    const field = within(facts.getByRole('region', { name: urlLabel() }));
    await userEvent.click(field.getByRole('button', { name: m.facts_edit_field() }));
    await userEvent.type(field.getByDisplayValue('https://example.org/original'), '-revision');
    await expect(facts.getByRole('button', { name: m.facts_review() })).toBeEnabled();
    await expect(facts.getByRole('button', { name: m.facts_submit() })).toBeDisabled();
  },
};
export const ProposalUnavailable: Story = {
  args: { mode: 'person', proposal: 'unavailable' },
  play: async ({ canvasElement }) => {
    const facts = within(await jumpToSection(canvasElement, m.facts_title()));
    await expect(facts.getByText(m.correction_actions_unavailable())).toBeVisible();
    await expect(facts.getByRole('button', { name: m.correction_reload() })).toBeEnabled();
  },
};

export const LongWorkReference: Story = {
  args: { reference: 'long' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const title = await canvas.findByRole('heading', { name: longWork, level: 3 });
    const frame = title.closest<HTMLElement>('[data-slot="profile-work-reference"]')!;
    const link = within(frame).getByRole('link', { name: longWork });
    const correction = within(frame).getByRole('link', { name: m.relation_title() });
    const view = canvasElement.ownerDocument.defaultView!;
    const touch = view.innerWidth < 768 || view.matchMedia('(pointer: coarse)').matches;
    const rect = link.getBoundingClientRect();
    await expect(rect.height).toBeGreaterThanOrEqual(touch ? 44 : 32);
    if (touch) await expect(rect.width).toBeGreaterThanOrEqual(44);
    await expect(rect.left).toBeGreaterThanOrEqual(frame.getBoundingClientRect().left - 1);
    await expect(rect.right).toBeLessThanOrEqual(frame.getBoundingClientRect().right + 1);
    await expect(link.scrollWidth).toBeLessThanOrEqual(link.clientWidth + 1);
    await expect(link.scrollHeight).toBeLessThanOrEqual(link.clientHeight + 1);
    await assertPeopleTarget(correction, frame, canvasElement);
    await expect(link.querySelector('a, button, input, details')).toBeNull();
    link.focus();
    await userEvent.tab();
    await expect(correction).toHaveFocus();
    await userEvent.tab();
    await expect(frame.querySelector('[data-slot="resource-details"] button')).toHaveFocus();
    const details = await openResourceDetails(frame, m.profile_work_reference_details());
    const code = details.getByText(peopleWorkId);
    await expect(code).toBeVisible();
    await expect(code.scrollWidth).toBeLessThanOrEqual(code.clientWidth + 1);
    await userEvent.keyboard('{Escape}');
    await expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth + 1);
  },
};
export const LongPersonReference: Story = { args: { mode: 'person', reference: 'long' } };
export const MissingWorkReference: Story = { args: { reference: 'missing' } };
export const WorkWithoutCreditField: Story = {
  args: { reference: 'no-credit' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.findByText(m.people_profile_no_credit())).resolves.toBeVisible();
    await expect(canvas.queryByRole('link', { name: m.relation_title() })).toBeNull();
  },
};
export const CurrentSignedOut: Story = {
  render: () => <ProfileRoute mode="person" guest />,
  play: async ({ canvasElement }) => {
    const field = within(await within(canvasElement).findByRole('region', { name: urlLabel() }));
    await expect(field.getByRole('link', { name: 'https://example.org/original' })).toBeVisible();
    const action = field.getByRole('link', { name: m.facts_edit_field() });
    const href = new URL(action.getAttribute('href')!, 'https://rezics.invalid');
    const target = new URL(href.searchParams.get('return_to')!, href);
    expect(target.pathname).toContain('/' + getLocale() + '/subjects/' + peoplePersonId + '/');
    expect(target.hash).toBe('#correction-field-schema:url');
    expect(field.queryByRole('textbox')).toBeNull();
  },
};
export const ContinueWebsiteCorrection: Story = {
  render: () => <ProfileRoute mode="person" resume />,
  play: async ({ canvasElement }) => {
    const field = await within(canvasElement).findByRole('region', { name: urlLabel() });
    await waitFor(() => expect(field).toHaveFocus());
    await expect(within(field).getByRole('link', { name: 'https://example.org/original' })).toBeVisible();
  },
};
export const CurrentSessionUnknown: Story = { args: { mode: 'person', session: 'unknown' } };
export const CurrentSessionUnavailable: Story = { args: { mode: 'person', session: 'unavailable' } };
export const WorkSessionUnknown: Story = { args: { session: 'unknown' } };
export const WorkSessionUnavailable: Story = { args: { session: 'unavailable' } };
export const ReferenceReloadFailure: Story = {
  args: { mode: 'person', reference: 'reload-failure' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('heading', { name: 'Mira Sato', level: 1 });
    await userEvent.click(canvas.getByRole('button', { name: m.correction_reload() }));
    await expect(canvas.findByText(m.correction_unavailable())).resolves.toBeVisible();
    await expect(canvas.queryByRole('heading', { name: 'Mira Sato', level: 1 })).toBeNull();
  },
};

function RetiringReference() {
  const [retired, setRetired] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setRetired(true)}>
        {m.account_sign_out()}
      </button>
      <CandidateReaderBoundary
        observed={
          retired
            ? { state: 'signed-out', csrfToken: null }
            : { state: 'signed-in', subject: '0192f3a0-6c1e-7b2a-9d4e-1a2b3c4d5e10', csrfToken: 'story-csrf-token' }
        }
        address="people-reference-story"
      >
        <ProfileStory
          mode="person"
          scenario={retired ? 'unavailable' : 'ready'}
          session={retired ? 'signed-out' : 'signed-in'}
        />
      </CandidateReaderBoundary>
    </>
  );
}
export const CurrentReadRetirement: Story = {
  render: () => <RetiringReference />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('heading', { name: 'Mira Sato', level: 1 });
    await userEvent.click(canvas.getByRole('button', { name: m.account_sign_out() }));
    await expect(canvas.findByText(m.correction_unavailable())).resolves.toBeVisible();
    await expect(canvasElement.textContent).not.toContain('Mira Sato');
  },
};
