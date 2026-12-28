import { catalogueContributor } from '../../../kernel/fake/catalogue-actions';
import { candidateContext } from '../../../subject/candidates';
import {
  mangaPublicCorrectionHref,
  mangaGlobalVisitHref,
  mangaObservedOrigin,
} from '../../../features/catalogue/manga-public-visit';
import { expectSelectValue } from '../../support/select-option';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { pickText } from '@rezics/composition';
import { PageStory } from '../../page';
import { MangaCorrections } from '../../../features/catalogue/manga-profile-corrections';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime';
import { subjectHref } from '../../../subject/subject-href';
import {
  selectMangaStory,
  clearMangaStory,
  mangaVolumeId,
  mangaSeriesId,
  addNamesakeSeries,
  otherSeriesId,
  mangaCreatorId,
  mangaVolumeCitation,
  type MangaScenario,
} from '../../../kernel/fake/catalogue-manga-profile';

const longLabel = 'Création et attribution intégrales — ' + 'BibliographieSansAbréviation'.repeat(12);
const longName = 'Mika Sora — ' + 'CompleteReleasedCreatorName'.repeat(14);
const longCredit = 'Nom intégral imprimé dans cette édition — ' + 'SignatureOriginale'.repeat(14);
const longCitation =
  'https://archive.example/volume/' + 'original-unabridged-record-'.repeat(18) + '?scan=A%2Fb#citation';
let fixture: ReturnType<typeof selectMangaStory>;

function supplyGroups(stress = false) {
  const read = fixture.reads.get(mangaVolumeId)!;
  if (stress) fixture.release.properties['schema:author']!.labels = { fr: longLabel };
  if (stress) read.related[mangaCreatorId]!.labels = { fr: longName };
  const member = read.subject.statements['wdt:P179']![0]!;
  const author = structuredClone(member);
  author.id = '00000000-0000-4000-8000-00000000d191';
  author.property = { id: 'schema:author', data_type: 'wikibase-item' };
  author.value = { type: 'value', content: mangaCreatorId };
  author.qualifiers.push({
    property: { id: 'wdt:P1932', data_type: 'string' },
    value: { type: 'value', content: stress ? longCredit : '空 ミカ' },
  });
  author.references = [
    {
      hash: 'complete-citation',
      parts: [
        {
          property: { id: 'schema:url', data_type: 'url' },
          value: { type: 'value', content: stress ? longCitation : 'https://archive.example/volume/2/credits' },
        },
        {
          property: { id: 'schema:name', data_type: 'monolingualtext' },
          value: { type: 'value', content: { text: '原本の完全な書誌', language: 'ja' } },
        },
      ],
    },
  ];
  read.subject.statements['schema:author'] = [author];
  if (stress) {
    addNamesakeSeries(read);
    read.subject.statements['wdt:P179']!.push(
      ...(['somevalue', 'novalue'] as const).map((type, index) => ({
        ...structuredClone(member),
        id: `00000000-0000-4000-8000-00000000d19${index + 2}`,
        value: { type },
        qualifiers: [],
        references: [],
      })),
    );
  }
}
function CorrectionFamily({
  signedOut = false,
  rtl = false,
  origin = 'legacy',
}: {
  stress?: boolean;
  origin?: 'reader' | 'legacy' | 'global' | 'selected' | 'realm' | 'fresh';
  scenario?: MangaScenario;
  signedOut?: boolean;
  rtl?: boolean;
}) {
  const locale = getLocale();
  const read = fixture.reads.get(mangaVolumeId)!;
  const href = subjectHref({ id: mangaVolumeId, label: pickText(read.subject.labels, locale).text }, locale).href;
  const publicHref = origin === 'realm' ? `${href}?realm=00000000-0000-4000-8000-00000000d199` : href;
  const path =
    origin === 'reader'
      ? href
      : origin === 'legacy'
        ? `${href}/manga`
        : origin === 'fresh'
          ? mangaGlobalVisitHref(mangaVolumeId, locale, href)
          : mangaPublicCorrectionHref(
              `${href}/manga`,
              mangaObservedOrigin({
                subject: mangaVolumeId,
                type: 'schema:PublicationVolume',
                context: origin === 'selected' ? '00000000-0000-4000-8000-00000000d198' : candidateContext,
                ...(origin === 'realm'
                  ? { realm: '00000000-0000-4000-8000-00000000d199', definition: read.subject.release }
                  : {}),
                returnHref: publicHref,
              }),
            );
  return (
    <div dir={rtl ? 'rtl' : undefined}>
      <PageStory
        visitor={signedOut ? 'Signed Out' : 'Signed In'}
        accountId={signedOut ? undefined : catalogueContributor}
        credentialMode={signedOut ? 'anonymous' : 'session'}
        path={path}
      />
    </div>
  );
}
const meta = {
  title: 'Catalogue/Manga/Manga Correction Family',
  id: 'pages-catalogue-manga-correction-family',
  component: CorrectionFamily,
  parameters: {
    layout: 'fullscreen',

    docs: {
      description: {
        component:
          'Open the second volume, check its credits and propose a corrected page count. The contributor can inspect the proposal separately from the current value. All responses are simulated.',
      },
    },
  },
  beforeEach: ({ args }) => {
    fixture = selectMangaStory(args.scenario ?? 'ready', getLocale());
    supplyGroups(args.stress);
    return () => clearMangaStory();
  },
} satisfies Meta<typeof CorrectionFamily>;
export default meta;
type Story = StoryObj<typeof meta>;
const options = () => ({ locale: getLocale() as never });
const name = (property: string) => pickText(fixture.release.properties[property]!.labels, getLocale()).text;
async function enabled(control: HTMLElement) {
  await waitFor(() => expect(control).toBeEnabled());
  return control;
}
function fallback(canvasElement: HTMLElement) {
  return within(canvasElement).getByRole('heading', { level: 3, name: longLabel }).closest('section')!;
}
async function inspectGroups(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await canvas.findByRole('region', { name: name('schema:numberOfPages') });
  for (const family of canvasElement.querySelectorAll<HTMLDetailsElement>('details[data-field-family]')) {
    await userEvent.click(family.querySelector('summary')!);
  }
  const author = fallback(canvasElement);
  await expect(within(author).getByRole('link', { name: longName })).toBeVisible();
  await expect(within(author).getByText(longCredit)).toBeVisible();
  const source = author.querySelector('summary')!;
  await userEvent.click(source);
  const citation = within(author).getByRole('link', { name: longCitation });
  await expect(citation).toHaveAttribute('href', longCitation);
  await expect(within(author).getByText('原本の完全な書誌')).toHaveAttribute('lang', 'ja');
  await expect(author.querySelector('h3')).toHaveAttribute('lang', 'fr');
  await expect(author.querySelector('input, select, [data-slot="list-row-link"]')).toBeNull();
  await expect(within(author).queryByRole('button', { name: m.facts_edit_field({}, options()) })).toBeNull();
  const membership = canvas
    .getByRole('heading', { level: 2, name: m.manga_membership({}, options()) })
    .closest('details')!;
  const series = within(membership).getAllByRole('link', {
    name: pickText(fixture.reads.get(mangaSeriesId)!.subject.labels, getLocale()).text,
  });
  await expect(series).toHaveLength(2);
  for (const [index, id] of [mangaSeriesId, otherSeriesId].entries()) {
    const link = series[index]!;
    await expect(link.getAttribute('href')).toContain(id);
    const row = link.closest('li')!;
    await expect(row.querySelector('code')).toHaveTextContent(id.slice(-6));
    await expect(row.querySelector('dd')).toHaveTextContent(index === 0 ? /^2$/ : /^2a$/);
  }
  await expect(within(membership).getByText(m.subject_value_unknown({}, options()))).toBeVisible();
  await expect(within(membership).getByText(m.subject_value_none({}, options()))).toBeVisible();
  const genre = canvas.getByRole('heading', { level: 3, name: name('schema:genre') }).closest('section')!;
  await expect(genre).toHaveAttribute('data-classification-property', 'schema:genre');
  await expect(
    within(genre).getByRole('button', { name: m.classification_browse_selected({}, options()) }),
  ).toBeEnabled();
  await expect(within(genre).getByRole('button', { name: m.facts_edit_field({}, options()) })).toBeEnabled();
  const language = canvas.getByRole('region', { name: name('schema:inLanguage') });
  await expect(within(language).getByRole('button', { name: m.facts_edit_field({}, options()) })).toBeEnabled();
  await expect(canvas.queryByRole('button', { name: m.facts_submit({}, options()) })).toBeNull();
  await expect(canvas.getByRole('button', { name: m.correction_reload({}, options()) })).toBeEnabled();
  for (const element of [author, ...author.querySelectorAll<HTMLElement>('h3, dt, dd, a')]) {
    await expect(element.scrollWidth).toBeLessThanOrEqual(element.clientWidth + 1);
    await expect(element.className).not.toMatch(/truncate|line-clamp/);
  }
  const titleLink = within(author).getByRole('link', { name: longName });
  titleLink.focus();
  await userEvent.tab();
  await expect(source).toHaveFocus();
  await userEvent.tab();
  await expect(citation).toHaveFocus();
  await userEvent.tab({ shift: true });
  await userEvent.tab({ shift: true });
  await expect(titleLink).toHaveFocus();
  await expect(fixture.calls.filter((call) => call.method === 'POST')).toHaveLength(0);
}
async function editPages(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  const pages = within(await canvas.findByRole('region', { name: name('schema:numberOfPages') }));
  const edit = await enabled(pages.getByRole('button', { name: m.facts_edit_field({}, options()) }));
  edit.focus();
  await userEvent.keyboard('{Enter}');
  const amount = pages.getByRole('textbox', { name: m.correction_amount({}, options()) });
  await expect(amount).toHaveValue('+192');
  await expectSelectValue(pages.getByRole('combobox', { name: m.correction_unit({}, options()) }), '1');
  await expect(pages.getByRole('textbox', { name: m.correction_url({}, options()) })).toHaveValue(mangaVolumeCitation);
  await expect(canvas.getByRole('button', { name: m.facts_submit({}, options()) })).toBeDisabled();
  await userEvent.clear(amount);
  await userEvent.type(amount, '+196');
  await expect(amount).toHaveFocus();
  for (const title of [m.manga_membership({}, options()), m.manga_publication({}, options())]) {
    await userEvent.click(canvas.getByText(m.thread_inspect_sections({}, options())));
    canvas.getByRole('button', { name: title }).focus();
    await userEvent.keyboard('{Enter}');
    await expect(canvas.getByRole('heading', { level: 2, name: title })).toHaveFocus();
    await expect(amount).toHaveValue('+196');
  }
  await expect(
    canvas.getByRole('heading', { level: 2, name: m.facts_selection({ count: 1, limit: 12 }, options()) }),
  ).toBeVisible();
  await expect(fixture.calls.filter((call) => call.method === 'POST')).toHaveLength(0);
  await userEvent.click(canvas.getByRole('button', { name: m.facts_review({}, options()) }));
  await expect(fixture.calls.filter((call) => call.method === 'POST')).toHaveLength(0);
  await userEvent.click(await enabled(canvas.getByRole('button', { name: m.facts_submit({}, options()) })));
  return pages;
}
export const FullGroups: Story = {};
export const FromVolume: Story = { args: { origin: 'reader' } };
export const LongCredit: Story = {
  args: { stress: true },
  play: ({ canvasElement }) => inspectGroups(canvasElement),
};

export const Rtl: Story = { ...FullGroups, args: { rtl: true } };

export const ProposedAndExactReview: Story = {
  play: async ({ canvasElement }) => {
    const pages = await editPages(canvasElement);
    await expect(await pages.findByText(m.correction_proposed({}, options()))).toBeVisible();
    await expect(pages.getByRole('heading', { name: m.candidate_current({}, options()) })).toBeVisible();
    const review = pages.getByRole('link', { name: m.correction_review({}, options()) });
    const candidate = [...fixture.candidates.keys()][0]!;
    await expect(review).toHaveAttribute('href', expect.stringContaining(`candidate=${candidate}`));
    review.focus();
    await userEvent.keyboard('{Enter}');
    const region = within(await within(canvasElement).findByRole('region', { name: m.candidate_title({}, options()) }));
    await expect(await region.findByRole('heading', { name: m.candidate_proposed({}, options()) })).toBeVisible();
    await expect(region.queryByRole('button', { name: m.candidate_accept({}, options()) })).toBeNull();
    const close = region.getByRole('button', { name: m.candidate_close({}, options()) });
    close.focus();
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(review).toHaveFocus());
    await expect(fixture.calls.filter((call) => call.method === 'POST')).toHaveLength(1);
  },
};
async function failure(canvasElement: HTMLElement, message: string) {
  const pages = await editPages(canvasElement);
  await expect(await pages.findByText(message)).toBeVisible();
  await expect(pages.getByRole('textbox', { name: m.correction_amount({}, options()) })).toHaveValue('+196');
  await expect(within(canvasElement).getByRole('button', { name: m.correction_reload({}, options()) })).toBeEnabled();
}
export const Denied: Story = {
  args: { scenario: 'denied' },
  play: ({ canvasElement }) => failure(canvasElement, m.correction_denied({}, options())),
};
export const Stale: Story = {
  args: { scenario: 'stale' },
  play: ({ canvasElement }) => failure(canvasElement, m.correction_stale({}, options())),
};
export const Invalid: Story = {
  args: { scenario: 'invalid' },
  play: ({ canvasElement }) => failure(canvasElement, m.correction_invalid({}, options())),
};
export const Conflict: Story = {
  args: { scenario: 'conflict' },
  play: ({ canvasElement }) => failure(canvasElement, m.correction_stale({}, options())),
};
export const UncertainReplay: Story = {
  args: { scenario: 'uncertain' },
  play: async ({ canvasElement }) => {
    await failure(canvasElement, m.facts_uncertain({}, options()));
    const canvas = within(canvasElement);
    const original = structuredClone(fixture.calls.filter((call) => call.method === 'POST')[0]!);
    await expect(canvas.getByRole('textbox', { name: m.correction_amount({}, options()) })).toBeDisabled();
    await userEvent.click(await enabled(canvas.getByRole('button', { name: m.facts_submit({}, options()) })));
    await expect(await canvas.findByText(m.correction_proposed({}, options()))).toBeVisible();
    await expect(fixture.calls.filter((call) => call.method === 'POST')).toEqual([original, original]);
  },
};
export const SignedOut: Story = { args: { signedOut: true } };
export const Loading: Story = { args: { scenario: 'loading' } };
export const Unavailable: Story = { args: { scenario: 'unavailable' } };
export const NoReleasedFields: Story = { args: { scenario: 'empty' } };
export const IndependentMounts: Story = {
  tags: ['!dev'],
  render: () => (
    <div className="grid min-w-0 gap-8 p-4 lg:grid-cols-2">
      {[0, 1].map((index) => (
        <div key={index} data-correction-mount={index} className="min-w-0">
          <MangaCorrections
            locale={getLocale()}
            disabled={false}
            read={{
              ok: true,
              release: fixture.release,
              releaseDigest: 'manga-fixture-release',
              public: fixture.reads.get(mangaVolumeId)!,
            }}
            ports={{
              facts: { read: async () => ({ ok: false, reason: 'unavailable' }), propose: fixture.propose },
              review: () => ({
                reader: 'fixture',
                read: async () => ({ ok: false, reason: 'unavailable' }),
                confirm: async () => ({ ok: false, reason: 'denied' }),
              }),
              relations: null,
              authored: null,
            }}
            reload={async () => undefined}
          />
        </div>
      ))}
    </div>
  ),
  play: async ({ canvasElement }) => {
    const mounts = [...canvasElement.querySelectorAll<HTMLElement>('[data-correction-mount]')];
    const first = within(mounts[0]!);
    const firstRegion = first.getByRole('region', { name: name('schema:numberOfPages') });
    const pages = within(firstRegion);
    await userEvent.click(pages.getByRole('button', { name: m.facts_edit_field({}, options()) }));
    await expect(within(mounts[1]!).queryByRole('textbox', { name: m.correction_amount({}, options()) })).toBeNull();
    const input = pages.getByRole('textbox', { name: m.correction_amount({}, options()) });
    await userEvent.clear(input);
    await userEvent.type(input, '+196');
    await expect(first.getByRole('button', { name: m.facts_review({}, options()) })).toBeEnabled();
    await expect(first.getByRole('button', { name: m.facts_submit({}, options()) })).toBeDisabled();
    await expect(within(mounts[1]!).queryByRole('button', { name: m.facts_submit({}, options()) })).toBeNull();
    const secondRegion = within(mounts[1]!).getByRole('region', { name: name('schema:numberOfPages') });
    const other = within(secondRegion);
    await userEvent.click(other.getByRole('button', { name: m.facts_edit_field({}, options()) }));
    const include = pages.getByRole('checkbox', { name: m.facts_include({}, options()) });
    const otherInclude = other.getByRole('checkbox', { name: m.facts_include({}, options()) });
    const includeId = firstRegion.querySelector<HTMLInputElement>('input[type="checkbox"]')!.id;
    const otherIncludeId = secondRegion.querySelector<HTMLInputElement>('input[type="checkbox"]')!.id;
    await expect(includeId).not.toBe('');
    await expect(otherIncludeId).not.toBe(includeId);
    otherInclude.focus();
    await userEvent.keyboard(' ');
    await expect(otherInclude).not.toBeChecked();
    await expect(include).toBeChecked();
    await expect(other.getByRole('textbox', { name: m.correction_amount({}, options()) })).toHaveValue('+192');
    await expect(fixture.calls.filter((call) => call.method === 'POST')).toHaveLength(0);
  },
};

export const Saving: Story = {
  args: { scenario: 'saving' },
  play: async ({ canvasElement }) => {
    await editPages(canvasElement);
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('button', { name: m.correction_saving({}, options()) })).toBeDisabled();
    await expect(canvas.getByRole('button', { name: m.correction_reload({}, options()) })).toBeDisabled();
  },
};
export const DeliberateReload: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('region', { name: name('schema:numberOfPages') });
    const before = fixture.calls.filter((call) => call.method === 'GET').length;
    const reload = await enabled(canvas.getByRole('button', { name: m.correction_reload({}, options()) }));
    reload.focus();
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(fixture.calls.filter((call) => call.method === 'GET')).toHaveLength(before + 3));
    await waitFor(() => expect(canvas.getByRole('button', { name: m.correction_reload({}, options()) })).toHaveFocus());
    await expect(fixture.calls.filter((call) => call.method === 'POST')).toHaveLength(0);
  },
};

export const ObservedGlobal: Story = { args: { origin: 'global' } };
export const SelectedContext: Story = {
  args: { origin: 'selected' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByRole('alert')).toHaveTextContent(m.manga_origin_unsupported({}, options()));
    const choice = canvas.getByRole('link', { name: m.manga_origin_global({}, options()) });
    choice.focus();
    await expect(choice).toHaveFocus();
    await expect(canvas.queryByRole('button', { name: m.manga_publication({}, options()) })).toBeNull();
    await expect(canvas.queryByRole('textbox')).toBeNull();
  },
};
export const RetainedRealm: Story = { args: { origin: 'realm' } };
export const FreshGlobal: Story = { args: { origin: 'fresh' } };
