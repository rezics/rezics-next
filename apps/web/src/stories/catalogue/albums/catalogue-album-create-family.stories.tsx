import { inspectCreatedSubject } from '../../support/created-subject';
import { chooseSelectValue, expectSelectOptionAvailability } from '../../support/select-option';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { useMemo } from 'react';
import { pickText } from '@rezics/composition';
import { AlbumProfile } from '../../../features/catalogue/album-profile-view';
import { allowedCreateAuthority, type CreateAuthority } from '../../../features/catalogue/identity-intake';
import {
  albumFixture,
  albumId,
  artistId,
  genreId,
  roleId,
  seriesId,
  partId,
  type AlbumScenario,
} from '../../../kernel/fake/catalogue-album-profile';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime';
import { AppShell } from '../../../shell/shell';
import { PatternStory } from '../../page';

const longName = 'Harbour sessions — 港の演奏 — جلسات الميناء ' + 'CompleteAlbumName'.repeat(10);
const longDescription = 'The complete supplied description 説明 محفوظة كاملة. '.repeat(4);
const longAlias = 'Alternative album name 別名 اسم آخر ' + 'UnabridgedAlias'.repeat(12);
const citation = 'https://artist.example/releases/' + 'original-source-'.repeat(16) + '?language=ja#credits';
type Fixture = ReturnType<typeof albumFixture>;
const mounted = new WeakMap<HTMLElement, Fixture>();
type AdmissionGate = { reads: number; resolve?: (value: CreateAuthority) => void };
const admissionGates = new WeakMap<Fixture, AdmissionGate>();

function AlbumCreateFamily({
  scenario = 'ready',
  longMetadata = false,
  signedOut = false,
  pair = false,
  rtl = false,
  metadataFailure = false,
  missingDefinition = false,
  deferredAdmission = false,
}: {
  scenario?: AlbumScenario;
  longMetadata?: boolean;
  signedOut?: boolean;
  pair?: boolean;
  rtl?: boolean;
  metadataFailure?: boolean;
  missingDefinition?: boolean;
  deferredAdmission?: boolean;
}) {
  const locale = getLocale();
  const fixtures = useMemo(
    () =>
      [0, 1].map(() => {
        const fixture = albumFixture(scenario, locale);
        if (deferredAdmission) admissionGates.set(fixture, { reads: 0 });
        if (longMetadata) {
          for (const id of ['schema:contributor', 'wdt:P1932', 'schema:datePublished', 'schema:genre']) {
            const property = fixture.release.properties[id]!;
            property.labels = {
              [locale]: `${pickText(property.labels, locale).text} — ${'Full released name 名称 الاسم '.repeat(8).trim()}`,
            };
            property.descriptions = { [locale]: longDescription };
          }
        }
        return fixture;
      }),
    [scenario, locale, longMetadata, deferredAdmission],
  );
  const transports = useMemo(
    () =>
      fixtures.map((fixture) => {
        const gate = admissionGates.get(fixture);
        const { eligibility, ...baseTransport } = fixture.transport;
        void eligibility;
        return {
          ...baseTransport,
          load: async () => {
            if (fixture.calls.some((call) => call.method === 'POST')) {
              if (metadataFailure) return { ok: false as const, reason: 'unavailable' as const };
              if (missingDefinition) delete fixture.release.properties['schema:datePublished'];
            }
            return fixture.transport.load();
          },
          ...(gate
            ? {
                eligibility: async () => {
                  gate.reads++;
                  if (gate.reads === 2)
                    return new Promise<CreateAuthority>((resolve) => {
                      gate.resolve = resolve;
                    });
                  return allowedCreateAuthority;
                },
              }
            : {}),
        };
      }),
    [fixtures, metadataFailure, missingDefinition],
  );
  return (
    <PatternStory path="/catalogue/album" visitor={signedOut ? 'Signed Out' : 'Signed In'}>
      <AppShell>
        <div dir={rtl ? 'rtl' : undefined} className="min-w-0">
          {fixtures.slice(0, pair ? 2 : 1).map((fixture, index) => (
            <div
              key={index}
              ref={(node) => {
                if (node) mounted.set(node, fixture);
              }}
              data-album-create-example={index}
            >
              <AlbumProfile
                locale={locale}
                session={signedOut ? 'signed-out' : 'signed-in'}
                transport={transports[index]!}
                search={async (text) =>
                  [artistId, roleId, seriesId, partId, genreId].flatMap((id) => {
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
            </div>
          ))}
        </div>
      </AppShell>
    </PatternStory>
  );
}
const meta = {
  title: 'Catalogue/Albums/Album Creation Family',
  id: 'pages-catalogue-album-creation-family',
  component: AlbumCreateFamily,
  parameters: {
    layout: 'fullscreen',

    docs: {
      description: {
        component:
          'Describe a multilingual album, review the facts and recover a confirmed or interrupted creation using simulated responses.',
      },
    },
  },
} satisfies Meta<typeof AlbumCreateFamily>;
export default meta;
type Story = StoryObj<typeof meta>;
const fixtureFor = (element: HTMLElement) =>
  mounted.get(element.querySelector<HTMLElement>('[data-album-create-example]')!)!;
const name = (fixture: Fixture, id: string) =>
  id === 'schema:datePublished'
    ? m.album_release_date()
    : id === 'schema:genre'
      ? m.rw_works_genre()
      : id === 'schema:contributor'
        ? m.relation_credit_artist()
        : id === 'wdt:P1932'
          ? m.subject_credit_named()
          : pickText(fixture.release.properties[id]?.labels ?? {}, getLocale()).text;
const writes = (fixture: Fixture) => fixture.calls.filter((call) => call.method === 'POST');

async function add(element: HTMLElement, id: string) {
  const canvas = within(element);
  await chooseSelectValue(canvas.getByRole('combobox', { name: m.character_add_fact() }), id);
  await userEvent.click(canvas.getByRole('button', { name: m.correction_add() }));
  return within([...element.querySelectorAll<HTMLElement>('fieldset[id^="album-row-"]')].at(-1)!);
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
async function pasteField(field: HTMLElement, value: string) {
  await userEvent.click(field);
  await userEvent.paste(value);
  await expect(field).toHaveValue(value);
}

async function fill(element: HTMLElement, complete = false) {
  const canvas = within(element);
  const language = await canvas.findByRole('textbox', { name: m.catalogue_create_language() });
  const fixture = fixtureFor(element);
  await userEvent.clear(language);
  await userEvent.type(language, 'en');
  await pasteField(canvas.getByRole('textbox', { name: m.catalogue_create_label() }), longName);
  await userEvent.click(canvas.getByText(m.album_other_names()));
  await pasteField(canvas.getByRole('textbox', { name: m.catalogue_create_description() }), longDescription);
  await pasteField(canvas.getByRole('textbox', { name: m.catalogue_create_aliases() }), `${longAlias}\n港の別名`);
  const date = await add(element, 'schema:datePublished');
  await chooseSelectValue(date.getByRole('combobox', { name: m.correction_precision() }), '9');
  await userEvent.type(date.getByRole('textbox', { name: m.correction_year() }), '2024');
  await pasteField(date.getByRole('textbox', { name: m.relation_citation() }), citation);
  if (complete) {
    const external = await add(element, 'schema:sameAs');
    await pasteField(external.getByRole('textbox', { name: m.correction_url() }), citation);
    await expect(external.getByText(citation, { selector: 'p' })).toBeVisible();
    const credit = await add(element, 'schema:contributor');
    await userEvent.type(credit.getByRole('combobox', { name: name(fixture, 'schema:contributor') }), 'Harbour');
    await userEvent.click(
      await within(element.ownerDocument.body).findByRole('option', { name: /The Harbour Ensemble/ }),
    );
    await userEvent.click(credit.getByText(m.relation_credit_details()));
    await chooseSelectValue(credit.getByRole('combobox', { name: m.relation_qualifier() }), 'wdt:P1932');
    await userEvent.click(credit.getByRole('button', { name: m.relation_add_qualifier() }));
    await pasteField(credit.getByRole('textbox', { name: name(fixture, 'wdt:P1932') }), longAlias);
    await userEvent.type(credit.getByRole('combobox', { name: m.subject_credit_role() }), 'Performer');
    const popup = within(element.ownerDocument.body);
    await popup.findByRole('option', { name: /Performer/ });
    await expect(popup.queryByRole('option', { name: /The Harbour Ensemble/ })).toBeNull();
    await userEvent.keyboard('{ArrowDown}{Enter}');
    await pasteField(credit.getByRole('textbox', { name: m.relation_citation() }), citation);
    const relation = await add(element, 'wdt:P179');
    await userEvent.type(relation.getByRole('combobox', { name: name(fixture, 'wdt:P179') }), 'Harbour');
    await userEvent.click(await popup.findByRole('option', { name: /Harbour concerts/ }));
    const classification = await add(element, 'schema:genre');
    await userEvent.type(classification.getByRole('combobox', { name: name(fixture, 'schema:genre') }), 'Jazz');
    await userEvent.click(await popup.findByRole('option', { name: /Jazz/ }));
  }
  return canvas;
}

// Real browser line boxes and focus oracles; DOM-only mounted regression does not establish these facts.
async function geometry(canvasElement: HTMLElement) {
  const owner = canvasElement.querySelector<HTMLElement>('[data-album-create-example]')!;
  const element =
    owner.querySelector<HTMLElement>('form') ??
    within(owner).getByRole('region', { name: m.catalogue_create_created() });
  const document = element.ownerDocument;
  const touch = window.matchMedia('(width < 48rem), (pointer: coarse)').matches;
  for (const panel of element.querySelectorAll<HTMLElement>(
    'form, fieldset, h2, h3, [data-content-item-slot="preview"], code',
  )) {
    if (panel.matches('.sr-only') || !panel.checkVisibility()) continue;
    await expect(panel.scrollWidth).toBeLessThanOrEqual(panel.clientWidth + 1);
    await expect(panel.className).not.toMatch(/truncate|line-clamp/);
  }
  for (const control of element.querySelectorAll<HTMLElement>(
    'input:not([aria-hidden=true], [type=hidden]), textarea, select, button, a',
  )) {
    if (!control.checkVisibility()) continue;
    const target = control.closest('[data-slot="input-group"]') ?? control;
    const box = target.getBoundingClientRect();
    await expect(box.width).toBeGreaterThanOrEqual(touch ? 44 : 32);
    await expect(box.height).toBeGreaterThanOrEqual(touch ? 44 : 32);
    await expect(box.left).toBeGreaterThanOrEqual(-1);
    await expect(box.right).toBeLessThanOrEqual(document.documentElement.clientWidth + 1);
  }
  for (const text of element.querySelectorAll<HTMLElement>('label, h2, h3, code, button, a, p[dir="ltr"]')) {
    if (text.matches('.sr-only') || !text.checkVisibility()) continue;
    const box = text.getBoundingClientRect();
    const walker = document.createTreeWalker(text, 4);
    while (walker.nextNode()) {
      if (!walker.currentNode.textContent?.trim() || walker.currentNode.parentElement?.closest('.sr-only')) continue;
      const range = document.createRange();
      range.selectNodeContents(walker.currentNode);
      for (const line of range.getClientRects()) {
        await expect(line.left).toBeGreaterThanOrEqual(box.left - 1);
        await expect(line.right).toBeLessThanOrEqual(box.right + 1);
        await expect(line.bottom).toBeLessThanOrEqual(box.bottom + 1);
      }
    }
  }
  const target = [...element.querySelectorAll<HTMLElement>('input:not([type=hidden]), button, a')].find(
    (element) => element.checkVisibility() && !element.matches(':disabled'),
  )!;
  target.focus();
  await userEvent.tab();
  await userEvent.tab({ shift: true });
  await expect(target).toHaveFocus();
  await waitFor(() => {
    const style = document.defaultView!.getComputedStyle(target);
    expect((style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) > 0) || style.boxShadow !== 'none').toBe(
      true,
    );
  });
}

export const TermsCreditsAndFacts: Story = {
  args: { longMetadata: true },
  play: async ({ canvasElement }) => {
    await fill(canvasElement, true);
    const fixture = fixtureFor(canvasElement);
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('heading', { level: 2, name: m.catalogue_create_terms() })).toBeVisible();
    await expect(canvas.getByRole('heading', { level: 3, name: name(fixture, 'schema:contributor') })).toBeVisible();
    const field = canvas.getByRole('combobox', { name: m.character_add_fact() });
    await expectSelectOptionAvailability(field, 'schema:datePublished', false);
    await expectSelectOptionAvailability(field, 'schema:contributor', true);
    await geometry(canvasElement);
    await expect(writes(fixture)).toHaveLength(0);
  },
};

export const TermsCreditsAndFactsRTL: Story = {
  ...TermsCreditsAndFacts,
  args: { longMetadata: true, rtl: true },
};

export const IndependentLanguageRows: Story = {
  args: { pair: true },
  play: async ({ canvasElement }) => {
    await within(canvasElement).findAllByRole('textbox', { name: m.catalogue_create_language() });
    const [first, second] = [...canvasElement.querySelectorAll<HTMLElement>('[data-album-create-example]')];
    const a = within(first!);
    const b = within(second!);
    const initial = await a.findByRole('textbox', { name: m.catalogue_create_language() });
    const other = await b.findByRole('textbox', { name: m.catalogue_create_language() });
    await expect(initial.id).not.toBe(other.id);
    const addFact = a.getByRole('combobox', { name: m.character_add_fact() });
    await expect(addFact.id).not.toBe(b.getByRole('combobox', { name: m.character_add_fact() }).id);
    const addLanguage = a.getByRole('button', { name: m.catalogue_create_add_language() });
    await userEvent.click(addLanguage);
    await userEvent.click(addLanguage);
    const languages = a.getAllByRole('textbox', { name: m.catalogue_create_language() });
    const retained = languages[2]!;
    await userEvent.type(retained, 'ja');
    const remove = a.getAllByRole('button', { name: m.catalogue_create_remove_language() })[0]!;
    remove.focus();
    await userEvent.keyboard('{Enter}');
    await expect(retained).toHaveFocus();
    await expect(a.getAllByRole('textbox', { name: m.catalogue_create_language() })).toHaveLength(2);
    await userEvent.click(a.getByRole('button', { name: m.catalogue_create_remove_language() }));
    const confirmation = a.getByRole('group', {
      name: m.candidate_confirm_title({ action: m.catalogue_create_remove_language() }),
    });
    await expect(within(confirmation).getByRole('button', { name: m.candidate_cancel() })).toHaveFocus();
    await userEvent.click(within(confirmation).getByRole('button', { name: m.catalogue_create_remove_language() }));
    await expect(addLanguage).toHaveFocus();
    await expect(b.getAllByRole('textbox', { name: m.catalogue_create_language() })).toHaveLength(1);
    await expect(writes(mounted.get(first!)!)).toHaveLength(0);
    await expect(writes(mounted.get(second!)!)).toHaveLength(0);
  },
};
const failureStory = (scenario: AlbumScenario, message: () => string): Story => ({
  args: { scenario },
  play: async ({ canvasElement }) => {
    const canvas = await fill(canvasElement);
    await confirmAlbum(canvas);
    await expect(await canvas.findByText(message())).toBeVisible();
    await expect(canvas.getByRole('textbox', { name: m.catalogue_create_label() })).toBeDisabled();
    await expect(canvas.getByRole('button', { name: m.catalogue_create_review_new() })).toBeEnabled();
    await expect(writes(fixtureFor(canvasElement))).toHaveLength(1);
  },
});
export const Denied = failureStory('denied', () => m.catalogue_create_denied());
export const Conflict = failureStory('conflict', () => m.catalogue_create_conflict());
export const StaleMetadata: Story = {
  ...failureStory('stale-metadata', () => m.catalogue_create_invalid()),
  play: async ({ canvasElement }) => {
    const filled = await fill(canvasElement);
    await confirmAlbum(filled);
    await expect(await filled.findByText(m.catalogue_create_invalid())).toBeVisible();
    const canvas = within(canvasElement);
    await expect(await canvas.findByText(m.correction_stale())).toBeVisible();
    const anchor = canvasElement.querySelector<HTMLAnchorElement>('a[href^="#album-row-"]')!;
    await expect(canvasElement.ownerDocument.getElementById(anchor.hash.slice(1))).not.toBeNull();
    await userEvent.click(canvas.getByRole('button', { name: m.catalogue_create_review_new() }));
    await expect(canvas.getByRole('textbox', { name: m.catalogue_create_label() })).toBeEnabled();
  },
};
export const MissingDefinition: Story = {
  ...failureStory('invalid', () => m.catalogue_create_invalid()),
  args: { scenario: 'invalid', missingDefinition: true },
};
export const MetadataFailure: Story = {
  ...failureStory('invalid', () => m.catalogue_create_invalid()),
  args: { scenario: 'invalid', metadataFailure: true },
  play: async ({ canvasElement }) => {
    const canvas = await fill(canvasElement);
    await confirmAlbum(canvas);
    await expect(await canvas.findByText(m.album_missing())).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: m.catalogue_create_review_new() }));
    await expect(canvas.getByRole('textbox', { name: m.catalogue_create_label() })).toBeDisabled();
    await expect(canvas.getByRole('button', { name: m.correction_reload() })).toBeEnabled();
  },
};
export const UncertainExactReplay: Story = {
  args: { scenario: 'uncertain' },
  play: async ({ canvasElement }) => {
    const canvas = await fill(canvasElement, true);
    const fixture = fixtureFor(canvasElement);
    await confirmAlbum(canvas);
    await expect(await canvas.findByText(m.catalogue_create_uncertain())).toBeVisible();
    const retained = structuredClone(writes(fixture)[0]);
    await userEvent.click(canvas.getByRole('button', { name: m.catalogue_create_retry() }));
    await expect(await canvas.findByText(m.catalogue_create_created())).toBeVisible();
    await expect(writes(fixture)[1]).toEqual(retained);
    await expect(await inspectCreatedSubject(canvas)).toBe(albumId);
    await expect(canvas.getByRole('link', { name: m.catalogue_create_open() })).toHaveAttribute(
      'href',
      expect.stringContaining(`/${getLocale()}/subjects/${albumId}/`),
    );
    await geometry(canvasElement);
  },
};
export const CreatedReaderRecovery: Story = {
  args: { scenario: 'reader-unavailable' },
  play: async ({ canvasElement }) => {
    const canvas = await fill(canvasElement);
    const fixture = fixtureFor(canvasElement);
    await confirmAlbum(canvas);
    await expect(await canvas.findByText(m.catalogue_create_reader_unavailable())).toBeVisible();
    await expect(canvas.queryByRole('link', { name: m.catalogue_create_open() })).toBeNull();
    await expect(await inspectCreatedSubject(canvas)).toBe(albumId);
    fixture.setScenario('concealed');
    await userEvent.click(canvas.getByRole('button', { name: m.catalogue_retry_loading_result() }));
    await expect(await canvas.findByText(m.catalogue_create_concealed())).toBeVisible();
    fixture.setScenario('ready');
    await userEvent.click(canvas.getByRole('button', { name: m.catalogue_retry_loading_result() }));
    await expect(await canvas.findByRole('link', { name: m.catalogue_create_open() })).toHaveAttribute(
      'href',
      expect.stringContaining(`/subjects/${albumId}/`),
    );
    await expect(writes(fixture)).toHaveLength(1);
  },
};
export const EligibilityPending: Story = {
  args: { deferredAdmission: true },
  play: async ({ canvasElement }) => {
    const canvas = await fill(canvasElement);
    const fixture = fixtureFor(canvasElement);
    await expect(await canvas.findByText(m.identity_intake_authority_allowed())).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: m.album_create_review() }));
    await userEvent.click(canvas.getByRole('button', { name: m.album_create() }));
    await expect(await canvas.findByText(m.identity_intake_authority_reading(), { selector: 'p' })).toBeVisible();
    await expect(writes(fixture)).toHaveLength(0);
    await geometry(canvasElement);
  },
};
export const StaleReviewRecovery: Story = {
  args: { deferredAdmission: true },
  play: async ({ canvasElement }) => {
    const canvas = await fill(canvasElement);
    const fixture = fixtureFor(canvasElement);
    await expect(await canvas.findByText(m.identity_intake_authority_allowed())).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: m.album_create_review() }));
    await userEvent.click(canvas.getByRole('button', { name: m.album_create() }));
    await expect(await canvas.findByText(m.identity_intake_authority_reading(), { selector: 'p' })).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: m.character_create_back() }));
    const label = canvas.getByRole('textbox', { name: m.catalogue_create_label() });
    const revised = `${longName} revised`;
    await userEvent.clear(label);
    await userEvent.type(label, revised);
    const gate = admissionGates.get(fixture)!;
    await expect(gate.resolve).toBeDefined();
    gate.resolve!(allowedCreateAuthority);
    await expect(await canvas.findByText(m.catalogue_create_review_stale())).toBeVisible();
    await expect(label).toHaveValue(revised);
    await expect(writes(fixture)).toHaveLength(0);
    await userEvent.click(canvas.getByRole('button', { name: m.album_create_review() }));
    await expect(canvas.getByText(revised)).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: m.album_create() }));
    await expect(await canvas.findByText(m.catalogue_create_created())).toBeVisible();
    await expect(writes(fixture)).toHaveLength(1);
    await geometry(canvasElement);
  },
};
export const ReleasedTypeAbsent: Story = { args: { scenario: 'empty' } };
export const DefinitionsUnavailable: Story = { args: { scenario: 'unavailable' } };
export const SignedOut: Story = { args: { signedOut: true } };

export const CreatedExactReferenceRTL: Story = {
  ...UncertainExactReplay,
  args: { scenario: 'uncertain', rtl: true },
};

export const InitialFieldRemovalAndMultiplicity: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await fill(canvasElement);
    const fixture = fixtureFor(canvasElement);
    const date = canvas.getByRole('group', { name: name(fixture, 'schema:datePublished') });
    await userEvent.click(within(date).getByRole('button', { name: m.recipe_remove_field() }));
    const confirmation = within(date).getByRole('group', {
      name: m.candidate_confirm_title({ action: m.recipe_remove_field() }),
    });
    await expect(within(confirmation).getByRole('button', { name: m.candidate_cancel() })).toHaveFocus();
    await userEvent.click(within(confirmation).getByRole('button', { name: m.recipe_remove_field() }));
    await expect(date).not.toBeInTheDocument();
    const choices = canvas.getByRole('combobox', { name: m.character_add_fact() });
    await expectSelectOptionAvailability(choices, 'schema:datePublished', true);
    await add(canvasElement, 'schema:contributor');
    await add(canvasElement, 'schema:contributor');
    const credits = canvas.getAllByRole('group', { name: name(fixture, 'schema:contributor') });
    await expect(credits).toHaveLength(2);
    await userEvent.click(within(credits[0]!).getByRole('button', { name: m.recipe_remove_field() }));
    await expect(credits[1]).toBeInTheDocument();
    await expect(writes(fixture)).toHaveLength(0);
  },
};
export const InvalidTermsAnchors: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('textbox', { name: m.catalogue_create_label() });
    await confirmAlbum(canvas);
    await expect(await canvas.findByText(m.catalogue_create_invalid())).toBeVisible();
    const title = canvas.getByRole('textbox', { name: m.catalogue_create_label() });
    const links = canvasElement.querySelectorAll<HTMLAnchorElement>(`a[href="#${title.id}"]`);
    await expect(links).toHaveLength(1);
    const link = links[0]!;
    await expect(link).toBeVisible();
    link.focus();
    await userEvent.keyboard('{Enter}');
    await expect(title).toHaveFocus();
    await expect(title).toHaveAttribute('aria-invalid', 'true');
    await expect(title).toHaveAccessibleDescription();
    const box = title.getBoundingClientRect();
    await expect(title.ownerDocument.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2)).toBe(title);
    await userEvent.type(title, 'Harbour Sessions');
    await expect(title).not.toHaveAttribute('aria-invalid', 'true');
    await expect(writes(fixtureFor(canvasElement))).toHaveLength(0);
  },
};
export const ReviewNewAttempt: Story = {
  args: { scenario: 'denied' },
  play: async ({ canvasElement }) => {
    const canvas = await fill(canvasElement);
    const fixture = fixtureFor(canvasElement);
    await confirmAlbum(canvas);
    await expect(await canvas.findByText(m.catalogue_create_denied())).toBeVisible();
    const first = structuredClone(writes(fixture)[0]!);
    await userEvent.click(canvas.getByRole('button', { name: m.catalogue_create_review_new() }));
    await expect(canvas.getByRole('textbox', { name: m.catalogue_create_label() })).toHaveValue(longName);
    await expect(writes(fixture)).toHaveLength(1);
    fixture.setScenario('ready');
    await confirmAlbum(canvas);
    await expect(await canvas.findByText(m.catalogue_create_created())).toBeVisible();
    await expect(writes(fixture)[1]!.key).not.toBe(first.key);
  },
};
