import { chooseAddonBase } from '../add-ons/addon-creation';
import { chooseSelectValue, expectSelectValue } from '../../support/select-option';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useMemo, useState } from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { releaseDigest } from '@rezics/definitions';
import { pickText } from '@rezics/composition';
import { catalogueEditor } from '../../../features/catalogue/editor-lifetime';
import { GameInitialFacts } from '../../../features/catalogue/game-profile-fields';
import { GameProfile } from '../../../features/catalogue/game-profile-view';
import { AddonProfile } from '../../../features/catalogue/addon-profile-view';
import type { StatementInput } from '../../../features/catalogue/statement-editor';
import {
  gameId,
  gamePlatformId,
  gameCreatorId,
  gameProfileFixture,
  type GameScenario,
} from '../../../kernel/fake/catalogue-game-profile';
import { addonProfileFixture, addonWorkId } from '../../../kernel/fake/catalogue-addon-profile';
import { getLocale } from '../../../paraglide/runtime';
import { m } from '../../../paraglide/messages.js';
import { AppShell } from '../../../shell/shell';
import { PatternStory } from '../../page';
import definitions from '../../../kernel/recorded/definitions-release.json';

const InitialFactsEditor = catalogueEditor(GameInitialFacts);
const releasedName = 'Full released classification — 日本語 العربية ' + 'CatalogueName'.repeat(18);
const sourceUrl = 'https://example.test/game-notes';
const citation = 'https://archive.example/game/' + 'complete-original-record-'.repeat(18) + '?exact=A%2Fb#citation';
type Row = { key: string; statement: StatementInput };
type Scenario = GameScenario | 'pending';
function rows(count: number): Row[] {
  return Array.from({ length: count }, () => ({
    key: crypto.randomUUID(),
    statement: {
      property: { id: 'schema:inLanguage' },
      value: { type: 'value', content: 'ja' },
      qualifiers: [],
      references: [],
      rank: 'normal',
    },
  }));
}
function InitialExample({ count, removed, long }: { count: number; removed: boolean; long: boolean }) {
  const locale = getLocale();
  const release = useMemo(() => {
    const value = gameProfileFixture().release;
    if (long) {
      value.properties['schema:inLanguage']!.labels = { en: releasedName };
      value.properties['schema:inLanguage']!.qualifiers = ['schema:name'];
    }
    if (removed) delete value.properties['schema:inLanguage'];
    return value;
  }, [removed, long]);
  const [statements, setStatements] = useState(() => {
    const supplied = rows(count);
    if (supplied[0]) {
      supplied[0].statement.references = [
        { parts: [{ property: { id: 'schema:url' }, value: { type: 'value', content: long ? citation : sourceUrl } }] },
      ];
    }
    if (long && supplied[0]) {
      supplied[0].statement.qualifiers = [
        { property: { id: 'schema:name' }, value: { type: 'value', content: { text: releasedName, language: 'ja' } } },
      ];
    }
    return supplied;
  });
  return (
    <section data-family-initial className="min-w-0 max-w-full">
      <InitialFactsEditor
        type="schema:VideoGame"
        locale={locale}
        release={release}
        disabled={false}
        statements={statements}
        change={setStatements}
        search={async () => []}
      />
    </section>
  );
}
function Family({
  mode = 'initial',
  scenario = 'ready',
  count = 1,
  independent = false,
  removed = false,
  long = false,
  direction = 'ltr',
}: {
  mode?: 'initial' | 'game-create' | 'correction' | 'addon';
  scenario?: Scenario;
  count?: number;
  independent?: boolean;
  removed?: boolean;
  long?: boolean;
  direction?: 'ltr' | 'rtl';
}) {
  const locale = getLocale();
  const fixture = useMemo(() => {
    const value = gameProfileFixture(scenario === 'pending' ? 'ready' : scenario, locale, mode === 'correction');
    if (mode === 'game-create' && removed) {
      const { load, create } = value.transport;
      let phase: 'current' | 'withdrawn' | 'restored' = 'current';
      value.transport.load = async () => {
        const read = await load();
        if (!read.ok || phase !== 'withdrawn') return read;
        phase = 'restored';
        const release = structuredClone(read.release);
        delete release.properties['schema:inLanguage'];
        delete release.properties['wdt:P813'];
        return { ...read, release, digest: releaseDigest(release) };
      };
      value.transport.create = async (command) => {
        if (phase !== 'current') return create(command);
        phase = 'withdrawn';
        return {
          ok: false,
          reason: 'invalid',
          refreshDefinitions: true,
          errors: [{ pointer: '/statements/schema:inLanguage/0/value/content', code: 'unsupported' }],
        };
      };
    }
    if (long) {
      value.release.properties['schema:gamePlatform']!.labels = { en: releasedName };
      value.publicRead.related[gamePlatformId]!.labels = { en: releasedName };
      if (mode === 'correction')
        value.publicRead.subject.statements['schema:gamePlatform']![0]!.references[0]!.parts[0]!.value = {
          type: 'value',
          content: citation,
        };
    }
    return value;
  }, [scenario, locale, long, mode, removed]);
  const addon = useMemo(() => addonProfileFixture('ready', locale), [locale]);
  return (
    <PatternStory
      path={
        mode === 'addon'
          ? '/catalogue/addon'
          : mode === 'correction'
            ? `/subjects/${gameId}/the-lantern-game/game`
            : '/catalogue/game'
      }
      visitor="Signed In"
    >
      <AppShell>
        <div
          data-game-fields-family
          dir={direction}
          className="mx-auto min-w-0 w-full max-w-4xl space-y-8 p-4 [overflow-wrap:anywhere]"
        >
          {mode === 'initial' ? (
            <>
              <InitialExample count={count} removed={removed} long={long} />
              {independent && <InitialExample count={1} removed={false} long={long} />}
            </>
          ) : mode === 'addon' ? (
            <AddonProfile {...addon.props} locale={locale} work={addonWorkId} />
          ) : (
            <GameProfile
              {...(mode === 'correction' ? { id: gameId } : {})}
              locale={locale}
              session="signed-in"
              onNavigate={() => {}}
              search={async () => [
                { id: gamePlatformId, title: releasedName, types: ['skos:Concept'], typeLabel: '', cover: null },
                { id: gameCreatorId, title: 'Ineligible writer', types: ['schema:Person'], typeLabel: '', cover: null },
              ]}
              transport={{
                ...fixture.transport,
                classifications:
                  scenario === 'pending'
                    ? { ...fixture.transport.classifications, propose: () => new Promise<never>(() => {}) }
                    : fixture.transport.classifications,
              }}
            />
          )}
        </div>
      </AppShell>
    </PatternStory>
  );
}
const meta = {
  title: 'Catalogue/Games/Edit Game Facts',
  id: 'pages-catalogue-game-fields-family',
  component: Family,
  tags: ['autodocs'],
  parameters: {
    layout: 'fullscreen',

    docs: {
      description: {
        component:
          'Edit a game’s facts or review a language correction. The RTL examples change text direction independently of the toolbar language.',
      },
    },
  },
} satisfies Meta<typeof Family>;
export default meta;
type Story = StoryObj<typeof meta>;

async function contained(element: HTMLElement) {
  const view = element.ownerDocument.defaultView!;
  const rect = element.getBoundingClientRect();
  await expect(element).toBeVisible();
  await expect(rect.left).toBeGreaterThanOrEqual(0);
  await expect(rect.right).toBeLessThanOrEqual(view.innerWidth + 1);
  // Single-line inputs scroll their values. Only their outer control must fit.
  if (!(element instanceof HTMLInputElement)) {
    await expect(element.scrollWidth).toBeLessThanOrEqual(element.clientWidth + 1);
  }
}
async function target(element: HTMLElement) {
  await contained(element);
  const view = element.ownerDocument.defaultView!;
  if (view.innerWidth <= 639 && view.matchMedia('(pointer: coarse)').matches) {
    await expect(element.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
    await expect(element.getBoundingClientRect().width).toBeGreaterThanOrEqual(44);
  }
}
async function inspectFrames(canvasElement: HTMLElement) {
  const frames = canvasElement.querySelectorAll<HTMLElement>(
    '[data-slot="game-initial-fact"], [data-slot="game-classification"]',
  );
  for (const frame of frames) {
    await contained(frame);
    const heading = frame.querySelector<HTMLElement>(':scope > [data-content-item-slot="title"]')!;
    await contained(heading);
    await expect(heading.className).not.toMatch(/truncate|line-clamp/);
    await expect(frame.closest('section')).toBe(frame.parentElement);
    for (const element of frame.querySelectorAll<HTMLElement>(
      'p:not(.sr-only), label:not(.sr-only), input:not([aria-hidden="true"], [type="hidden"]), select, a, button',
    )) {
      await contained(element);
    }
  }
  await expect(canvasElement.querySelector('a button, button button, a a, [data-slot="list-row-link"]')).toBeNull();
}
export const InitialFacts: Story = {
  name: 'Edit initial game facts',
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByRole('group', { name: m.game_profile_initial() })).toBeVisible();
    await expect(canvas.getByRole('textbox', { name: m.correction_value() })).toHaveValue('ja');
    await expect(canvas.getByRole('textbox', { name: m.correction_url() })).toHaveValue(sourceUrl);
  },
};
export const IndependentSelectors: Story = {
  args: { independent: true, long: true },
  play: async ({ canvasElement }) => {
    await within(canvasElement).findAllByRole('group', { name: m.game_profile_initial() });
    const mounts = canvasElement.querySelectorAll<HTMLElement>('[data-family-initial]');
    const first = within(mounts[0]!);
    const second = within(mounts[1]!);
    for (const mount of mounts) {
      for (const label of mount.querySelectorAll<HTMLLabelElement>('label[for]')) {
        await expect(mount.contains(label.control)).toBe(true);
      }
    }
    const selectors = [first, second].map((scope) => scope.getByRole('combobox', { name: m.character_add_fact() }));
    await expect(selectors[0]!.id).not.toBe(selectors[1]!.id);
    for (let index = 0; index < 2; index++) {
      const label = [first, second][index]!.getByText(m.character_add_fact(), {
        selector: 'label',
      }) as HTMLLabelElement;
      await expect(label.htmlFor).toBe(selectors[index]!.id);
      await userEvent.click(label);
      if (selectors[index]!.getAttribute('aria-expanded') === 'true') await userEvent.keyboard('{Escape}');
      await waitFor(() => expect(selectors[index]!).toHaveFocus());
      await chooseSelectValue(selectors[index]!, 'schema:url');
      await target(selectors[index]!);
      await userEvent.tab();
      await expect([first, second][index]!.getAllByRole('button', { name: m.correction_add() })[0]!).toHaveFocus();
      await userEvent.tab({ shift: true });
      await expect(selectors[index]!).toHaveFocus();
      const focus = canvasElement.ownerDocument.defaultView!.getComputedStyle(selectors[index]!);
      await expect(
        (focus.boxShadow !== '' && focus.boxShadow !== 'none') ||
          (focus.outlineStyle !== 'none' && Number.parseFloat(focus.outlineWidth) > 0),
      ).toBe(true);
      await expect(selectors[index]!).toHaveAccessibleName(m.character_add_fact());
    }
    await chooseSelectValue(selectors[0]!, 'schema:url');
    const add = first.getAllByRole('button', { name: m.correction_add() })[0]!;
    await target(add);
    await userEvent.keyboard('{Tab}{Enter}');
    await expectSelectValue(selectors[0]!, '');
    await expectSelectValue(selectors[1]!, 'schema:url');
    await expect(mounts[0]!.querySelectorAll('[data-slot="game-initial-fact"]')).toHaveLength(2);
    await expect(mounts[1]!.querySelectorAll('[data-slot="game-initial-fact"]')).toHaveLength(1);
    await inspectFrames(canvasElement);
  },
};
export const MultiplicityAndLimit: Story = {
  args: { count: 31 },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const select = await canvas.findByRole('combobox', { name: m.character_add_fact() });
    const add = canvas.getAllByRole('button', { name: m.correction_add() })[0]!;
    await chooseSelectValue(select, 'schema:inLanguage');
    await target(add);
    await userEvent.click(add);
    await expect(canvasElement.querySelectorAll('[data-slot="game-initial-fact"]')).toHaveLength(32);
    await chooseSelectValue(select, 'schema:inLanguage');
    await expect(add).toBeDisabled();
    await userEvent.click(canvas.getAllByRole('button', { name: m.recipe_remove_field() })[0]!);
    const confirmation = canvas.getByRole('group', {
      name: m.candidate_confirm_title({ action: m.recipe_remove_field() }),
    });
    await expect(add).toBeDisabled();
    await userEvent.click(within(confirmation).getByRole('button', { name: m.recipe_remove_field() }));
    await expect(add).toBeEnabled();
  },
};
export const RemovedDefinition: Story = {
  args: { removed: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByRole('heading', { name: m.catalogue_file_language() })).toBeVisible();
    await expect(canvas.getByText('(ja)')).toBeVisible();
    await expect(canvas.getByText(sourceUrl)).toBeVisible();
    await expect(canvas.getByText(m.initial_field_unavailable())).toBeVisible();
    await expect(canvas.getByRole('button', { name: m.recipe_remove_field() })).toBeEnabled();
  },
};
export const EmptyInitial: Story = {
  args: { count: 0 },
  play: async ({ canvasElement }) => {
    await within(canvasElement).findByRole('group', { name: m.game_profile_initial() });
    await expect(canvasElement.querySelector('[data-slot="game-initial-fact"]')).toBeNull();
    await expect(within(canvasElement).getByRole('button', { name: m.correction_add() })).toBeDisabled();
  },
};

async function classification(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  const summary = (await canvas.findAllByText(m.game_profile_classification(), { selector: 'summary' }))[0]!;
  await userEvent.click(summary);
  await expect(summary.closest('details')).toHaveAttribute('open', '');
  const scope = within(summary.closest('details')!);
  const frame = summary
    .closest('details')!
    .querySelector<HTMLElement>('[data-classification-property="schema:gamePlatform"]')!;
  const field = within(frame);
  const edit = field.getByRole('button', { name: m.facts_edit_field() });
  const add = scope.getAllByRole('button', { name: m.facts_add_value() })[0]!;
  await target(edit);
  await target(add);
  const submit = scope.getByRole('button', { name: m.facts_submit() });
  await target(submit);
  await userEvent.click(edit);
  await expect(submit).toBeDisabled();
  const value = field.getByRole('textbox', { name: m.correction_value() });
  await expect(value).toHaveValue('ja');
  await userEvent.clear(value);
  await userEvent.type(value, 'fr');
  await userEvent.click(scope.getByRole('button', { name: m.facts_review() }));
  await expect(submit).toBeEnabled();
  await userEvent.click(submit);
  return { canvas, scope, field, frame, submit, value };
}
export const Proposed: Story = {
  name: 'Review a proposed language change',
  args: { mode: 'correction' },
  play: async ({ canvasElement }) => {
    const { canvas, field } = await classification(canvasElement);
    await expect(await field.findByText(m.correction_proposed())).toBeVisible();
    const review = field.getByRole('button', { name: m.correction_review() });
    await target(review);
    await userEvent.click(review);
    const comparison = within(await canvas.findByRole('region', { name: m.candidate_title() }));
    await expect(await comparison.findByRole('heading', { name: m.candidate_proposed() })).toBeVisible();
    await expect(comparison.getByRole('heading', { name: m.candidate_current() })).toBeVisible();
    await expect(comparison.getByRole('button', { name: m.candidate_accept() })).toBeEnabled();
  },
};
export const LongClassification: Story = {
  args: { mode: 'correction', long: true },
  play: async ({ canvasElement }) => {
    const { field, frame } = await classification(canvasElement);
    await expect(await field.findByText(m.correction_proposed())).toBeVisible();
    await contained(frame);
    await expect(field.getByRole('heading', { level: 3, name: releasedName })).toBeVisible();
    await expect(field.getByRole('link', { name: citation })).toHaveAttribute('href', citation);
    for (const element of frame.querySelectorAll<HTMLElement>('h3, a, label, input')) await contained(element);
  },
};
export const Pending: Story = {
  args: { mode: 'correction', scenario: 'pending' },
  play: async ({ canvasElement }) => {
    const { frame, submit, value } = await classification(canvasElement);
    await expect(frame.querySelector('fieldset')).toBeDisabled();
    await expect(submit).toBeDisabled();
    await expect(value).toBeDisabled();
    await expect(frame.closest('[aria-busy]')).toHaveAttribute('aria-busy', 'true');
  },
};
async function failure(canvasElement: HTMLElement, message: string) {
  const state = await classification(canvasElement);
  await expect(await state.field.findByRole('alert')).toHaveTextContent(message);
  await expect(state.value).toHaveValue('fr');
  await expect(state.field.queryByRole('button', { name: m.correction_review() })).toBeNull();
  return state;
}
export const Denied: Story = {
  args: { mode: 'correction', scenario: 'denied' },
  play: async ({ canvasElement }) => {
    const { field, frame } = await failure(canvasElement, m.correction_denied());
    await userEvent.click(field.getByRole('button', { name: m.catalogue_create_review_new() }));
    await expect(frame.querySelector('fieldset')).toBeEnabled();
  },
};
export const Stale: Story = {
  args: { mode: 'correction', scenario: 'stale' },
  play: async ({ canvasElement }) => {
    const { submit } = await failure(canvasElement, m.correction_stale());
    await expect(submit).toBeDisabled();
  },
};
export const UncertainReplay: Story = {
  args: { mode: 'correction', scenario: 'uncertain' },
  play: async ({ canvasElement }) => {
    const { field, submit, value } = await failure(canvasElement, m.correction_unavailable());
    await expect(value).toBeDisabled();
    await userEvent.click(submit);
    await expect(await field.findByText(m.correction_proposed())).toBeVisible();
  },
};
export const Unavailable: Story = {
  args: { mode: 'correction', scenario: 'unavailable' },
  play: async ({ canvasElement }) => {
    await expect(await within(canvasElement).findByRole('alert')).toHaveTextContent(m.correction_unavailable());
    await expect(canvasElement.querySelector('[data-slot="game-classification"]')).toBeNull();
  },
};
export const AddonCompatibility: Story = {
  args: { mode: 'addon' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await chooseAddonBase(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: m.recipe_remove_field() }));
    const confirmation = canvas.getByRole('group', {
      name: m.candidate_confirm_title({ action: m.recipe_remove_field() }),
    });
    await userEvent.click(within(confirmation).getByRole('button', { name: m.recipe_remove_field() }));
    await expect(canvas.queryByText(m.addon_base_draft_note())).toBeNull();
    await expect(canvas.getByRole('heading', { name: m.addon_base_context_title() })).toBeVisible();
  },
};

export const GameCreation: Story = {
  args: { mode: 'game-create' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await chooseSelectValue(
      await canvas.findByRole('combobox', { name: m.catalogue_create_type() }),
      'schema:VideoGame',
    );
    await userEvent.type(canvas.getByRole('textbox', { name: m.catalogue_create_label() }), 'The Lantern Game');
    await chooseSelectValue(canvas.getByRole('combobox', { name: m.character_add_fact() }), 'schema:inLanguage');
    await userEvent.click(canvas.getByRole('button', { name: m.correction_add() }));
    const frame = canvasElement.querySelector<HTMLElement>('[data-slot="game-initial-fact"]')!;
    await userEvent.type(within(frame).getByRole('textbox', { name: m.correction_value() }), 'ja');
    await inspectFrames(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: m.rw_catalogue_review() }));
    await expect(canvasElement.querySelector('[data-game-create-review]')).not.toBeNull();
    await userEvent.click(canvas.getByRole('button', { name: m.catalogue_create_submit() }));
    await expect(await canvas.findByText(m.catalogue_create_created())).toBeVisible();
    await expect(canvas.getByRole('link', { name: m.catalogue_create_open() })).toHaveAttribute(
      'href',
      `/${getLocale()}/subjects/${gameId}/the-lantern-game`,
    );
  },
};
export const RestoreWithdrawnField: Story = {
  args: { mode: 'game-create', removed: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await chooseSelectValue(
      await canvas.findByRole('combobox', { name: m.catalogue_create_type() }),
      'schema:VideoGame',
    );
    await userEvent.type(canvas.getByRole('textbox', { name: m.catalogue_create_label() }), 'The Lantern Game');
    const field = canvas.getByRole('combobox', { name: m.character_add_fact() });
    const add = async (property: string) => {
      await chooseSelectValue(field, property);
      await userEvent.click(canvas.getAllByRole('button', { name: m.correction_add() })[0]!);
      return within([...canvasElement.querySelectorAll<HTMLElement>('[data-slot="game-initial-fact"]')].at(-1)!);
    };
    const language = await add('schema:inLanguage');
    await userEvent.type(language.getByRole('textbox', { name: m.correction_value() }), 'ja');
    await userEvent.click(language.getByRole('button', { name: m.correction_cite_url() }));
    await userEvent.type(language.getByRole('textbox', { name: m.correction_url() }), sourceUrl);
    const site = await add('schema:url');
    const input = site.getByRole('textbox', { name: m.correction_url() });
    await userEvent.type(input, 'https://example.test/summer');
    await userEvent.click(site.getByRole('button', { name: m.correction_cite_url() }));
    await userEvent.type(
      site.getAllByRole('textbox', { name: m.correction_url() })[1]!,
      'https://example.test/credits',
    );
    const part = site.getByRole('combobox', { name: m.correction_add_part() });
    await chooseSelectValue(part, 'wdt:P813');
    await chooseSelectValue(field, 'schema:inLanguage');
    await userEvent.click(canvas.getByRole('button', { name: m.rw_catalogue_review() }));
    await userEvent.click(canvas.getByRole('button', { name: m.catalogue_create_submit() }));
    const check = await language.findByRole('button', { name: m.initial_field_check() });
    await waitFor(() => expect(check).toBeEnabled());
    await expect(language.getByText(sourceUrl)).toBeVisible();
    await expect(site.getByText(m.initial_field_choice_withdrawn())).toBeVisible();
    await userEvent.click(within(canvas.getByRole('alert')).getByRole('link'));
    await expect(check).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    const restored = await language.findByRole('textbox', { name: m.correction_value() });
    await waitFor(() => expect(restored).toHaveFocus());
    await expect(restored).toHaveValue('ja');
    await expect(language.getByRole('textbox', { name: m.correction_url() })).toHaveValue(sourceUrl);
    await expect(input).toHaveValue('https://example.test/summer');
    await expectSelectValue(field, '');
    await expectSelectValue(part, '');
    await expect(canvas.queryByRole('button', { name: m.catalogue_create_submit() })).toBeNull();
    await expect(canvas.getByRole('button', { name: m.rw_catalogue_review() })).toBeEnabled();
  },
};
export const IndependentSelectorsRtl: Story = {
  ...IndependentSelectors,
  args: { ...IndependentSelectors.args, direction: 'rtl' },
};
export const LongClassificationRtl: Story = {
  ...LongClassification,
  args: { ...LongClassification.args, direction: 'rtl' },
};
export const AddonCompatibilityRtl: Story = {
  ...AddonCompatibility,
  args: { mode: 'addon', direction: 'rtl' },
};
