import { visitedPageName } from '../../support/visited-page-name';
import { inspectCorrectionIdentity } from '../../support/correction-identity';
import { chooseSelectValue } from '../../support/select-option';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import { useMemo } from 'react';
import { createKernelClient } from '@rezics/client';
import { pickText } from '@rezics/composition';
import { CatalogueCreatePage } from '../../../features/catalogue/create-subject-layout';
import { allowedCreateAuthority } from '../../../features/catalogue/identity-intake';
import { AlbumProfile } from '../../../features/catalogue/album-profile-view';
import { MusicAlbumOverview } from '../../../features/catalogue/music-reader-view';
import { readAlbumEditions, type AlbumEditionRead } from '../../../features/catalogue/music-reader';
import {
  albumFixture,
  albumId,
  artistId,
  genreId,
  pianistId,
  pianoId,
  roleId,
  seriesId,
  partId,
  type AlbumScenario,
} from '../../../kernel/fake/catalogue-album-profile';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime';
import { AppShell } from '../../../shell/shell';
import { PatternStory } from '../../page';
import definitions from '../../../kernel/recorded/definitions-release.json';
import {
  createObserver,
  recoverLanguageRow,
  retryLanguageRecovery,
  type ObserveCreate,
} from '../catalogue-language-row-recovery';

function AlbumStory({
  scenario = 'ready',
  correction = false,
  signedOut = false,
  longIdentity = false,
  onCreate,
}: {
  scenario?: AlbumScenario;
  correction?: boolean;
  signedOut?: boolean;
  longIdentity?: boolean;
  onCreate?: ObserveCreate;
}) {
  const locale = getLocale();
  const fixture = useMemo(() => {
    const value = albumFixture(scenario, locale);
    if (longIdentity) {
      value.publicRead.subject.labels = {
        en: 'Harbour sessions — the complete album work with an exceptionally long title ' + 'Harbour'.repeat(24),
        ar: 'جلسات الميناء باسم طويل ومراجع كاملة',
      };
      value.publicRead.subject.descriptions = {
        en: 'A complete illustrative album description. '.repeat(8),
        fr: 'Description conservée sans nom français.',
      };
      value.publicRead.subject.aliases = {
        en: ['The full alternative album name ' + 'Sessions'.repeat(24)],
        ja: ['港の演奏の別名'],
      };
      value.release.types['schema:MusicAlbum']!.labels = {
        en: 'A long released album kind label ' + 'Catalogue'.repeat(24),
      };
    }
    return value;
  }, [scenario, locale, longIdentity]);
  const transport = useMemo(
    () => ({
      ...fixture.transport,
      ...(correction ? { load: fixture.loadCorrection } : { eligibility: async () => allowedCreateAuthority }),
      create: async (command: Parameters<typeof fixture.transport.create>[0]) => {
        const result = await fixture.transport.create(command);
        onCreate?.(structuredClone(fixture.calls));
        return result;
      },
    }),
    [fixture, correction, onCreate],
  );
  return (
    <PatternStory
      path={correction ? `/subjects/${albumId}/harbour-sessions/album` : '/catalogue/album'}
      visitor={signedOut ? 'Signed Out' : 'Signed In'}
    >
      <AppShell>
        <CatalogueCreatePage locale={locale} contextual={correction}>
          <AlbumProfile
            {...(correction ? { id: albumId } : {})}
            locale={locale}
            session={signedOut ? 'signed-out' : 'signed-in'}
            transport={transport}
            editors={fixture.editors}
            search={async (text) =>
              [artistId, roleId, seriesId, partId, genreId, pianistId, pianoId].flatMap((id) => {
                const related = fixture.publicRead.related[id]!;
                const title = pickText(related.labels, locale).text;
                return title.toLowerCase().includes(text.toLowerCase())
                  ? [
                      {
                        id,
                        title,
                        types: [related.type!],
                        typeLabel: pickText(fixture.release.types[related.type!]?.labels ?? {}, locale).text,
                        cover: null,
                      },
                    ]
                  : [];
              })
            }
          />
        </CatalogueCreatePage>
      </AppShell>
    </PatternStory>
  );
}

const meta = {
  title: 'Catalogue/Albums/Released Album Catalogue Editor',
  id: 'pages-catalogue-released-album-catalogue-editor',
  component: AlbumStory,
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'Record a live album, check both artist credits and their roles, and follow a simulated creation or correction. The fixtures use local responses and the active catalogue definitions.',
      },
    },
  },
} satisfies Meta<typeof AlbumStory>;
export default meta;
type Story = StoryObj<typeof meta>;
const fieldName = (id: string) =>
  id === 'schema:contributor'
    ? m.relation_credit_artist()
    : id === 'wdt:P1932'
      ? m.subject_credit_named()
      : pickText(definitions.release.properties[id as keyof typeof definitions.release.properties].labels, getLocale())
          .text;

async function fill(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await userEvent.type(await canvas.findByRole('textbox', { name: m.catalogue_create_label() }), 'Harbour sessions');
  await userEvent.click(canvas.getByRole('button', { name: m.album_release_date() }));
  const date = within(canvas.getByRole('group', { name: m.album_release_date() }));
  await chooseSelectValue(date.getByRole('combobox', { name: m.correction_precision() }), '9');
  await userEvent.type(date.getByRole('textbox', { name: m.correction_year() }), '2024');
  await userEvent.type(date.getByRole('textbox', { name: m.relation_citation() }), 'https://artist.example/harbour');
  return canvas;
}
async function confirmAlbum(canvas: ReturnType<typeof within>) {
  if (canvas.queryByRole('button', { name: m.catalogue_create_retry() })) {
    await userEvent.click(canvas.getByRole('button', { name: m.catalogue_create_retry() }));
    return;
  }
  if (canvas.queryByRole('button', { name: m.album_create() })) {
    await userEvent.click(canvas.getByRole('button', { name: m.album_create() }));
    return;
  }
  await userEvent.click(canvas.getByRole('button', { name: m.album_create_review() }));
  if (canvas.queryByRole('button', { name: m.album_create() }))
    await userEvent.click(canvas.getByRole('button', { name: m.album_create() }));
}
async function create(canvasElement: HTMLElement) {
  const canvas = await fill(canvasElement);
  await confirmAlbum(canvas);
  return canvas;
}
const failure = (scenario: AlbumScenario, text: () => string): Story => ({
  args: { scenario },
  play: async ({ canvasElement }) => {
    const canvas = await create(canvasElement);
    await expect(await canvas.findByText(text())).toBeVisible();
  },
});

export const Ready: Story = {};
export const LanguageRowRecovery: Story = {
  args: { scenario: 'uncertain', onCreate: createObserver() },
  parameters: {
    docs: {
      description: {
        story:
          'Add a second name, remove an accidental blank language and retry the same reviewed album after an interrupted response.',
      },
    },
  },
  play: async ({ canvasElement, args }) => {
    const canvas = await fill(canvasElement);
    const document = canvasElement.ownerDocument;
    const form = canvas.getByRole('textbox', { name: m.catalogue_create_label() }).closest('form')!;
    // Inspect native target and rendered text geometry, independently of the caller's classes.
    const phoneControls = async (region: HTMLElement) => {
      const bounds = region.getBoundingClientRect();
      await expect(region.scrollWidth).toBeLessThanOrEqual(region.clientWidth + 1);
      for (const target of region.querySelectorAll<HTMLElement>(
        'input:not([type="hidden"]), textarea, select, button[data-slot="button"], a',
      )) {
        if (target.closest('[aria-hidden="true"]') || !target.checkVisibility()) continue;
        // A compound combobox has a single painted touch target, including its padding.
        const control = target.matches('[data-slot="input-group-control"][role="combobox"]')
          ? (target.closest('[data-slot="input-group"]') ?? target)
          : target;
        const rect = control.getBoundingClientRect();
        const parent = control.parentElement!.getBoundingClientRect();
        if (document.defaultView!.matchMedia('(max-width: 767px), (pointer: coarse)').matches) {
          await expect(rect.height, target.outerHTML.slice(0, 130)).toBeGreaterThanOrEqual(44);
          await expect(rect.width).toBeGreaterThanOrEqual(44);
        }
        await expect(rect.left).toBeGreaterThanOrEqual(Math.max(bounds.left, parent.left) - 1);
        await expect(rect.right).toBeLessThanOrEqual(Math.min(bounds.right, parent.right) + 1);
      }
      for (const label of region.querySelectorAll<HTMLElement>('[data-slot="field-label"], button, a')) {
        if (label.matches('.sr-only') || !label.checkVisibility()) continue;
        const box = label.getBoundingClientRect();
        const walker = document.createTreeWalker(label, 4 /* SHOW_TEXT */);
        while (walker.nextNode()) {
          if (!walker.currentNode.textContent?.trim() || walker.currentNode.parentElement?.closest('.sr-only'))
            continue;
          const range = document.createRange();
          range.selectNodeContents(walker.currentNode);
          for (const line of range.getClientRects()) {
            await expect(line.left).toBeGreaterThanOrEqual(box.left - 1);
            await expect(line.right).toBeLessThanOrEqual(box.right + 1);
            await expect(line.top).toBeGreaterThanOrEqual(box.top - 1);
            await expect(line.bottom).toBeLessThanOrEqual(box.bottom + 1);
          }
        }
      }
    };
    await phoneControls(form);
    await chooseSelectValue(canvas.getByRole('combobox', { name: m.character_add_fact() }), 'schema:contributor');
    await userEvent.click(canvas.getByRole('button', { name: m.correction_add() }));
    const artist = within(canvas.getByRole('group', { name: fieldName('schema:contributor') }));
    await userEvent.type(artist.getByRole('combobox', { name: fieldName('schema:contributor') }), 'Harbour');
    await userEvent.click(
      await within(canvasElement.ownerDocument.body).findByRole('option', { name: /The Harbour Ensemble/ }),
    );
    await userEvent.type(
      artist.getByRole('textbox', { name: m.relation_citation() }),
      'https://artist.example/harbour',
    );
    await userEvent.click(artist.getByText(m.relation_credit_details()));
    await chooseSelectValue(artist.getByRole('combobox', { name: m.relation_qualifier() }), 'wdt:P1932');
    await userEvent.click(artist.getByRole('button', { name: m.relation_add_qualifier() }));
    const creditedAs = artist.getByRole('textbox', { name: fieldName('wdt:P1932') });
    await userEvent.type(creditedAs, 'The Harbour Ensemble');
    await userEvent.type(artist.getByRole('combobox', { name: m.subject_credit_role() }), 'Performer');
    await userEvent.click(await within(document.body).findByRole('option', { name: /Performer/ }));
    await phoneControls(form);
    const removeCredit = artist.getByRole('button', { name: `${m.relation_remove()}: ${fieldName('wdt:P1932')}` });
    // On a phone removal wraps below its input instead of squeezing the value into the remaining width.
    await expect(removeCredit.getBoundingClientRect().top).toBeGreaterThanOrEqual(
      creditedAs.getBoundingClientRect().bottom,
    );
    await userEvent.click(removeCredit);
    await userEvent.click(artist.getByRole('button', { name: `${m.relation_remove()}: ${fieldName('wdt:P1932')}` }));
    const removeRole = artist.getByRole('button', { name: `${m.relation_remove()}: ${m.subject_credit_role()}` });
    await userEvent.click(removeRole);
    await userEvent.click(artist.getByRole('button', { name: `${m.relation_remove()}: ${m.subject_credit_role()}` }));
    await expect(artist.queryByRole('textbox', { name: fieldName('wdt:P1932') })).toBeNull();
    await expect(artist.getByRole('combobox', { name: m.subject_credit_role() })).toHaveValue('');
    const observed = args.onCreate as ReturnType<typeof createObserver>;
    const terms = await recoverLanguageRow(
      canvasElement,
      m.album_create_review(),
      observed,
      'Harbour sessions',
      '港の演奏',
    );
    await phoneControls(form);
    await userEvent.click(canvas.getByRole('button', { name: m.album_create_review() }));
    await retryLanguageRecovery(canvasElement, m.album_create(), m.catalogue_create_retry(), observed, {
      type: 'schema:MusicAlbum',
      ...terms,
      statements: {
        'schema:datePublished': [
          {
            property: { id: 'schema:datePublished' },
            value: {
              type: 'value',
              content: {
                time: '+2024-00-00T00:00:00Z',
                precision: 9,
                calendarmodel: 'http://www.wikidata.org/entity/Q1985727',
              },
            },
            qualifiers: [],
            references: [
              {
                parts: [
                  {
                    property: { id: 'schema:url' },
                    value: { type: 'value', content: 'https://artist.example/harbour' },
                  },
                ],
              },
            ],
            rank: 'normal',
          },
        ],
        'schema:contributor': [
          {
            property: { id: 'schema:contributor' },
            value: { type: 'value', content: artistId },
            qualifiers: [],
            references: [
              {
                parts: [
                  {
                    property: { id: 'schema:url' },
                    value: { type: 'value', content: 'https://artist.example/harbour' },
                  },
                ],
              },
            ],
            rank: 'normal',
          },
        ],
      },
    });
    await expect(await canvas.findByText(m.catalogue_create_created())).toBeVisible();
    const reader = canvas.getByRole('link', { name: m.catalogue_create_open() });
    await expect(reader).toHaveAttribute('href', expect.stringContaining(`/${getLocale()}/subjects/${albumId}/`));
    await phoneControls(reader.closest('section')!);
  },
};
export const Loading: Story = { args: { scenario: 'loading' } };
export const Empty: Story = { args: { scenario: 'empty' } };
export const SignedOut: Story = { args: { signedOut: true } };
export const Unavailable: Story = { args: { scenario: 'unavailable' } };
export const Concealed: Story = { args: { correction: true, scenario: 'concealed' } };
export const Correction: Story = { args: { correction: true } };
export const Denied = failure('denied', () => m.catalogue_create_denied());
export const Invalid = failure('invalid', () => m.catalogue_create_invalid());
export const CheckReleaseDate: Story = {
  name: 'Correct a release day before creating',
  play: async ({ canvasElement }) => {
    const canvas = await fill(canvasElement);
    await chooseSelectValue(canvas.getByRole('combobox', { name: m.correction_precision() }), '11');
    await userEvent.type(canvas.getByRole('spinbutton', { name: m.correction_month() }), '2');
    const day = canvas.getByRole('spinbutton', { name: m.correction_day() });
    await userEvent.type(day, '30');
    await userEvent.click(canvas.getByRole('button', { name: m.album_create_review() }));
    const error = within(await canvas.findByRole('alert'));
    await userEvent.click(error.getByRole('link', { name: m.album_release_date() }));
    await expect(day).toHaveFocus();
    await expect(day).toHaveValue(30);
    await expect(day).toHaveAttribute('aria-invalid', 'true');
    await expect(day).toHaveAccessibleDescription();
  },
};
export const Conflict = failure('conflict', () => m.catalogue_create_conflict());
export const StaleMetadata = failure('stale-metadata', () => m.catalogue_create_invalid());
export const ReaderUnavailable = failure('reader-unavailable', () => m.catalogue_create_reader_unavailable());
async function albumCredits(canvasElement: HTMLElement) {
  const canvas = await fill(canvasElement);
  const popup = within(canvasElement.ownerDocument.body);
  for (const [index, name, role] of [
    [0, 'The Harbour Ensemble', 'Performer'],
    [1, 'Mae Shore', 'Pianist'],
  ] as const) {
    await userEvent.click(canvas.getByRole('button', { name: m.relation_credit_artist() }));
    const artist = within(canvas.getAllByRole('group', { name: m.relation_credit_artist() })[index]!);
    await userEvent.type(artist.getByRole('combobox', { name: m.relation_credit_artist() }), name);
    await userEvent.click(await popup.findByRole('option', { name: new RegExp(name) }));
    await userEvent.type(artist.getByRole('combobox', { name: m.subject_credit_role() }), role);
    await userEvent.click(await popup.findByRole('option', { name: new RegExp(role) }));
  }
  await userEvent.click(canvas.getByRole('button', { name: m.rw_works_genre() }));
  await userEvent.type(canvas.getByRole('combobox', { name: m.rw_works_genre() }), 'Jazz');
  await userEvent.click(await popup.findByRole('option', { name: /Jazz/ }));
  await userEvent.click(canvas.getByRole('button', { name: m.album_create_review() }));
  const review = within(canvas.getByRole('region', { name: m.album_create_review_title() }));
  for (const label of ['The Harbour Ensemble', 'Performer', 'Mae Shore', 'Pianist', 'Jazz']) {
    await expect(review.getByText(label)).toBeVisible();
  }
  return canvas;
}

export const CheckCredits: Story = {
  name: 'Check the live album credits',
  play: async ({ canvasElement }) => {
    await albumCredits(canvasElement);
  },
};
export const Created: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await albumCredits(canvasElement);
    await confirmAlbum(canvas);
    await expect(await canvas.findByText(m.catalogue_create_created())).toBeVisible();
    await expect(canvas.getByRole('link', { name: m.catalogue_create_open() })).toHaveAttribute(
      'href',
      `/en/subjects/${albumId}/harbour-sessions`.replace('/en/', `/${getLocale()}/`),
    );
  },
};
export const Retry: Story = {
  args: { scenario: 'uncertain' },
  play: async ({ canvasElement }) => {
    const canvas = await create(canvasElement);
    await expect(await canvas.findByText(m.catalogue_create_uncertain())).toBeVisible();
    await expect(canvas.getByRole('textbox', { name: m.catalogue_create_label() })).toBeDisabled();
    await userEvent.click(canvas.getByRole('button', { name: m.catalogue_create_retry() }));
    await expect(await canvas.findByText(m.catalogue_create_created())).toBeVisible();
  },
};
export const Proposed: Story = {
  args: { correction: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const field = within(await canvas.findByRole('region', { name: fieldName('schema:datePublished') }));
    await userEvent.click(field.getByRole('button', { name: m.facts_edit_field() }));
    const year = field.getByRole('textbox', { name: m.correction_year() });
    await userEvent.clear(year);
    await userEvent.type(year, '2025');
    const menu = canvas.getByText(m.thread_inspect_sections(), { selector: 'summary' });
    await userEvent.click(menu);
    const sections = within(
      canvas.getByRole('navigation', { name: m.thread_inspect_sections_for({ title: 'Harbour sessions' }) }),
    );
    sections.getByRole('button', { name: m.album_credits_parts() }).focus();
    await userEvent.keyboard('{Enter}');
    await expect(canvas.getByRole('heading', { name: m.album_credits_parts() })).toHaveFocus();
    await userEvent.click(menu);
    await userEvent.click(sections.getByRole('button', { name: m.album_facts() }));
    await expect(canvas.getByRole('heading', { name: m.album_facts() })).toHaveFocus();
    await expect(year).toHaveValue('2025');
    await expect(canvas.getByRole('button', { name: m.facts_submit() })).toBeDisabled();
    await userEvent.click(field.getByRole('button', { name: m.facts_review_title() }));
    await expect(canvas.getByRole('region', { name: m.facts_review_title() })).toHaveFocus();
    const comparison = within(canvas.getByRole('region', { name: m.facts_review_title() }));
    await userEvent.click(comparison.getByRole('button', { name: m.facts_review_open_field() }));
    await expect(field.getByText(m.facts_private(), { exact: false, selector: '[data-fact-holder]' })).toHaveFocus();
    await expect(canvas.getByRole('button', { name: m.facts_submit() })).toBeDisabled();
    await userEvent.click(canvas.getByRole('button', { name: m.facts_review() }));
    const submit = canvas.getByRole('button', { name: m.facts_submit() });
    await expect(submit).toBeEnabled();
    await userEvent.click(submit);
    await expect(await field.findByText(m.correction_proposed())).toBeVisible();
    await expect(field.getByText(m.candidate_actions_unavailable())).toBeVisible();
    await expect(field.queryByRole('link', { name: m.correction_review() })).toBeNull();
  },
};
export const CreditCorrection: Story = {
  name: 'Review a credit correction',
  args: { correction: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await chooseSelectValue(await canvas.findByRole('combobox', { name: m.relation_property() }), 'schema:contributor');
    await userEvent.click(canvas.getByRole('button', { name: m.relation_edit_existing() }));
    const position = canvas.getByRole('textbox', { name: fieldName('schema:position') });
    await userEvent.clear(position);
    await userEvent.type(position, '2');
    await expect(position).toHaveValue('2');
    await userEvent.click(canvas.getByRole('button', { name: m.relation_propose() }));
    const review = await canvas.findByRole('group', {
      name: m.candidate_confirm_title({ action: m.relation_propose() }),
    });
    await expect(review).toHaveTextContent('2');
    await expect(within(review).getByRole('button', { name: m.relation_propose() })).toBeEnabled();
  },
};

// UNRUN: correction-only states extend the default production page, without claiming native evidence.
export const CorrectionLongIdentity: Story = {
  args: { correction: true, longIdentity: true },
  play: ({ canvasElement }) => inspectCorrectionIdentity(canvasElement, albumId, 'schema:MusicAlbum'),
};
export const CorrectionSignedOut: Story = { args: { correction: true, signedOut: true } };
export const CorrectionLoading: Story = { args: { correction: true, scenario: 'loading' } };
export const CorrectionUnavailable: Story = { args: { correction: true, scenario: 'unavailable' } };
async function correctionFailure(canvasElement: HTMLElement, message: string) {
  const canvas = within(canvasElement);
  const field = within(await canvas.findByRole('region', { name: fieldName('schema:datePublished') }));
  await userEvent.click(field.getByRole('button', { name: m.facts_edit_field() }));
  const year = field.getByRole('textbox', { name: m.correction_year() });
  await userEvent.clear(year);
  await userEvent.type(year, '2025');
  await userEvent.click(canvas.getByRole('button', { name: m.facts_review() }));
  await userEvent.click(canvas.getByRole('button', { name: m.facts_submit() }));
  await expect(await field.findByText(message)).toBeVisible();
  await expect(year).toHaveValue('2025');
}
export const CorrectionDenied: Story = {
  args: { correction: true, scenario: 'denied' },
  play: ({ canvasElement }) => correctionFailure(canvasElement, m.correction_denied()),
};
export const CorrectionUncertain: Story = {
  args: { correction: true, scenario: 'uncertain' },
  play: ({ canvasElement }) => correctionFailure(canvasElement, m.facts_uncertain()),
};

function AlbumEditionStory({ sparseRetry = false }: { sparseRetry?: boolean }) {
  const locale = getLocale();
  const fixture = useMemo(() => {
    const album = albumFixture('ready', locale);
    const firstCursor = 'opaque:editions/+?港';
    const lastCursor = 'opaque:editions/last+?港';
    let failed = false;
    const row = (suffix: string, label: string): Extract<AlbumEditionRead, { ok: true }>['rows'][number] => ({
      subject: `00000000-0000-4000-8000-00000000e1${suffix}`,
      statement: `00000000-0000-4000-8000-00000000e2${suffix}`,
      property: 'schema:releaseOf',
      type: 'schema:MusicRelease',
      label,
      summary: {
        id: `00000000-0000-4000-8000-00000000e1${suffix}`,
        type: 'schema:MusicRelease',
        types: ['schema:MusicRelease'],
        label: { language: 'en', value: label },
        creativeWork: true,
        cover: null,
      },
    });
    // Declared native examples use the generated client and the production window reader.
    const client = createKernelClient('https://album-editions.example', {
      fetch: (async (input) => {
        const url = new URL(input instanceof Request ? input.url : String(input));
        if (url.pathname === `/v1/subjects/${albumId}`) return Response.json(album.publicRead);
        if (url.pathname !== `/v1/subjects/${albumId}/links`) throw new Error('Unexpected album example request');
        const cursor = url.searchParams.get('cursor');
        if (sparseRetry && cursor === firstCursor && !failed) {
          failed = true;
          return Response.json({}, { status: 503 });
        }
        return Response.json({
          links: !cursor
            ? [row('01', 'Z vinyl'), row('02', 'A CD')]
            : sparseRetry && cursor === firstCursor
              ? []
              : [row('03', 'Digital edition')],
          next: !cursor ? firstCursor : sparseRetry && cursor === firstCursor ? lastCursor : null,
          freshness: { caught_up: !!cursor && (!sparseRetry || cursor === lastCursor) },
        });
      }) as typeof fetch,
    });
    return {
      ...album,
      read: (address: Parameters<typeof readAlbumEditions>[2]) =>
        readAlbumEditions(client, { ...album.release, digest: album.publicRead.subject.release }, address, locale),
    };
  }, [locale, sparseRetry]);
  return (
    <PatternStory path={`/subjects/${albumId}/harbour-sessions`} visitor="Signed Out">
      <AppShell>
        <div className="mx-auto w-full max-w-5xl space-y-6 p-4 sm:p-8">
          <h1 className="text-3xl font-semibold">Harbour sessions</h1>
          <MusicAlbumOverview
            source={fixture}
            locale={locale}
            public={fixture.publicRead}
            release={fixture.release}
            transport={fixture.read}
          />
        </div>
      </AppShell>
    </PatternStory>
  );
}

function editionWindowStory(sparseRetry = false): Story {
  return {
    render: () => <AlbumEditionStory sparseRetry={sparseRetry} />,
    play: async ({ canvasElement }) => {
      const canvas = within(canvasElement);
      await canvas.findByRole('link', { name: 'Z vinyl' });
      const section = canvasElement.querySelector<HTMLElement>('[data-slot="music-album-editions"]')!;
      const editions = within(section);
      const facts = canvasElement.querySelector('[data-slot="profile-group-credits"]');
      await expect(facts?.textContent).toContain('The Harbour Ensemble');
      await expect(Array.from(section.querySelectorAll('a'), (link) => link.textContent)).toEqual(['Z vinyl', 'A CD']);
      const next = editions.getByRole('button', { name: visitedPageName('next') });
      next.focus();
      await userEvent.keyboard('{Enter}');
      if (sparseRetry) {
        await editions.findByText(m.album_tracks_unavailable());
        await expect(editions.getByText(m.music_context_last_good())).toBeVisible();
        await expect(editions.getByRole('link', { name: 'Z vinyl' })).toBeVisible();
        const retry = editions.getByRole('button', { name: m.music_context_retry_page() });
        retry.focus();
        await userEvent.keyboard('{Enter}');
        await editions.findByText(m.music_context_empty_page());
        await expect(editions.getByText(m.work_parts_pending())).toBeVisible();
        const third = editions.getByRole('button', { name: visitedPageName(3) });
        third.focus();
        await userEvent.keyboard('{Enter}');
      }
      const destination = await editions.findByRole('link', { name: 'Digital edition' });
      await expect(destination).not.toHaveAttribute('target');
      await expect(editions.getByText(m.album_tracks_current())).toBeVisible();
      await expect(editions.queryByRole('button', { name: visitedPageName('next') })).toBeNull();
      await expect(section.querySelector('h2, h3')).toHaveFocus();
      const previous = editions.getByRole('button', { name: visitedPageName('previous') });
      previous.focus();
      await userEvent.keyboard('{Enter}');
      if (sparseRetry) {
        await editions.findByText(m.music_context_empty_page());
        editions.getByRole('button', { name: visitedPageName(1) }).focus();
        await userEvent.keyboard('{Enter}');
      }
      await editions.findByRole('link', { name: 'Z vinyl' });
      await expect(editions.queryByRole('button', { name: visitedPageName('previous') })).toBeNull();
      await expect(section.querySelector('h2, h3')).toHaveFocus();
      await expect(canvasElement.querySelector('[data-slot="profile-group-credits"]')).toBe(facts);
      const compact = canvasElement.ownerDocument.defaultView?.matchMedia('(max-width: 639px)').matches;
      for (const control of section.querySelectorAll<HTMLElement>('button, a')) {
        const box = control.getBoundingClientRect();
        await expect(box.width).toBeGreaterThanOrEqual(44);
        await expect(box.height).toBeGreaterThanOrEqual(compact ? 44 : 32);
      }
      const main = canvas.getByRole('main');
      await expect(main.scrollWidth).toBeLessThanOrEqual(main.clientWidth + 1);
    },
  };
}

export const Editions = editionWindowStory();
export const EditionsSparseRetry = editionWindowStory(true);
