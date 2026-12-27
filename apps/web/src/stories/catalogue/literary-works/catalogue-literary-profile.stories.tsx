import { inspectCreatedSubject } from '../../support/created-subject';
import { catalogueContributor } from '../../../kernel/fake/catalogue-actions';
import { CandidateReaderBoundary } from '../../../subject/candidate-lifetime';
import { inspectCorrectionIdentity } from '../../support/correction-identity';
import {
  chooseSelectOptionByName,
  chooseSelectValue,
  expectSelectOptionAvailability,
  expectSelectValue,
} from '../../support/select-option';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import { useMemo } from 'react';
import { pickText } from '@rezics/composition';
import type { CandidateViewerActions } from '../../../subject/candidates';
import { LiteraryProfile } from '../../../features/catalogue/literary-profile-view';
import type { LiteraryType } from '../../../features/catalogue/literary-profile';
import {
  literaryFixture,
  mountLiteraryVisit,
  literaryWorkId,
  literaryRelease,
  type LiteraryScenario,
} from '../../../kernel/fake/catalogue-literary-profile';
import { getLocale } from '../../../paraglide/runtime';
import { m } from '../../../paraglide/messages.js';
import { AppShell } from '../../../shell/shell';
import { PageStory, PatternStory } from '../../page';

function LiteraryStory({
  scenario = 'ready',
  type = 'schema:Book',
  editing = false,
  signedOut = false,
  longIdentity = false,
  uncertainCorrection = false,
}: {
  scenario?: LiteraryScenario;
  type?: LiteraryType;
  editing?: boolean;
  signedOut?: boolean;
  longIdentity?: boolean;
  uncertainCorrection?: boolean;
}) {
  const locale = getLocale();
  const fixture = useMemo(() => {
    const value = literaryFixture(scenario, locale, type, editing);
    const current = value.publicRead();
    if (editing && !signedOut && !longIdentity) {
      const actions: CandidateViewerActions = {
        subject: { state: 'available', actions: [{ action: 'subject:read', operations: ['subject.list_candidates'] }] },
        context: { state: 'available', actions: [{ action: 'statement:propose', operations: ['subject.propose'] }] },
      };
      const load = value.transport.load;
      value.transport.load = async () => {
        const read = await load();
        return read.ok && read.current ? { ...read, current: { ...read.current, actions } } : read;
      };
      const reload = value.facts.read;
      value.facts.read = async () => {
        const read = await reload();
        return read.ok ? { ...read, actions } : read;
      };
    }
    if (longIdentity) {
      current.subject.labels = {
        en: 'An original literary work with a very long complete title ' + 'Bibliography'.repeat(24),
        ar: 'عمل أدبي أصلي باسم طويل ومراجع كاملة',
      };
      current.subject.descriptions = {
        en: 'A full illustrative bibliographic description. '.repeat(8),
        fr: 'Description conservée même sans nom français.',
      };
      current.subject.aliases = {
        ja: ['長い別名をすべて表示'],
        en: ['An alternative complete work title ' + 'Original'.repeat(24)],
      };
      const load = value.transport.load;
      value.transport.load = async () => {
        const read = await load();
        return read.ok
          ? {
              ...read,
              release: {
                ...read.release,
                types: {
                  ...read.release.types,
                  [type]: {
                    ...read.release.types[type]!,
                    labels: { en: 'A long released literary kind ' + 'Bibliographic'.repeat(20) },
                  },
                },
              },
              current: read.current ? { ...read.current, public: current } : null,
            }
          : read;
      };
    }
    if (uncertainCorrection) value.facts.propose = async () => ({ ok: false, reason: 'uncertain' });
    return value;
  }, [scenario, locale, type, editing, signedOut, longIdentity, uncertainCorrection]);
  const profile = (
    <LiteraryProfile
      locale={locale}
      session={signedOut ? 'signed-out' : 'signed-in'}
      id={editing ? literaryWorkId : undefined}
      transport={fixture.transport}
      facts={fixture.facts}
      review={fixture.review}
    />
  );
  return (
    <PatternStory
      visitor={signedOut ? 'Signed Out' : 'Signed In'}
      path={editing ? `/subjects/${literaryWorkId}/an-original-literary-work/literary` : '/catalogue/literary'}
    >
      <AppShell>
        {editing && !signedOut ? (
          <CandidateReaderBoundary
            address={literaryWorkId}
            observed={{ state: 'signed-in', subject: fixture.review().reader ?? null, csrfToken: 'story-csrf' }}
          >
            {profile}
          </CandidateReaderBoundary>
        ) : (
          profile
        )}
      </AppShell>
    </PatternStory>
  );
}
const meta = {
  title: 'Catalogue/Literary Works/Work Editor',
  id: 'pages-catalogue-book-and-book-series-work-editor',
  component: LiteraryStory,
  parameters: {
    layout: 'fullscreen',

    docs: {
      description: {
        component:
          'Create a work or series, or review a correction to an existing record. The long-title example keeps permissions unavailable. Proposals use local fixtures.',
      },
    },
  },
} satisfies Meta<typeof LiteraryStory>;
export default meta;
type Story = StoryObj<typeof meta>;

async function enterWork(canvasElement: HTMLElement, type = 'schema:Book') {
  const canvas = within(canvasElement);
  await userEvent.click(
    await canvas.findByRole('radio', {
      name: type === 'schema:BookSeries' ? m.work_franchise_kind_book_series() : m.work_franchise_kind_book(),
    }),
  );
  const language = canvas.getByRole('textbox', { name: m.catalogue_create_language() });
  await userEvent.clear(language);
  await userEvent.type(language, 'ja');
  await userEvent.type(canvas.getByRole('textbox', { name: m.work_names_label() }), '原語の作品名');
  if (type === 'schema:Book') {
    await chooseSelectValue(canvas.getByRole('combobox', { name: m.refinement_property() }), 'schema:wordCount');
    await userEvent.click(canvas.getByRole('button', { name: m.correction_add() }));
    await userEvent.type(canvas.getByRole('textbox', { name: m.correction_amount() }), '12000');
    await expect(canvas.queryByRole('combobox', { name: m.correction_unit() })).toBeNull();
  }
  return canvas;
}
async function confirmEntry(canvas: ReturnType<typeof within>) {
  await userEvent.click(canvas.getByRole('button', { name: m.rw_catalogue_review() }));
  await expect(await canvas.findByRole('region', { name: m.literary_review_title() })).toBeVisible();
  await userEvent.click(canvas.getByRole('button', { name: m.catalogue_create_submit() }));
}
async function submit(canvasElement: HTMLElement) {
  const canvas = await enterWork(canvasElement);
  await confirmEntry(canvas);
  return canvas;
}
export const Create: Story = {
  beforeEach: mountLiteraryVisit,
  render: () => (
    <PageStory visitor="Signed In" path="/catalogue/literary" accountId={catalogueContributor} prepareSessionOnEntry />
  ),
};
export const CurrentBook: Story = { args: { editing: true } };
export const CountSources: Story = {
  args: { editing: true, scenario: 'estimates' },
  play: async ({ canvasElement }) => {
    const summary = await within(canvasElement).findByText(m.literary_visit_sources());
    await userEvent.click(summary);
    const inspector = within(summary.closest('details')!);
    const label = pickText(literaryRelease.properties['rezics:characterCount']!.labels, getLocale()).text;
    const trigger = inspector.getByRole('combobox', { name: m.literary_visit_statement() });
    await chooseSelectOptionByName(trigger, label + ' · +12040 · ' + m.facts_selected_value({ number: 3 }));
    await expect(inspector.queryByRole('article')).toBeNull();
    const inspect = inspector.getByRole('button', { name: m.literary_visit_inspect() });
    inspect.focus();
    await userEvent.keyboard('{Enter}');
    const evidence = within(await inspector.findByRole('article'));
    await expect(evidence.getByRole('heading')).toHaveFocus();
    await expect(evidence.getByRole('link')).toHaveAttribute('href', 'https://example.org/count/3');
  },
};
export const AddMissingField: Story = {
  args: { editing: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const property = 'schema:inLanguage';
    const name = pickText(literaryRelease.properties[property]!.labels, getLocale()).text;
    const picker = await canvas.findByText(m.facts_add_field(), { selector: 'summary' });
    await expect(canvas.queryByRole('region', { name })).toBeNull();
    await userEvent.click(picker);
    const filter = within(picker.closest('details')!).getByRole('searchbox');
    await userEvent.type(filter, property + '{Enter}');
    const language = within(await canvas.findByRole('region', { name }));
    await expect(language.getByRole('heading', { level: 3, name })).toHaveFocus();
    await expect(language.getByText(m.facts_private())).toBeVisible();
    const remove = m.album_remove_draft({ field: name });
    await userEvent.click(language.getByRole('button', { name: remove }));
    await userEvent.click(language.getByRole('button', { name: remove }));
    await expect(language.getByRole('button', { name: m.facts_edit_field() })).toHaveFocus();
  },
};
export const CurrentBookSeries: Story = { args: { editing: true, type: 'schema:BookSeries' } };
export const CreateOriginalLanguageWork: Story = {
  ...Create,
  play: async ({ canvasElement }) => {
    const canvas = await submit(canvasElement);
    const link = await canvas.findByRole('link', { name: m.catalogue_create_open() });
    const id = await inspectCreatedSubject(canvas);
    await expect(link).toHaveAttribute('href', expect.stringContaining(`/subjects/${id}/`));
    await expect(canvas.getByRole('link', { name: m.publication_add() })).toHaveAttribute(
      'href',
      expect.stringContaining(`work=${id}`),
    );
    expect(canvas.queryByRole('button', { name: m.catalogue_create_submit() })).toBeNull();
  },
};
export const CreateChineseSerial: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('radio', { name: m.work_franchise_kind_book() }));
    const language = canvas.getByRole('textbox', { name: m.catalogue_create_language() });
    await userEvent.clear(language);
    await userEvent.type(language, 'zh-Hans');
    await userEvent.type(canvas.getByRole('textbox', { name: m.work_names_label() }), '海上灯火');
    await addInitialFact(canvasElement, 'rezics:characterCount');
    const count = canvas.getByRole('textbox', { name: m.correction_amount() });
    await userEvent.type(count, '1400000');
    await expect(count).toHaveAttribute('inputmode', 'numeric');
    await expect(canvas.getByText(m.correction_count_source())).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: m.rw_catalogue_review() }));
    const review = await canvas.findByRole('region', { name: m.literary_review_title() });
    await expect(review).toHaveTextContent('1400000');
    for (const property of ['schema:wordCount', 'rezics:chapterCount']) {
      await expect(review).not.toHaveTextContent(
        pickText(literaryRelease.properties[property]!.labels, getLocale()).text,
      );
    }
  },
};
export const ReviewInitialTerms: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await enterWork(canvasElement);
    const description = canvas.getByRole('textbox', { name: m.catalogue_create_description() });
    await userEvent.type(description, '地図職人が、町の忘れた一日を路地で見つける。');
    await userEvent.click(canvas.getByRole('button', { name: m.rw_catalogue_review() }));
    const review = within(await canvas.findByRole('region', { name: m.literary_review_terms() }));
    await expect(review.getByText('地図職人が、町の忘れた一日を路地で見つける。')).toHaveAttribute('lang', 'ja');
    const edit = review.getByRole('button', {
      name: `${m.facts_review_open_field()} · ${m.catalogue_create_description()}`,
    });
    await userEvent.click(edit);
    await expect(description).toHaveFocus();
    await userEvent.clear(description);
    await userEvent.type(description, '地図職人が、港町の忘れた一日を路地で見つける。');
    await expect(canvas.getByText(m.literary_review_stale())).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: m.rw_catalogue_review() }));
    await expect(review.getByText('地図職人が、港町の忘れた一日を路地で見つける。')).toBeVisible();
    await expect(canvas.queryByRole('link', { name: m.catalogue_create_open() })).toBeNull();
    await userEvent.click(
      review.getByRole('button', {
        name: `${m.facts_review_open_field()} · ${m.catalogue_create_description()}`,
      }),
    );
    await expect(description).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    await expect(description).toHaveValue('地図職人が、港町の忘れた一日を路地で見つける。');
    await expect(canvas.queryByRole('link', { name: m.catalogue_create_open() })).toBeNull();
    await userEvent.click(canvas.getByRole('button', { name: m.catalogue_create_submit() }));
    await expect(await canvas.findByRole('link', { name: m.catalogue_create_open() })).toHaveAttribute(
      'href',
      expect.stringContaining(literaryWorkId),
    );
  },
};
export const CreateBookSeries: Story = {
  ...Create,
  play: async ({ canvasElement }) => {
    const canvas = await enterWork(canvasElement, 'schema:BookSeries');
    await expectSelectOptionAvailability(
      canvas.getByRole('combobox', { name: m.refinement_property() }),
      'schema:wordCount',
      false,
    );
    await confirmEntry(canvas);
    const link = await canvas.findByRole('link', { name: m.catalogue_create_open() });
    const id = await inspectCreatedSubject(canvas);
    await expect(link).toHaveAttribute('href', expect.stringContaining(`/subjects/${id}/`));
    await expect(canvas.queryByRole('link', { name: m.publication_add() })).toBeNull();
  },
};
export const Loading: Story = { args: { scenario: 'loading' } };
export const Unavailable: Story = { args: { scenario: 'metadata-unavailable' } };
export const NoReleasedProfiles: Story = { args: { scenario: 'empty' } };
export const SignedOut: Story = { render: () => <PageStory visitor="Signed Out" path="/catalogue/literary" /> };
export const Denied: Story = {
  args: { scenario: 'denied' },
  play: async ({ canvasElement }) => {
    const canvas = await submit(canvasElement);
    expect(await canvas.findByRole('alert')).toHaveTextContent(m.catalogue_create_denied());
    expect(canvas.getByRole('textbox', { name: m.correction_amount() })).toHaveValue('12000');
  },
};
export const Stale: Story = {
  args: { scenario: 'stale' },
  play: async ({ canvasElement }) => {
    const canvas = await submit(canvasElement);
    expect(await canvas.findByRole('alert')).toHaveTextContent(m.catalogue_create_conflict());
  },
};
export const Invalid: Story = {
  args: { scenario: 'invalid' },
  play: async ({ canvasElement }) => {
    const canvas = await submit(canvasElement);
    expect(await canvas.findByRole('alert')).toHaveTextContent(m.catalogue_create_invalid());
  },
};
export const Uncertain: Story = {
  args: { scenario: 'uncertain' },
  play: async ({ canvasElement }) => {
    const canvas = await submit(canvasElement);
    expect(await canvas.findByRole('alert')).toHaveTextContent(m.catalogue_create_uncertain());
    expect(canvas.getByRole('textbox', { name: m.work_names_label() })).toBeDisabled();
    await userEvent.click(canvas.getByRole('button', { name: m.catalogue_create_retry() }));
    expect(await canvas.findByRole('link', { name: m.catalogue_create_open() })).toHaveAttribute(
      'href',
      expect.stringContaining(literaryWorkId),
    );
  },
};
export const CreatedReaderUnavailable: Story = {
  args: { scenario: 'reader-unavailable' },
  play: async ({ canvasElement }) => {
    const canvas = await submit(canvasElement);
    expect(await canvas.findByText(m.catalogue_create_reader_unavailable())).toBeVisible();
    expect(canvas.queryByRole('link', { name: m.catalogue_create_open() })).toBeNull();
  },
};
export const Concealed: Story = { args: { scenario: 'concealed', editing: true } };
export const ProposeChangedWordCount: Story = {
  args: { editing: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const field = await canvas.findByRole('region', {
      name: pickText(literaryRelease.properties['schema:wordCount']!.labels, getLocale()).text,
    });
    const controls = within(field);
    await userEvent.click(controls.getByRole('button', { name: m.facts_edit_field() }));
    const amount = controls.getByRole('textbox', { name: m.correction_amount() });
    await userEvent.clear(amount);
    await userEvent.type(amount, '13000');
    await userEvent.click(canvas.getByRole('button', { name: m.facts_review() }));
    await userEvent.click(canvas.getByRole('button', { name: m.facts_submit() }));
    expect(await controls.findByText(m.correction_proposed())).toBeVisible();
    expect(controls.getByRole('link', { name: m.correction_review() }).getAttribute('href')).toContain(
      'candidate=00000000-0000-4000-8000-00000000b002',
    );
  },
};
export const Route: Story = {
  render: () => (
    <PageStory visitor="Signed In" path={`/subjects/${literaryWorkId}/an-original-literary-work/literary`} />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const identity = await canvas.findByRole('region', { name: m.literary_identity() });
    const title = within(identity).getByRole('heading', { level: 1 });
    await expect(within(title).getByRole('link')).toHaveAttribute('href', expect.stringContaining(literaryWorkId));
    await expect(identity.querySelector('a[href$="/terms"]')).toBeVisible();
    await expect(canvas.getByRole('link', { name: m.publication_add() })).toHaveAttribute(
      'href',
      expect.stringContaining('work=' + literaryWorkId),
    );
    await expect(canvas.getByRole('link', { name: m.changes_title() })).toHaveAttribute(
      'href',
      expect.stringContaining('/changes'),
    );
    const sections = canvas.getByText(m.thread_inspect_sections(), { selector: 'summary' });
    for (const label of [m.rw_works_publication(), m.literary_bibliography()]) {
      sections.focus();
      await userEvent.keyboard('{Enter}');
      const jump = canvas.getByRole('button', { name: label });
      jump.focus();
      await userEvent.keyboard('{Enter}');
      await expect(sections.closest('details')).not.toHaveAttribute('open');
      await expect(canvasElement.ownerDocument.getElementById(jump.getAttribute('aria-controls')!)).toHaveFocus();
    }
  },
};

// UNRUN: constructed presentation fixtures, with ordinary native-shaped proposal failures.
export const CorrectionLongIdentity: Story = {
  args: { editing: true, longIdentity: true },
  play: ({ canvasElement }) => inspectCorrectionIdentity(canvasElement, literaryWorkId, 'schema:Book'),
};
export const CorrectionSignedOut: Story = { args: { editing: true, signedOut: true } };
export const CorrectionLoading: Story = { args: { editing: true, scenario: 'loading' } };
export const CorrectionUnavailable: Story = { args: { editing: true, scenario: 'metadata-unavailable' } };
async function correctionFailure(canvasElement: HTMLElement, message: string) {
  const canvas = within(canvasElement);
  const field = within(
    await canvas.findByRole('region', {
      name: pickText(literaryRelease.properties['schema:wordCount']!.labels, getLocale()).text,
    }),
  );
  await userEvent.click(field.getByRole('button', { name: m.facts_edit_field() }));
  const amount = field.getByRole('textbox', { name: m.correction_amount() });
  await userEvent.clear(amount);
  await userEvent.type(amount, '13000');
  await userEvent.click(canvas.getByRole('button', { name: m.facts_review() }));
  await userEvent.click(canvas.getByRole('button', { name: m.facts_submit() }));
  await expect(await field.findByText(message)).toBeVisible();
  await expect(amount).toHaveValue('13000');
}
export const CorrectionDenied: Story = {
  args: { editing: true, scenario: 'denied' },
  play: ({ canvasElement }) => correctionFailure(canvasElement, m.correction_denied()),
};
export const CorrectionUncertain: Story = {
  args: { editing: true, uncertainCorrection: true },
  play: ({ canvasElement }) => correctionFailure(canvasElement, m.facts_uncertain()),
};

// Authored UNRUN. These additions mount the production create family with supplied metadata.
// They add no production producer, request, native authority, or SSR claim.
function initialBibliographyFixture(scenario: LiteraryScenario, locale: string, missingDefinition: boolean) {
  const fixture = literaryFixture(scenario, locale);
  const load = fixture.transport.load;
  const submit = fixture.transport.submit;
  let removed = false;
  fixture.transport.submit = async (command) => {
    const result = await submit(command);
    if (missingDefinition) removed = true;
    return result;
  };
  fixture.transport.load = async () => {
    const read = await load();
    if (!read.ok) return read;
    const properties = { ...read.release.properties };
    const definition = properties['schema:wordCount']!;
    properties['schema:wordCount'] = {
      ...definition,
      labels: {
        ...definition.labels,
        [locale]: `${pickText(definition.labels, locale).text} — ${'完全な書誌情報 Bibliographie'.repeat(14)}`,
      },
      descriptions: {
        ...definition.descriptions,
        [locale]: `${pickText(definition.descriptions ?? {}, locale).text} ${'La description bibliographique complète est conservée. '.repeat(16)}`,
      },
    };
    if (removed) delete properties['schema:wordCount'];
    return { ...read, release: { ...read.release, properties } };
  };
  return fixture;
}

function InitialBibliographyStory({
  pair = false,
  direction,
  scenario = 'ready',
  missingDefinition = false,
}: {
  pair?: boolean;
  direction?: 'rtl';
  scenario?: LiteraryScenario;
  missingDefinition?: boolean;
}) {
  const locale = getLocale();
  const fixtures = useMemo(
    () => Array.from({ length: pair ? 2 : 1 }, () => initialBibliographyFixture(scenario, locale, missingDefinition)),
    [pair, scenario, locale, missingDefinition],
  );
  return (
    <PatternStory visitor="Signed In" path="/catalogue/literary">
      <AppShell>
        <div dir={direction} className="min-w-0 space-y-8">
          {fixtures.map((fixture, index) => (
            <section key={index} aria-label={`Create bibliography ${index + 1}`} className="min-w-0">
              <LiteraryProfile
                locale={locale}
                session="signed-in"
                transport={fixture.transport}
                facts={fixture.facts}
                review={fixture.review}
              />
            </section>
          ))}
        </div>
      </AppShell>
    </PatternStory>
  );
}

function initialBibliographyPanel(scope: HTMLElement) {
  const legend = Array.from(scope.querySelectorAll('legend')).find(
    (element) => element.textContent === m.literary_bibliography(),
  );
  if (!legend?.parentElement) throw new Error('Initial bibliography fieldset is missing.');
  return legend.parentElement as HTMLFieldSetElement;
}

async function addInitialFact(scope: HTMLElement, property: string) {
  const panel = within(initialBibliographyPanel(scope).querySelector<HTMLElement>('[data-literary-property]')!);
  await chooseSelectValue(panel.getByRole('combobox', { name: m.refinement_property() }), property);
  await userEvent.click(panel.getByRole('button', { name: m.correction_add() }));
}

async function inspectInitialBibliography(canvasElement: HTMLElement) {
  const canvas = await enterWork(canvasElement);
  const fieldset = initialBibliographyPanel(canvasElement);
  const fact = fieldset.querySelector<HTMLElement>('section[aria-label][id^="literary-fact-"]')!;
  const heading = within(fact).getByRole('heading', { level: 3 });
  const select = within(fieldset).getByRole('combobox', { name: m.refinement_property() });
  const description = fact.querySelector('p')!;
  const view = canvasElement.ownerDocument.defaultView!;
  const citation = 'https://Example.org/Original%2FSource?language=ja&edition=First#' + 'Bibliographie'.repeat(24);
  await userEvent.type(within(fact).getByRole('textbox', { name: m.correction_url() }), citation);
  await expect(heading).toHaveTextContent('完全な書誌情報 Bibliographie'.repeat(14));
  await expect(heading).toHaveAttribute('data-content-item-slot', 'title');
  await expect(description).toHaveTextContent(
    'La description bibliographique complète est conservée. '.repeat(16).trim(),
  );
  await expect(fact.closest('form')).toBe(fieldset.closest('form'));
  await expect(fact.closest('fieldset')).toBe(fieldset);
  await expect(fieldset.firstElementChild?.tagName).toBe('LEGEND');
  await expect(within(fact).getByRole('heading', { level: 4, name: m.correction_references() })).toBeVisible();
  await expect(fact.querySelector('a[target="_blank"]')).toBeVisible();
  await expect(canvas.getByRole('textbox', { name: m.correction_url() })).toHaveValue(citation);
  const label = Array.from(fieldset.querySelectorAll<HTMLLabelElement>('label')).find(
    (element) => element.htmlFor === select.id,
  )!;
  await expect(label.control).toBe(select);
  const bounds = fieldset.getBoundingClientRect();
  const add = within(fieldset.querySelector<HTMLElement>('[data-literary-property]')!).getByRole('button', {
    name: m.correction_add(),
  });
  const targets = [select, add, within(fact).getByRole('button', { name: m.literary_remove_fact() })];
  for (const target of targets) {
    const rect = target.getBoundingClientRect();
    await expect(target).toBeVisible();
    await expect(rect.height).toBeGreaterThanOrEqual(44);
    await expect(rect.width).toBeGreaterThanOrEqual(44);
    await expect(rect.left).toBeGreaterThanOrEqual(bounds.left - 1);
    await expect(rect.right).toBeLessThanOrEqual(bounds.right + 1);
    await expect(target.scrollWidth).toBeLessThanOrEqual(target.clientWidth + 1);
  }
  for (const text of [fieldset, fact, heading, description]) {
    await expect(text.scrollWidth).toBeLessThanOrEqual(text.clientWidth + 1);
    await expect(text.className).not.toMatch(/truncate|line-clamp/);
  }
  select.focus();
  await userEvent.tab({ shift: true });
  await userEvent.tab();
  await expect(select).toHaveFocus();
  await expect(view.getComputedStyle(select).outlineWidth).not.toBe('0px');
  await chooseSelectValue(select, 'schema:inLanguage');
  await userEvent.tab();
  await expect(add).toHaveFocus();
  await expect(view.getComputedStyle(add).outlineWidth).not.toBe('0px');
  await userEvent.keyboard('{Enter}');
  const added = fieldset.querySelectorAll<HTMLElement>('section[aria-label][id^="literary-fact-"]')[1]!;
  await expect(within(added).getByRole('heading', { level: 3 })).toHaveTextContent(
    pickText(literaryRelease.properties['schema:inLanguage']!.labels, getLocale()).text,
  );
  const remove = within(added).getByRole('button', { name: m.literary_remove_fact() });
  remove.focus();
  await expect(remove).toHaveFocus();
  await expect(view.getComputedStyle(remove).outlineWidth).not.toBe('0px');
  await userEvent.keyboard('{Enter}');
  await expect(fieldset.querySelectorAll('h3')).toHaveLength(1);
}

export const InitialBibliography: Story = {
  render: () => <InitialBibliographyStory />,
  play: ({ canvasElement }) => inspectInitialBibliography(canvasElement),
};
export const InitialBibliographyRTL: Story = {
  render: () => <InitialBibliographyStory direction="rtl" />,
  play: ({ canvasElement }) => inspectInitialBibliography(canvasElement),
};

export const InitialBibliographyIndependent: Story = {
  render: () => <InitialBibliographyStory pair />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const regions = [
      canvas.getByRole('region', { name: 'Create bibliography 1' }),
      canvas.getByRole('region', { name: 'Create bibliography 2' }),
    ];
    for (const region of regions) {
      await userEvent.click(await within(region).findByRole('radio', { name: m.work_franchise_kind_book() }));
    }
    const selectors = regions.map((region) =>
      within(initialBibliographyPanel(region)).getByRole('combobox', {
        name: m.refinement_property(),
      }),
    );
    await expect(selectors[0]!.id).not.toBe(selectors[1]!.id);
    for (const [index, region] of regions.entries()) {
      const label = Array.from(region.querySelectorAll<HTMLLabelElement>('label')).find(
        (element) => element.htmlFor === selectors[index]!.id,
      )!;
      await expect(label.control).toBe(selectors[index]);
      await expect(canvasElement.ownerDocument.getElementById(label.htmlFor)).toBe(selectors[index]);
    }
    await chooseSelectValue(selectors[0]!, 'schema:wordCount');
    await expectSelectValue(selectors[1]!, '');
    await userEvent.click(
      within(initialBibliographyPanel(regions[0]!)).getByRole('button', { name: m.correction_add() }),
    );
    await expect(regions[0]!.querySelectorAll('h3')).toHaveLength(1);
    await expect(regions[1]!.querySelectorAll('h3')).toHaveLength(0);
    await addInitialFact(regions[1]!, 'schema:inLanguage');
    await expect(regions[1]!.querySelectorAll('h3')).toHaveLength(1);
  },
};
export const InitialBibliographyDraftsAndLimit: Story = {
  render: () => <InitialBibliographyStory />,
  play: async ({ canvasElement }) => {
    const canvas = await enterWork(canvasElement);
    const book = canvas.getByRole('radio', { name: m.work_franchise_kind_book() });
    const series = canvas.getByRole('radio', { name: m.work_franchise_kind_book_series() });
    const bookRow = canvasElement.querySelector('section[aria-label][id^="literary-fact-"]')!;
    await userEvent.click(series);
    const title = canvas.getByRole('textbox', { name: m.work_names_label() });
    await expect(title).toHaveValue('');
    await userEvent.type(title, '山の物語');
    await expect(canvas.queryByRole('textbox', { name: m.correction_amount() })).toBeNull();
    await addInitialFact(canvasElement, 'wdt:P2635');
    await userEvent.type(canvas.getByRole('textbox', { name: m.correction_amount() }), '+6');
    const seriesRow = canvasElement.querySelector('section[aria-label][id^="literary-fact-"]')!;
    await userEvent.click(book);
    await expect(canvas.getByRole('textbox', { name: m.work_names_label() })).toHaveValue('原語の作品名');
    await expect(canvasElement.querySelector('section[aria-label][id^="literary-fact-"]')!.id).toBe(bookRow.id);
    await expect(canvas.getByRole('textbox', { name: m.correction_amount() })).toHaveValue('12000');
    const fieldset = initialBibliographyPanel(canvasElement);
    const property = within(fieldset).getByRole('combobox', { name: m.refinement_property() });
    await expectSelectOptionAvailability(property, 'schema:wordCount', false);
    for (let index = 1; index < 12; index++) await addInitialFact(canvasElement, 'schema:inLanguage');
    await chooseSelectValue(property, 'schema:inLanguage');
    await expect(fieldset.querySelectorAll('h3')).toHaveLength(12);
    const add = within(fieldset.querySelector<HTMLElement>('[data-literary-property]')!).getByRole('button', {
      name: m.correction_add(),
    });
    await expect(add).toBeDisabled();
    await userEvent.click(within(fieldset).getAllByRole('button', { name: m.literary_remove_fact() })[0]!);
    const confirmation = within(fieldset).getByRole('group', {
      name: m.candidate_confirm_title({ action: m.literary_remove_fact() }),
    });
    await userEvent.click(within(confirmation).getByRole('button', { name: m.literary_remove_fact() }));
    await expect(fieldset.querySelectorAll('h3')).toHaveLength(11);
    await expect(add).toBeEnabled();
    await expectSelectOptionAvailability(property, 'schema:wordCount', true);
    await userEvent.click(series);
    await expect(canvas.getByRole('textbox', { name: m.work_names_label() })).toHaveValue('山の物語');
    await expect(canvasElement.querySelector('section[aria-label][id^="literary-fact-"]')!.id).toBe(seriesRow.id);
    await expect(canvas.getByRole('textbox', { name: m.correction_amount() })).toHaveValue('+6');
  },
};
export const InitialBibliographyMissingDefinition: Story = {
  render: () => <InitialBibliographyStory scenario="invalid" missingDefinition />,
  play: async ({ canvasElement }) => {
    const canvas = await submit(canvasElement);
    await expect(await canvas.findByText(m.correction_stale())).toBeVisible();
    const fieldset = initialBibliographyPanel(canvasElement);
    await expect(fieldset.querySelector('h3')).toBeNull();
    await userEvent.click(within(fieldset).getByRole('button', { name: m.literary_remove_fact() }));
    await expect(within(fieldset).queryByText(m.correction_stale())).toBeNull();
    await expect(canvas.getByRole('textbox', { name: m.work_names_label() })).toHaveValue('原語の作品名');
  },
};
export const InitialBibliographyUncertainReference: Story = {
  render: () => <InitialBibliographyStory scenario="uncertain" />,
  play: async ({ canvasElement }) => {
    const canvas = await enterWork(canvasElement);
    const citation = 'https://Example.org/Original%2FSource?edition=First#Original';
    await userEvent.type(canvas.getByRole('textbox', { name: m.correction_url() }), citation);
    await confirmEntry(canvas);
    await expect(await canvas.findByText(m.catalogue_create_uncertain())).toBeVisible();
    await expect(canvas.getByRole('textbox', { name: m.correction_url() })).toHaveValue(citation);
    await expect(canvas.getByRole('textbox', { name: m.correction_url() })).toBeDisabled();
    await userEvent.click(canvas.getByRole('button', { name: m.catalogue_create_retry() }));
    await expect(await canvas.findByRole('link', { name: m.catalogue_create_open() })).toHaveAttribute(
      'href',
      expect.stringContaining(literaryWorkId),
    );
  },
};

async function initialReferenceFailure(canvasElement: HTMLElement, message: string) {
  const canvas = await enterWork(canvasElement);
  const citation = 'https://Example.org/Original%2FSource?edition=First#Original';
  await userEvent.type(canvas.getByRole('textbox', { name: m.correction_url() }), citation);
  await confirmEntry(canvas);
  await expect(await canvas.findByText(message)).toBeVisible();
  await expect(canvas.getByRole('textbox', { name: m.correction_amount() })).toHaveValue('12000');
  await expect(canvas.getByRole('textbox', { name: m.correction_url() })).toHaveValue(citation);
  await expect(canvas.getByRole('textbox', { name: m.work_names_label() })).toHaveValue('原語の作品名');
}
export const InitialBibliographyDeniedReference: Story = {
  render: () => <InitialBibliographyStory scenario="denied" />,
  play: ({ canvasElement }) => initialReferenceFailure(canvasElement, m.catalogue_create_denied()),
};
export const InitialBibliographyStaleReference: Story = {
  render: () => <InitialBibliographyStory scenario="stale" />,
  play: async ({ canvasElement }) => {
    await initialReferenceFailure(canvasElement, m.catalogue_create_conflict());
    await expect(within(canvasElement).getByRole('textbox', { name: m.correction_url() })).toBeDisabled();
  },
};
export const InitialBibliographyReaderUnavailable: Story = {
  render: () => <InitialBibliographyStory scenario="reader-unavailable" />,
  play: async ({ canvasElement }) => {
    const canvas = await submit(canvasElement);
    await expect(await canvas.findByText(m.catalogue_create_reader_unavailable())).toBeVisible();
    await expect(canvas.queryByRole('link', { name: m.catalogue_create_open() })).toBeNull();
    await expect(canvas.queryByRole('button', { name: m.catalogue_create_submit() })).toBeNull();
    await userEvent.click(canvas.getByRole('button', { name: m.catalogue_retry_loading_result() }));
    await expect(await canvas.findByText(m.catalogue_create_reader_unavailable())).toBeVisible();
  },
};
