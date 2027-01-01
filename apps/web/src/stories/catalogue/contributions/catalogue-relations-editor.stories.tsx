import { chooseSelectOptionByName, expectSelectValue } from '../../support/select-option';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useMemo, useState } from 'react';
import { expect, fn, mocked, userEvent, within } from 'storybook/test';
import type { SubjectRead } from '@rezics/client';
import { PAGE_GLOBAL_CONTEXT, pickText, planReads, platformRegistry } from '@rezics/composition';
import { RelationEditor } from '../../../features/catalogue/relation-editor';
import {
  relationActor,
  relationFixture,
  relationProperty,
  relationRole,
  type RelationScenario,
} from '../../../kernel/fake/catalogue-relations';
import { peopleReadingFixture } from '../../../kernel/fake/people-reading';
import { consentFixture, penNameOwner } from '../../../kernel/fake/statement-consent';
import { PatternStory } from '../../page';
import { AppShell } from '../../../shell/shell';
import { RelationSubject } from '../../../features/catalogue/relation-visit';
import { subjectHref } from '../../../subject/subject-href';
import { subjectPageMessages } from '../../../features/pages/route-support';
import { SubjectPage, type SubjectPageData } from '../../../features/pages/subject';
import { getLocale } from '../../../paraglide/runtime.js';
import { m } from '../../../paraglide/messages.js';
import recording from '../../../kernel/recorded/subject-page.json';

function relationIdentity(fixture: ReturnType<typeof relationFixture>, locale: string) {
  const title = pickText(fixture.publicRead.subject.labels, locale);
  const href = subjectHref({ id: fixture.id, label: title.text }, locale).href;
  return { title, href };
}

type RelationStoryProps = {
  scenario?: RelationScenario;
  onPublicRead?: (read: SubjectRead) => void;
};

function RelationStory(props: RelationStoryProps) {
  const locale = getLocale();
  return <RelationExample key={`${locale}:${props.scenario ?? 'ready'}`} {...props} locale={locale} />;
}

function RelationExample({ scenario = 'ready', onPublicRead, locale }: RelationStoryProps & { locale: string }) {
  const fixture = useMemo(
    () =>
      relationFixture(
        scenario,
        locale,
        scenario === 'consent' ? peopleReadingFixture('sparse').profiles.person : undefined,
      ),
    [scenario, locale],
  );
  const [reader, setReader] = useState<SubjectPageData>();
  const { title, href } = relationIdentity(fixture, locale);
  return (
    <PatternStory visitor="Signed In" path={`${href}/relation-edit`}>
      <AppShell>
        <article className="mx-auto w-full max-w-4xl space-y-8 p-4 sm:p-8">
          <RelationSubject title={title.text} lang={title.lang ?? undefined} href={href} />
          <RelationEditor
            id={fixture.id}
            locale={locale}
            {...(scenario === 'translators' && { initialSlot: fixture.slot, initialProperty: fixture.slot.property })}
            {...(scenario === 'story-event' && { initialProperty: fixture.slot.property, autoOpen: true })}
            {...(scenario === 'game-port' && {
              initialSlot: fixture.slot,
              initialProperty: fixture.slot.property,
              initialStatement: fixture.original.id,
              autoOpen: true,
            })}
            transport={fixture.transport}
            search={async (text) =>
              Object.entries(
                scenario === 'consent'
                  ? { [penNameOwner.id]: { labels: penNameOwner.labels, type: 'schema:Person' } }
                  : fixture.publicRead.related,
              ).flatMap(([id, related]) => {
                const title = pickText(related.labels, locale).text;
                return title.toLocaleLowerCase().includes(text.toLocaleLowerCase())
                  ? [
                      {
                        id,
                        title,
                        types: related.type
                          ? [related.type, ...(fixture.release.types[related.type]?.bases ?? [])]
                          : [],
                        typeLabel: '',
                        cover: null,
                      },
                    ]
                  : [];
              })
            }
            onSelected={async () => {
              const read = await fixture.client.subjects({ id: fixture.id }).get();
              if (!read.data || read.status !== 200) return;
              if (scenario === 'story-event') {
                const subject = read.data.subject;
                const document = { root: { props: {} }, content: [{ type: 'SubjectHeader', props: { id: 'event' } }] };
                const context = { id: PAGE_GLOBAL_CONTEXT, population: { kind: 'global' } } as const;
                const key = planReads(platformRegistry, document, { subject: subject.id, context }).nodes.event!;
                setReader({
                  subject: subject.id,
                  context,
                  profile: 'event',
                  template: { scope: 'type', key: subject.type },
                  views: ['overview'],
                  document,
                  catalogue: {
                    state: 'released',
                    digest: subject.release,
                    type: subject.type,
                    definitions: fixture.release,
                  },
                  reads: { [key]: { status: 200, body: read.data } },
                });
                onPublicRead?.(read.data);
                return;
              }
              const page = structuredClone(recording) as unknown as SubjectPageData;
              for (const value of Object.values(page.reads)) {
                if (value.body && typeof value.body === 'object' && 'subject' in value.body) value.body = read.data;
              }
              setReader(page);
              onPublicRead?.(read.data);
            }}
          />
          {reader && (
            <section aria-label={m.candidate_view_public()} className="space-y-4 border-t border-border pt-6">
              <SubjectPage page={reader} locale={locale} messages={subjectPageMessages()} renderJsonLd={false} />
            </section>
          )}
        </article>
      </AppShell>
    </PatternStory>
  );
}
const meta = {
  title: 'Catalogue/Contributions/Relation Contribution',
  id: 'pages-catalogue-relation-contribution',
  component: RelationStory,
  tags: ['autodocs'],
  parameters: { layout: 'fullscreen' },
} satisfies Meta<typeof RelationStory>;
export default meta;
type Story = StoryObj<typeof meta>;
async function draft(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  const view = within(await canvas.findByRole('region', { name: m.relation_title() }));
  await userEvent.click(view.getByRole('button', { name: m.relation_open() }));
  await selectNamedValue(
    await view.findByRole('combobox', { name: m.relation_property() }),
    fixturePropertyLabel(relationProperty),
    relationProperty,
  );
  return view;
}
async function review(canvasElement: HTMLElement) {
  const view = await draft(canvasElement);
  await userEvent.click(view.getAllByRole('button', { name: m.relation_edit_existing() })[0]!);
  await userEvent.click(view.getByRole('button', { name: m.relation_review_slot() }));
  return view;
}
async function confirm(canvasElement: HTMLElement) {
  const view = await review(canvasElement);
  await userEvent.click(await view.findByRole('button', { name: m.candidate_review() }));
  await confirmAction(view, m.candidate_accept());
  return view;
}
async function confirmAction(
  view: ReturnType<typeof within>,
  action: string,
  witness?: (confirmation: ReturnType<typeof within>) => Promise<void>,
) {
  await userEvent.click(view.getByRole('button', { name: action }));
  const confirmation = within(await view.findByRole('group', { name: m.candidate_confirm_title({ action }) }));
  await witness?.(confirmation);
  await userEvent.click(confirmation.getByRole('button', { name: action }));
}
async function selectNamedValue(trigger: HTMLElement, label: string, value: string) {
  await chooseSelectOptionByName(trigger, label);
  await expect(trigger).toHaveTextContent(label);
  await expectSelectValue(trigger, value);
}
async function selectPreferredRank(view: ReturnType<typeof within>) {
  const rank = view.getByRole('combobox', { name: m.relation_rank() });
  await expect(rank).toHaveTextContent(m.relation_normal());
  await expectSelectValue(rank, 'normal');
  await selectNamedValue(rank, m.relation_preferred(), 'preferred');
}
async function adopt(canvasElement: HTMLElement) {
  const view = await confirm(canvasElement);
  await view.findByText(m.candidate_accepted());
  await userEvent.click(view.getByRole('button', { name: m.candidate_reload() }));
  await userEvent.click(await view.findByRole('button', { name: m.candidate_review() }));
  await selectPreferredRank(view);
  await confirmAction(view, m.candidate_adopt());
  return view;
}
export const Journey: Story = {
  args: { onPublicRead: fn() },
  play: async ({ canvas, canvasElement, args }) => {
    const view = await draft(canvasElement);
    const popup = within(canvasElement.ownerDocument.body);
    const actor = 'Aoi Yuki';
    const character = 'The traveler';
    const roleProperty = 'wdt:P453';
    const role = fixturePropertyLabel(roleProperty);
    const citation = 'https://example.org/new-credit';

    const target = view.getByRole('combobox', { name: m.relation_target() });
    await userEvent.type(target, 'Aoi');
    await userEvent.click(await popup.findByRole('option', { name: new RegExp(actor) }));
    await expect(target).toHaveValue(actor);

    await selectNamedValue(view.getByRole('combobox', { name: m.relation_qualifier() }), role, roleProperty);
    await userEvent.click(view.getByRole('button', { name: m.relation_add_qualifier() }));
    const characterPicker = view.getByRole('combobox', { name: role });
    await userEvent.type(characterPicker, 'traveler');
    await userEvent.click(await popup.findByRole('option', { name: new RegExp(character) }));
    await expect(characterPicker).toHaveValue(character);

    await userEvent.type(view.getByRole('textbox', { name: m.relation_citation() }), citation);
    await userEvent.click(view.getByRole('button', { name: m.relation_add_citation() }));
    await confirmAction(view, m.relation_propose(), async (confirmation) => {
      await expect(confirmation.getByRole('link', { name: actor })).toBeVisible();
      await expect(confirmation.getByRole('link', { name: character })).toBeVisible();
      await expect(confirmation.getByRole('link', { name: citation })).toHaveAttribute('href', citation);
    });
    await view.findByText(m.relation_proposed());
    await expect(view.queryByText(m.candidate_pending())).toBeNull();
    await view.findByRole('button', { name: m.candidate_accept() });
    await confirmAction(view, m.candidate_accept());
    await view.findByText(m.candidate_accepted());
    await userEvent.click(view.getByRole('button', { name: m.candidate_reload() }));

    const slot = within(await view.findByRole('region', { name: m.relation_review_slot() }));
    const reviewButtons = await slot.findAllByRole('button', { name: m.candidate_review() });
    const reviewSuggestion = reviewButtons.find((button) => {
      const row = button.closest('li');
      return row && within(row).queryByRole('link', { name: citation });
    });
    if (!reviewSuggestion) throw new Error('The new citation is absent from the reloaded suggestions');
    await userEvent.click(reviewSuggestion);
    await selectPreferredRank(view);
    await confirmAction(view, m.candidate_adopt());
    await view.findByText(m.candidate_selected());
    await expect(view.queryByText(m.candidate_accepted())).toBeNull();

    await expect(await canvas.findByRole('region', { name: m.candidate_view_public() })).toBeVisible();
    const publicRead = mocked(args.onPublicRead!).mock.lastCall?.[0];
    const selected = publicRead?.subject.statements[relationProperty]?.find(
      (statement) =>
        statement.value.type === 'value' &&
        statement.value.content === relationActor &&
        statement.qualifiers.some(
          ({ property, value }) =>
            property.id === roleProperty && value.type === 'value' && value.content === relationRole,
        ),
    );
    await expect(selected?.rank).toBe('preferred');
    await expect(selected?.references.flatMap(({ parts }) => parts)).toContainEqual(
      expect.objectContaining({
        property: expect.objectContaining({ id: 'schema:url' }),
        value: { type: 'value', content: citation },
      }),
    );
  },
};
function fixturePropertyLabel(property: string) {
  const locale = getLocale();
  const definition = relationFixture('ready', locale).release.properties[property];
  if (!definition) throw new Error(`Missing relation property ${property}`);
  return pickText(definition.labels, locale).text;
}
export const Ready: Story = {
  play: async ({ canvasElement }) => {
    await draft(canvasElement);
  },
};
export const StoryEvent: Story = {
  args: { scenario: 'story-event' },
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await userEvent.click(await view.findByRole('button', { name: m.relation_edit_existing() }));
    const progress = view.getByDisplayValue('19');
    await expect(progress).toHaveAccessibleName(
      fixturePropertyLabel('rezics:revealAt') + ' ' + m.catalogue_event_required(),
    );
    await userEvent.clear(progress);
    await expect(view.getByRole('button', { name: m.relation_propose() })).toBeDisabled();
    await userEvent.type(progress, '19');
    await expect(view.getByDisplayValue('02-29')).toBeVisible();
    await expect(view.getByRole('button', { name: m.relation_propose() })).toBeEnabled();
  },
};
export const GamePortCredit: Story = {
  args: { scenario: 'game-port' },
};
export const NamesakeTranslators: Story = {
  args: { scenario: 'translators' },
};
async function penNameDraft(canvasElement: HTMLElement) {
  const view = within(await within(canvasElement).findByRole('region', { name: m.relation_title() }));
  await userEvent.click(view.getByRole('button', { name: m.relation_open() }));
  await selectNamedValue(
    await view.findByRole('combobox', { name: m.relation_property() }),
    fixturePropertyLabel('rezics:penNameOf'),
    'rezics:penNameOf',
  );
  const target = view.getByRole('combobox', { name: m.relation_target() });
  await userEvent.type(target, 'Nora');
  await userEvent.click(await within(canvasElement.ownerDocument.body).findByRole('option', { name: /Nora Chen/ }));
  await expect(target).toHaveValue('Nora Chen');
  return view;
}
export const OwnPenName: Story = {
  args: { scenario: 'consent' },
  play: async ({ canvasElement }) => {
    await penNameDraft(canvasElement);
  },
};
export const OwnPenNameReceipt: Story = {
  args: { scenario: 'consent' },
  play: async ({ canvasElement }) => {
    const view = await penNameDraft(canvasElement);
    await userEvent.click(view.getByRole('checkbox', { name: m.statement_consent_own() }));
    const source = view.getByRole('textbox', { name: m.relation_citation() });
    await userEvent.type(source, 'https://example.org/interview');
    await expect(view.getByRole('button', { name: m.relation_propose() })).toBeDisabled();
    await userEvent.clear(source);
    await confirmAction(view, m.relation_propose(), async (review) => {
      await expect(review.getByRole('link', { name: 'Nora Chen' })).toBeVisible();
      await expect(review.getByText(m.statement_consent_proposal_review())).toBeVisible();
    });
    const link = await view.findByRole('link', { name: m.statement_consent_entry() });
    const profile = peopleReadingFixture('sparse').profiles.person;
    const { id, property, candidate, slot } = consentFixture('private', profile).address;
    const target = subjectHref({ id, label: pickText(profile.subject.labels, getLocale()).text }, getLocale());
    await expect(link).toHaveAttribute(
      'href',
      `${target.href}/statement-consent?${new URLSearchParams({ property, candidate, ...slot })}`,
    );
    await expect(link).toHaveAttribute('referrerpolicy', 'no-referrer');
  },
};
export const Empty: Story = {
  args: { scenario: 'empty' },
  play: async ({ canvasElement }) => {
    const view = await draft(canvasElement);
    await userEvent.type(view.getByRole('combobox', { name: m.relation_target() }), 'Aoi');
    await userEvent.click(await within(document.body).findByRole('option', { name: /Aoi Yuki/ }));
    await userEvent.click(view.getByRole('button', { name: m.relation_review_slot() }));
    await view.findByText(m.candidate_empty());
  },
};
export const Loading: Story = {
  args: { scenario: 'loading' },
  play: async ({ canvasElement }) => {
    const view = await draft(canvasElement);
    await userEvent.click(view.getAllByRole('button', { name: m.relation_edit_existing() })[0]!);
    await userEvent.click(view.getByRole('button', { name: m.relation_review_slot() }));
    await view.findByText(m.candidate_loading());
  },
};
export const Denied: Story = {
  args: { scenario: 'denied' },
  play: async ({ canvasElement }) => {
    const view = await draft(canvasElement);
    await userEvent.click(view.getAllByRole('button', { name: m.relation_edit_existing() })[0]!);
    await userEvent.click(view.getByRole('button', { name: m.relation_review_slot() }));
    await view.findByText(m.candidate_denied());
  },
};
export const StaleConflict: Story = {
  args: { scenario: 'stale' },
  play: async ({ canvasElement }) => {
    const view = await confirm(canvasElement);
    await view.findByText(m.relation_stale());
    await expect(view.getByRole('button', { name: m.candidate_accept() })).toBeDisabled();
  },
};
export const Invalid: Story = {
  args: { scenario: 'invalid' },
  play: async ({ canvasElement }) => {
    const view = await confirm(canvasElement);
    await view.findByText(m.candidate_invalid());
  },
};
export const UnavailableRetry: Story = {
  args: { scenario: 'unavailable' },
  play: async ({ canvasElement }) => {
    const view = await review(canvasElement);
    await view.findByText(m.candidate_unavailable());
    await userEvent.click(view.getByRole('button', { name: m.candidate_reload() }));
    await view.findByRole('button', { name: m.candidate_review() });
  },
};
export const Pending: Story = {
  args: { scenario: 'pending' },
  play: async ({ canvasElement }) => {
    const view = await adopt(canvasElement);
    await view.findByText(m.candidate_pending());
    expect(view.queryByRole('link', { name: m.candidate_view_public() })).toBeNull();
  },
};
export const Selected: Story = {
  play: async ({ canvasElement }) => {
    const view = await adopt(canvasElement);
    await view.findByText(m.candidate_selected());
  },
};
export const Retracted: Story = {
  args: { scenario: 'retracted' },
  play: async ({ canvasElement }) => {
    const view = await review(canvasElement);
    await expect(view.findByRole('button', { name: m.candidate_retracted() })).resolves.toBeDisabled();
  },
};
export const Unresolved: Story = {
  args: { scenario: 'unresolved' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const view = within(await canvas.findByRole('region', { name: m.relation_title() }));
    await userEvent.click(view.getByRole('button', { name: m.relation_open() }));
    await selectNamedValue(
      await view.findByRole('combobox', { name: m.relation_property() }),
      fixturePropertyLabel('schema:author'),
      'schema:author',
    );
    await userEvent.click(view.getByRole('button', { name: m.relation_edit_existing() }));
    await view.findByText(m.relation_unresolved());
    await userEvent.click(view.getByRole('button', { name: m.relation_review_slot() }));
    await view.findByRole('button', { name: m.candidate_review() });
  },
};

// Authored UNRUN additions. Reuse the same connected native-shaped fixture and real component.
// Review each at phone390/desktop1280, both themes and every launch-locale global.
// These are interface evidence; they do not establish native authorization or physical geometry.
const relationFamilyParameters = {
  viewport: {
    options: {
      phone390: { name: 'Phone 390', styles: { width: '390px', height: '844px' } },
      desktop1280: { name: 'Desktop 1280', styles: { width: '1280px', height: '900px' } },
    },
  },
  docs: {
    description: {
      story:
        'Authored UNRUN: actual connected editors, full supplied evidence and independent shared Select controls. Review at phone390/desktop1280, enlarged text, light/dark and locale globals. Browser geometry, native acceptance and private SSR remain deferred.',
    },
  },
};
const completeCredit = 'Original credit — 旅人 العربية Édition complète '.repeat(8);
const completeReference = `https://example.org/${'exact-reference-'.repeat(24)}?credit=original%2Brole#source`;

function IndependentRelationStory({
  consent = false,
  rtl = false,
  accepted = false,
}: {
  consent?: boolean;
  rtl?: boolean;
  accepted?: boolean;
}) {
  const locale = getLocale();
  const { fixtures, title, href } = useMemo(() => {
    function createEditor() {
      const fixture = relationFixture(consent ? 'consent' : 'ready', locale);
      if (consent) return fixture;
      if (accepted) fixture.candidate.decision = 'accepted';
      for (const statement of [fixture.original, fixture.candidate.statement, fixture.draft]) {
        statement.qualifiers[1] = {
          property: { id: 'wdt:P1932', data_type: 'string' },
          value: { type: 'value', content: completeCredit },
        };
        statement.qualifiers.push({
          property: { id: 'schema:position', data_type: 'string' },
          value: { type: 'value', content: '2' },
        });
        statement.references[0]!.parts[0]!.value = { type: 'value', content: completeReference };
      }
      return fixture;
    }
    const standalone = createEditor();
    return {
      ...relationIdentity(standalone, locale),
      fixtures: [standalone, createEditor(), ...(consent ? [] : [createEditor()])],
    };
  }, [locale, consent, accepted]);
  return (
    <PatternStory visitor="Signed In" path={`${href}/relation-edit`}>
      <AppShell>
        <article dir={rtl ? 'rtl' : 'ltr'} className="mx-auto w-full max-w-4xl space-y-10 p-4 sm:p-8">
          <RelationSubject title={title.text} lang={title.lang ?? undefined} href={href} />
          {fixtures.map((fixture, index) => (
            <RelationEditor
              key={`${locale}:${consent}:${accepted}:${index}`}
              id={fixture.id}
              locale={locale}
              embedded={index === 1}
              transport={fixture.transport}
              search={async (text) =>
                Object.entries(fixture.publicRead.related).flatMap(([id, related]) => {
                  const title = pickText(related.labels, locale).text;
                  return title.toLocaleLowerCase().includes(text.toLocaleLowerCase())
                    ? [
                        {
                          id,
                          title,
                          types: related.type
                            ? [related.type, ...(fixture.release.types[related.type]?.bases ?? [])]
                            : [],
                          typeLabel: '',
                          cover: null,
                        },
                      ]
                    : [];
                })
              }
              {...(index === 2
                ? { composition: { statement: fixture.draft, slot: fixture.slot, positionEditable: true } }
                : {})}
            />
          ))}
        </article>
      </AppShell>
    </PatternStory>
  );
}

function assertOwnNativeAssociations(region: HTMLElement) {
  for (const label of region.querySelectorAll<HTMLLabelElement>('label[for]')) {
    const control = region.ownerDocument.getElementById(label.htmlFor);
    expect(control).not.toBeNull();
    expect(region.contains(control)).toBe(true);
    expect([...region.ownerDocument.querySelectorAll('[id]')].filter((node) => node.id === label.htmlFor)).toHaveLength(
      1,
    );
    expect(control).toBe(label.control);
    expect(control?.matches('input,button[role="combobox"][data-slot="select-trigger"],[role="checkbox"]')).toBe(true);
  }
  expect(region.querySelector('[data-slot="list-row-link"]')).toBeNull();
}

async function independentDrafts(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  const regions = await canvas.findAllByRole('region', { name: m.relation_title() });
  await expect(regions).toHaveLength(3);
  const locale = getLocale();
  const subject = relationFixture('ready', locale).publicRead.subject;
  const label = pickText(subject.labels, locale).text;
  await expect(canvas.getByRole('link', { name: label })).toHaveAttribute(
    'href',
    subjectHref({ id: subject.id, label }, locale).href,
  );
  for (const [index, region] of regions.entries()) {
    const view = within(region);
    await userEvent.click(view.getByRole('button', { name: m.relation_open() }));
    const property = await view.findByRole('combobox', { name: m.relation_property() });
    expect(property).toHaveAttribute('data-slot', 'select-trigger');
    if (index !== 2) {
      await selectNamedValue(property, fixturePropertyLabel(relationProperty), relationProperty);
      await userEvent.click(view.getAllByRole('button', { name: m.relation_edit_existing() })[0]!);
    }
    assertOwnNativeAssociations(region);
    expect(view.getByRole('heading', { level: 2, name: m.relation_draft() })).toBeVisible();
    const scalar = region.querySelector<HTMLInputElement>('input[id$="qualifier-1"]')!;
    expect(scalar.value).toBe(completeCredit);
    const label = [...region.querySelectorAll<HTMLLabelElement>('label')].find((node) => node.htmlFor === scalar.id)!;
    if (index === 2) expect(scalar).toBeDisabled();
    else {
      await userEvent.click(label);
      expect(scalar).toHaveFocus();
      for (const other of regions.filter((node) => node !== region))
        expect(other.contains(document.activeElement)).toBe(false);
    }
    // Native citation and qualifier controls have independent tab stops and full values.
    const citation = view.getByRole('textbox', { name: m.relation_citation() });
    const citationLabel = [...region.querySelectorAll<HTMLLabelElement>('label')].find(
      (node) => node.htmlFor === citation.id,
    )!;
    await userEvent.click(citationLabel);
    expect(citation).toHaveFocus();
    for (const other of regions.filter((node) => node !== region))
      expect(other.contains(document.activeElement)).toBe(false);
    await userEvent.tab();
    expect(document.activeElement).not.toBe(citation);
    expect(region.contains(document.activeElement)).toBe(true);
  }
  return regions;
}

export const IndependentEditors: Story = {
  parameters: relationFamilyParameters,
  render: () => <IndependentRelationStory />,
  play: async ({ canvasElement }) => {
    const regions = await independentDrafts(canvasElement);
    const first = regions[0]!.querySelector<HTMLInputElement>('input[id$="qualifier-1"]')!;
    await userEvent.clear(first);
    await userEvent.type(first, 'Only this standalone credit');
    expect(regions[1]!.querySelector<HTMLInputElement>('input[id$="qualifier-1"]')!.value).toBe(completeCredit);
    expect(regions[2]!.querySelector<HTMLInputElement>('input[id$="qualifier-1"]')!.value).toBe(completeCredit);
  },
};

export const CompleteExactSlotReview: Story = {
  parameters: relationFamilyParameters,
  render: () => <IndependentRelationStory rtl />,
  play: async ({ canvasElement }) => {
    const regions = await independentDrafts(canvasElement);
    for (const region of regions) {
      const view = within(region);
      await userEvent.click(view.getByRole('button', { name: m.relation_review_slot() }));
      await userEvent.click(await view.findByRole('button', { name: m.candidate_review() }));
      expect(view.getByRole('heading', { level: 2, name: m.relation_review_slot() })).toBeVisible();
      expect(view.getByRole('heading', { level: 3, name: m.candidate_current() })).toBeVisible();
      expect(view.getByRole('heading', { level: 3, name: m.candidate_proposed() })).toBeVisible();
      for (const statement of region.querySelectorAll<HTMLElement>('[data-relation-statement]')) {
        expect(statement.textContent).toContain(completeCredit);
        expect(statement.textContent).toContain(completeReference);
        expect(statement.textContent).toContain('Aoi Yuki');
        expect(statement.textContent).toContain('The traveler');
        expect(statement.querySelector(`a[href="${completeReference}"]`)).toBeVisible();
        expect(statement.querySelector('.truncate,.line-clamp-1,.line-clamp-2')).toBeNull();
      }
      assertOwnNativeAssociations(region);
      // Real geometry assertions are authored for later browser execution; DOM creation is not their result.
      expect(region.scrollWidth).toBeLessThanOrEqual(region.clientWidth + 1);
      for (const button of within(region).getAllByRole('button')) {
        if (!button.matches(':disabled')) {
          const rect = button.getBoundingClientRect();
          expect(rect.height).toBeGreaterThanOrEqual(44);
          expect(rect.width).toBeGreaterThanOrEqual(44);
        }
      }
    }
  },
};

export const CompleteProposalConfirmation: Story = {
  parameters: relationFamilyParameters,
  render: () => <IndependentRelationStory />,
  play: async ({ canvasElement }) => {
    const regions = await independentDrafts(canvasElement);
    for (const region of regions) {
      const view = within(region);
      await userEvent.click(view.getByRole('button', { name: m.relation_propose() }));
      const group = await view.findByRole('group', {
        name: m.candidate_confirm_title({ action: m.relation_propose() }),
      });
      expect(
        within(group).getByRole('heading', {
          level: 2,
          name: m.candidate_confirm_title({ action: m.relation_propose() }),
        }),
      ).toBeVisible();
      expect(within(group).getByText(m.relation_confirm_propose())).toBeVisible();
      expect(group.textContent).toContain(completeCredit);
      expect(group.textContent).toContain(completeReference);
      const submit = within(group).getByRole('button', { name: m.relation_propose() });
      submit.focus();
      await userEvent.tab();
      const cancel = within(group).getByRole('button', { name: m.candidate_cancel() });
      expect(cancel).toHaveFocus();
      const focus = getComputedStyle(cancel);
      expect(focus.outlineStyle).not.toBe('none');
      expect(Number.parseFloat(focus.outlineWidth)).toBeGreaterThanOrEqual(2);
      // Cancellation never proposes. The adjacent editor's controls and draft remain separate.
      await userEvent.keyboard('{Enter}');
      expect(
        view.queryByRole('group', { name: m.candidate_confirm_title({ action: m.relation_propose() }) }),
      ).toBeNull();
      expect(view.queryByText(m.relation_proposed())).toBeNull();
      assertOwnNativeAssociations(region);
    }
  },
};

export const IndependentOwnConsent: Story = {
  parameters: relationFamilyParameters,
  render: () => <IndependentRelationStory consent />,
  play: async ({ canvasElement }) => {
    const regions = await within(canvasElement).findAllByRole('region', { name: m.relation_title() });
    await expect(regions).toHaveLength(2);
    for (const region of regions) {
      const view = within(region);
      await userEvent.click(view.getByRole('button', { name: m.relation_open() }));
      await selectNamedValue(
        await view.findByRole('combobox', { name: m.relation_property() }),
        fixturePropertyLabel('rezics:penNameOf'),
        'rezics:penNameOf',
      );
      assertOwnNativeAssociations(region);
      expect(view.getByText(m.statement_consent_unsourced())).toBeVisible();
    }
    const first = within(regions[0]!).getByRole('checkbox', { name: m.statement_consent_own() });
    const second = within(regions[1]!).getByRole('checkbox', { name: m.statement_consent_own() });
    const label = within(regions[1]!).getByText(m.statement_consent_own(), { selector: 'label' });
    await expect(label).toHaveAttribute('for', second.id);
    await userEvent.click(label);
    expect(second).toBeChecked();
    expect(second.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
    expect(second.getBoundingClientRect().width).toBeGreaterThanOrEqual(44);
    expect(first).not.toBeChecked();
    second.focus();
    await userEvent.keyboard(' ');
    expect(second).not.toBeChecked();
  },
};

export const ImmutableUncertainRecovery: Story = {
  parameters: relationFamilyParameters,
  args: { scenario: 'lost-response' },
  play: async ({ canvasElement }) => {
    const view = await adopt(canvasElement);
    await view.findByText(m.candidate_unavailable());
    const group = view.getByRole('group', { name: m.candidate_confirm_title({ action: m.candidate_adopt() }) });
    expect(within(group).getByText(m.relation_confirm_adopt())).toBeVisible();
    expect(within(group).getByRole('button', { name: m.candidate_cancel() })).toBeDisabled();
    expect(view.queryByRole('button', { name: m.candidate_reload() })).toBeNull();
    const retry = within(group).getByRole('button', { name: m.candidate_adopt() });
    retry.focus();
    await userEvent.keyboard('{Enter}');
    await view.findByText(m.candidate_selected());
  },
};

export const IndependentAdoptionControls: Story = {
  parameters: relationFamilyParameters,
  render: () => <IndependentRelationStory accepted />,
  play: async ({ canvasElement }) => {
    const regions = await independentDrafts(canvasElement);
    for (const region of regions) {
      const view = within(region);
      await userEvent.click(view.getByRole('button', { name: m.relation_review_slot() }));
      await userEvent.click(await view.findByRole('button', { name: m.candidate_review() }));
      assertOwnNativeAssociations(region);
      const rank = view.getByRole('combobox', { name: m.relation_rank() });
      const label = [...region.querySelectorAll<HTMLLabelElement>('label')].find((node) => node.htmlFor === rank.id)!;
      await userEvent.click(label);
      expect(rank).toHaveFocus();
      for (const other of regions.filter((node) => node !== region))
        expect(other.contains(document.activeElement)).toBe(false);
      expect(view.queryByRole('link', { name: m.candidate_view_public() })).toBeNull();
    }
    await selectPreferredRank(within(regions[0]!));
    for (const region of regions.slice(1))
      await expectSelectValue(within(region).getByRole('combobox', { name: m.relation_rank() }), 'normal');
  },
};

export const ReviewAndReturnToDraft: Story = {
  play: async ({ canvasElement }) => {
    const view = await review(canvasElement);
    const slot = await view.findByRole('region', { name: m.relation_review_slot() });
    await expect(slot).toHaveTextContent('Aoi Yuki');
    await expect(slot).toHaveTextContent('The traveler');
    await userEvent.click(within(slot).getByRole('button', { name: m.rw_relations_back_draft() }));
    await expect(view.getByRole('group', { name: m.relation_draft() })).toHaveFocus();
    await expect(view.getByRole('heading', { name: m.relation_review_slot() })).toBeVisible();
  },
};
