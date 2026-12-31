import { CatalogueCreatePage } from '../../../features/catalogue/create-subject-layout';
import { catalogueContributor } from '../../../kernel/fake/catalogue-actions';
import { gameCreatePath, type GameCreation } from '../../../features/catalogue/game-create-path';
import { visualNovelGenre } from '../../../kernel/fixtures/game-genres';
import { inspectCorrectionIdentity } from '../../support/correction-identity';
import { game } from '../../../kernel/fixtures/game-showcase';
import { subjectHref } from '../../../subject/subject-href';
import { chooseSelectValue } from '../../support/select-option';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { useMemo } from 'react';
import { pickText } from '@rezics/composition';
import { SpecialistVisit } from '../../../features/catalogue/specialist-visit';
import { GameProfile } from '../../../features/catalogue/game-profile-view';
import {
  gameId,
  gameCreatorId,
  gamePlatformId,
  gameWorkId,
  gameAddonId,
  gameProfileFixture,
  type GameScenario,
} from '../../../kernel/fake/catalogue-game-profile';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime';
import { AppShell } from '../../../shell/shell';
import { PageStory, PatternStory } from '../../page';
import definitions from '../../../kernel/recorded/definitions-release.json';

function GameStory({
  scenario = 'ready',
  correction = false,
  creation = 'game',
  type = 'schema:VideoGame',
  signedOut = false,
  longIdentity = false,
}: {
  scenario?: GameScenario;
  correction?: boolean;
  creation?: GameCreation;
  type?: string;
  signedOut?: boolean;
  longIdentity?: boolean;
}) {
  const locale = getLocale();
  const fixture = useMemo(() => {
    const value = gameProfileFixture(scenario, locale, correction, type);
    if (longIdentity) {
      value.publicRead.subject.labels = {
        en:
          'The Lantern Game — an extensively documented original work with a very long unbroken title ' +
          'Lantern'.repeat(24),
        ar: 'لعبة الفانوس ذات الاسم الطويل والمراجع الكاملة',
      };
      value.publicRead.subject.descriptions = {
        en: 'A constructed long description for wrapping and complete term disclosure. '.repeat(5),
        fr: 'Description sans nom français, conservée intégralement.',
      };
      value.publicRead.subject.aliases = {
        en: ['The complete alternative title ' + 'Lantern'.repeat(20)],
        ja: ['灯りのゲームの別名'],
      };
      value.release.types[type]!.labels = {
        en: 'An unusually long released game kind label ' + 'Catalogue'.repeat(24),
      };
    }
    return value;
  }, [scenario, locale, correction, type, longIdentity]);
  const editor = (
    <GameProfile
      {...(correction ? { id: gameId } : { creation })}
      locale={locale}
      session={signedOut ? 'signed-out' : 'signed-in'}
      transport={fixture.transport}
      onNavigate={() => {}}
      search={async () => [
        {
          id: visualNovelGenre.id,
          title: pickText(visualNovelGenre.labels, locale).text,
          types: ['skos:Concept'],
          typeLabel: '',
          cover: null,
        },
        { id: gameCreatorId, title: 'Example writer', types: ['schema:Person'], typeLabel: '', cover: null },
        { id: gamePlatformId, title: 'Example platform', types: ['skos:Concept'], typeLabel: '', cover: null },
        {
          id: '00000000-0000-4000-8000-00000000f105',
          title: 'Copper console',
          types: ['skos:Concept'],
          typeLabel: 'Console',
          year: 2018,
          cover: null,
        },
        { id: gameAddonId, title: 'Harbor: Northern lights', types: ['wd:Q209163'], typeLabel: '', cover: null },
        { id: gameWorkId, title: 'The Lantern Work', types: ['schema:VideoGame'], typeLabel: '', cover: null },
      ]}
    />
  );
  return (
    <PatternStory
      path={correction ? `/subjects/${gameId}/the-lantern-game/game` : gameCreatePath(creation)}
      visitor={signedOut ? 'Signed Out' : 'Signed In'}
    >
      <AppShell>
        {correction ? (
          <SpecialistVisit>{editor}</SpecialistVisit>
        ) : (
          <CatalogueCreatePage locale={locale}>{editor}</CatalogueCreatePage>
        )}
      </AppShell>
    </PatternStory>
  );
}
const meta = {
  title: 'Catalogue/Games/Game Editor',
  id: 'pages-catalogue-game-and-visual-novel-work-editor',
  component: GameStory,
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
          'Create a game with optional genres, an add-on or a game release. The visual novel shortcut opens the game draft with an editable genre from the reviewed vocabulary. Fixtures model the ordinary disclosure, creation and proposal requests.',
      },
    },
  },
} satisfies Meta<typeof GameStory>;
export default meta;
type Story = StoryObj<typeof meta>;
async function fill(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await canvas.findByRole('combobox', { name: m.catalogue_create_type() });
  await userEvent.type(canvas.getByRole('textbox', { name: m.catalogue_create_label() }), 'The Lantern Game');
  return canvas;
}
export const Ready: Story = {};
export const Loading: Story = { args: { scenario: 'loading' } };
export const Empty: Story = { args: { scenario: 'empty' } };
export const SignedOut: Story = { args: { signedOut: true } };
export const PublicGameRoute: Story = {
  globals: { locale: 'en' },
  render: () => <PageStory visitor="Signed Out" path={`${subjectHref(game, getLocale()).href}/game`} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const heading = await canvas.findByRole('heading', { name: game.label, level: 1 });
    await expect(heading).toBeVisible();
    const link = await within(heading.closest('article')!).findByRole('link', { name: m.game_profile_facts() });
    await expect(new URL(link.getAttribute('href')!, 'https://example.test').searchParams.get('return_to')).toContain(
      `${subjectHref(game, getLocale()).href}/game`,
    );
    const classification = canvas.getByRole('link', { name: m.game_profile_classification() });
    const entry = new URL(classification.getAttribute('href')!, 'https://example.test');
    expect(entry.pathname).toBe('/auth/sign-in');
    expect(entry.searchParams.get('return_to')).toContain('/game#correction-task-classification');
    await expect(canvasElement.querySelector('[data-slot="specialist-task"]')).toBeNull();
  },
};
export const ContinuePlatforms: Story = {
  globals: { locale: 'en' },
  render: () => (
    <PageStory
      visitor="Signed In"
      path={subjectHref(game, getLocale()).href + '/game#correction-task-classification'}
    />
  ),
  play: async ({ canvasElement }) => {
    const task = await within(canvasElement).findByText(m.game_profile_classification(), { selector: 'summary' });
    await waitFor(() => expect(task).toHaveFocus());
    expect(task.closest('details')).not.toHaveAttribute('open');
  },
};
export const Correction: Story = { args: { correction: true } };
export const VisualNovel: Story = {
  render: () => (
    <PageStory
      path={gameCreatePath('visual-novel')}
      visitor="Signed In"
      accountId={catalogueContributor}
      prepareSessionOnEntry
    />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(() => expect(canvas.getByRole('button', { name: m.game_visual_novel_selected() })).toBeEnabled());
    const label = pickText(definitions.release.properties['schema:genre'].labels, getLocale()).text;
    const row = within(canvas.getByRole('heading', { name: label }).closest('section')!);
    await expect(row.getByRole('combobox', { name: label })).toHaveValue(
      pickText(visualNovelGenre.labels, getLocale()).text,
    );
  },
};
export const VisualNovelUnavailable: Story = { args: { creation: 'visual-novel', scenario: 'genre-unavailable' } };
export const GameRelease: Story = { args: { creation: 'release' } };
export const ReleaseCorrection: Story = { args: { correction: true, type: 'wd:Q20631656' } };
export const AddOn: Story = { args: { correction: true, type: 'wd:Q209163' } };
export const Unavailable: Story = { args: { scenario: 'unavailable' } };
export const Concealed: Story = { args: { correction: true, scenario: 'concealed' } };
export const Created: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await fill(canvasElement);
    await chooseSelectValue(canvas.getByRole('combobox', { name: m.character_add_fact() }), 'schema:gamePlatform');
    await userEvent.click(canvas.getByRole('button', { name: m.correction_add() }));
    const label = pickText(definitions.release.properties['schema:gamePlatform'].labels, getLocale()).text;
    const row = within(canvas.getByRole('heading', { name: label }).closest('section')!);
    await userEvent.type(row.getByRole('combobox', { name: label }), 'Example platform');
    await userEvent.click(
      await within(canvasElement.ownerDocument.body).findByRole('option', { name: /Example platform/ }),
    );
    await chooseSelectValue(row.getByRole('combobox', { name: m.correction_add_qualifier() }), 'schema:inLanguage');
    await userEvent.click(row.getByRole('button', { name: m.correction_add() }));
    await userEvent.type(row.getByRole('textbox', { name: m.correction_value() }), 'ja');
    await userEvent.click(canvas.getByRole('button', { name: m.rw_catalogue_review() }));
    await expect(canvasElement.querySelector('[data-game-create-review]')).not.toBeNull();
    await userEvent.click(canvas.getByRole('button', { name: m.catalogue_create_submit() }));
    await expect(await canvas.findByText(m.catalogue_create_created())).toBeVisible();
    await expect(canvas.getByRole('link', { name: m.catalogue_create_open() })).toHaveAttribute(
      'href',
      `/en/subjects/${gameId}/the-lantern-game`.replace('/en/', `/${getLocale()}/`),
    );
  },
};
export const Retry: Story = {
  args: { scenario: 'uncertain' },
  play: async ({ canvasElement }) => {
    const canvas = await fill(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: m.rw_catalogue_review() }));
    await expect(canvasElement.querySelector('[data-game-create-review]')).not.toBeNull();
    await userEvent.click(canvas.getByRole('button', { name: m.catalogue_create_submit() }));
    await expect(await canvas.findByText(m.catalogue_create_uncertain())).toBeVisible();
    await expect(canvas.getByRole('textbox', { name: m.catalogue_create_label() })).toHaveValue('The Lantern Game');
    await userEvent.click(canvas.getByRole('button', { name: m.catalogue_create_retry() }));
    await expect(await canvas.findByText(m.catalogue_create_created())).toBeVisible();
  },
};
async function refused(canvasElement: HTMLElement) {
  const canvas = await fill(canvasElement);
  await userEvent.click(canvas.getByRole('button', { name: m.rw_catalogue_review() }));
  await expect(canvasElement.querySelector('[data-game-create-review]')).not.toBeNull();
  await userEvent.click(canvas.getByRole('button', { name: m.catalogue_create_submit() }));
  await expect(await canvas.findByRole('alert')).toBeVisible();
  await expect(canvas.getByRole('textbox', { name: m.catalogue_create_label() })).toHaveValue('The Lantern Game');
}
export const Denied: Story = { args: { scenario: 'denied' }, play: ({ canvasElement }) => refused(canvasElement) };
export const Invalid: Story = { args: { scenario: 'invalid' }, play: ({ canvasElement }) => refused(canvasElement) };
export const Conflict: Story = { args: { scenario: 'conflict' }, play: ({ canvasElement }) => refused(canvasElement) };
export const ReaderUnavailable: Story = {
  args: { scenario: 'reader-unavailable' },
  play: async ({ canvasElement }) => {
    const canvas = await fill(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: m.rw_catalogue_review() }));
    await expect(canvasElement.querySelector('[data-game-create-review]')).not.toBeNull();
    await userEvent.click(canvas.getByRole('button', { name: m.catalogue_create_submit() }));
    await expect(await canvas.findByText(m.catalogue_create_reader_unavailable())).toBeVisible();
  },
};
export const Proposed: Story = {
  args: { correction: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const name = m.game_profile_classification();
    const [summary] = await canvas.findAllByText(name, { selector: 'summary' });
    const article = summary!.closest('article')!;
    const view = canvasElement.ownerDocument.defaultView;
    if (!view) throw new Error('Game profile story requires a browser window.');
    const viewportWidth = view.innerWidth;
    const coarsePointer = view.matchMedia('(pointer: coarse)').matches;
    const largeTouchTargets = viewportWidth <= 639 && coarsePointer;
    const bounds = article.getBoundingClientRect();
    const contained = async (element: HTMLElement) => {
      const rect = element.getBoundingClientRect();
      await expect(element).toBeVisible();
      await expect(rect.left).toBeGreaterThanOrEqual(bounds.left);
      await expect(rect.right).toBeLessThanOrEqual(bounds.right);
      await expect(element.scrollWidth).toBeLessThanOrEqual(element.clientWidth + 1);
      await expect(element.scrollHeight).toBeLessThanOrEqual(element.clientHeight + 1);
    };
    const target = async (element: HTMLElement) => {
      await contained(element);
      if (largeTouchTargets) {
        await expect(element.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
        await expect(element.getBoundingClientRect().width).toBeGreaterThanOrEqual(44);
      }
    };
    const navigation = article.querySelector('nav');
    if (!navigation) throw new Error('Game profile navigation is missing.');
    await contained(navigation);
    const publicProfile = within(article.querySelector('h1')!).getByRole('link');
    const reload = within(article).getByRole('button', { name: m.game_profile_refresh() });
    await contained(publicProfile);
    await contained(reload);
    const factsSummary = article.querySelector<HTMLElement>('[data-slot="specialist-task"] > summary');
    if (!factsSummary) throw new Error('Game profile facts disclosure is missing.');
    await target(factsSummary);
    await target(summary!);

    await userEvent.click(summary!);
    await expect(summary!.closest('details')).toHaveAttribute('open', '');

    const region = within(summary!.closest('details')!);
    const platformLabel = pickText(definitions.release.properties['schema:gamePlatform'].labels, getLocale()).text;
    const platform = within(region.getByRole('heading', { name: platformLabel }).closest('section')!);
    await target(platform.getByRole('button', { name: m.facts_edit_field() }));
    await target(region.getAllByRole('button', { name: m.facts_add_value() })[0]!);
    await target(region.getByRole('button', { name: m.facts_submit() }));
    await userEvent.click(platform.getByRole('button', { name: m.facts_edit_field() }));
    const value = platform.getByRole('textbox', { name: m.correction_value() });
    await userEvent.clear(value);
    await userEvent.type(value, 'fr');
    await userEvent.click(region.getByRole('button', { name: m.facts_submit() }));
    await expect(await platform.findByText(m.correction_proposed())).toBeVisible();
    const review = platform.getByRole('button', { name: m.correction_review() });
    await target(review);
    await userEvent.click(review);
    await expect(await canvas.findByRole('heading', { name: m.candidate_proposed() })).toBeVisible();
  },
};
export const Stale: Story = {
  args: { correction: true, scenario: 'stale' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const [summary] = await canvas.findAllByText(m.game_profile_classification(), { selector: 'summary' });
    await userEvent.click(summary!);
    const region = within(summary!.closest('details')!);
    const platformLabel = pickText(definitions.release.properties['schema:gamePlatform'].labels, getLocale()).text;
    const platform = within(region.getByRole('heading', { name: platformLabel }).closest('section')!);
    await userEvent.click(platform.getByRole('button', { name: m.facts_edit_field() }));
    const value = platform.getByRole('textbox', { name: m.correction_value() });
    await userEvent.clear(value);
    await userEvent.type(value, 'fr');
    await userEvent.click(region.getByRole('button', { name: m.facts_submit() }));
    await expect(await platform.findByText(m.correction_stale())).toBeVisible();
  },
};

// UNRUN illustrative correction states; these use the default production composition and existing request seam.
export const CorrectionLongIdentity: Story = {
  args: { correction: true, longIdentity: true },
  play: ({ canvasElement }) => inspectCorrectionIdentity(canvasElement, gameId, 'schema:VideoGame'),
};
export const CorrectionSignedOut: Story = { args: { correction: true, signedOut: true } };
export const CorrectionLoading: Story = { args: { correction: true, scenario: 'loading' } };
export const CorrectionUnavailable: Story = { args: { correction: true, scenario: 'unavailable' } };
async function correctionFailure(canvasElement: HTMLElement, message: string) {
  const canvas = within(canvasElement);
  const [summary] = await canvas.findAllByText(m.game_profile_classification(), { selector: 'summary' });
  await userEvent.click(summary!);
  const region = within(summary!.closest('details')!);
  const platformLabel = pickText(definitions.release.properties['schema:gamePlatform'].labels, getLocale()).text;
  const field = within(region.getByRole('heading', { name: platformLabel }).closest('section')!);
  await userEvent.click(field.getByRole('button', { name: m.facts_edit_field() }));
  const value = field.getByRole('textbox', { name: m.correction_value() });
  await userEvent.clear(value);
  await userEvent.type(value, 'fr');
  await userEvent.click(region.getByRole('button', { name: m.facts_submit() }));
  await expect(await field.findByText(message)).toBeVisible();
  await expect(value).toHaveValue('fr');
}
export const CorrectionDenied: Story = {
  args: { correction: true, scenario: 'denied' },
  play: ({ canvasElement }) => correctionFailure(canvasElement, m.correction_denied()),
};
export const CorrectionUncertain: Story = {
  args: { correction: true, scenario: 'uncertain' },
  // The existing classification editor presents a lost response with its generic failure message.
  play: ({ canvasElement }) => correctionFailure(canvasElement, m.correction_unavailable()),
};
