import { visitedPageName } from '../../support/visited-page-name';
import { sampleImageFile } from '../../../../../../fixtures/storybook/images';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { catalogueContributor } from '../../../kernel/fake/catalogue-actions';
import definitions from '../../../kernel/recorded/definitions-release.json';
import { openResourceDetails } from '../../support/resource-details';
import {
  chooseSelectOptionByName,
  chooseSelectValue,
  expectSelectOptionAvailability,
} from '../../support/select-option';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { pickText } from '@rezics/composition';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import { useEffect, useMemo } from 'react';
import { modelFile } from './asset-intake-files';
import { RelatedWorkCreate } from '../../../features/catalogue/related-work-handoff-view';
import { catalogueIntakeFixture } from './catalogue-create-fixture';
import { clearMangaStory, selectMangaStory } from '../../../kernel/fake/catalogue-manga-profile';
import { catalogueCreatedId, type CreateScenario } from '../../../kernel/fake/catalogue-create';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { AppShell } from '../../../shell/shell';
import { subjectHref } from '../../../subject/subject-href';
import { PageStory, PatternStory } from '../../page';

function CreateStory({
  scenario = 'ready',
  initialType,
  refreshUnavailable = false,
  onFixture,
  guard,
}: {
  onFixture?: (fixture: ReturnType<typeof catalogueIntakeFixture>) => void;
  scenario?: CreateScenario;
  refreshUnavailable?: boolean;
  guard?: 'gate' | 'outage' | 'long' | 'matches' | 'series';
  editor?: string;
  initialType?: string;
  example?: 'model' | 'sprite' | 'art';
}) {
  const locale = getLocale();
  const fixture = useMemo(
    () => catalogueIntakeFixture(scenario, locale, refreshUnavailable, guard),
    [scenario, locale, refreshUnavailable, guard],
  );
  useEffect(() => onFixture?.(fixture), [fixture, onFixture]);
  return (
    <PatternStory path="/catalogue/new" visitor={scenario === 'signed-out' ? 'Signed Out' : 'Signed In'}>
      <AppShell>
        <RelatedWorkCreate
          key={`${scenario}:${locale}:${guard}:${initialType}`}
          initialType={initialType}
          locale={locale}
          session={scenario === 'signed-out' ? 'signed-out' : 'signed-in'}
          transport={fixture.transport}
          identityIntake={fixture.identityIntake}
          reader="story"
          readerLive={() => true}
          onNavigate={() => {
            /* Keep the confirmed ordinary-reader link reviewable in this story. */
          }}
        />
      </AppShell>
    </PatternStory>
  );
}

const meta = {
  title: 'Catalogue/Changes and Corrections/Create Subject',
  id: 'pages-catalogue-create-subject',
  component: CreateStory,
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
          'Enter the routed directory, choose a specialist editor and return. The request-backed examples use the same creation renderer with recorded Types, an explicit identity check and separate review and confirmation. Compare phone390 and desktop1280.',
      },
    },
  },
} satisfies Meta<typeof CreateStory>;
export default meta;
type Story = StoryObj<typeof meta>;

async function chooseType(canvasElement: HTMLElement, id = 'wd:Q2095') {
  const canvas = within(canvasElement);
  await chooseSelectOptionByName(
    await canvas.findByRole('combobox', { name: m.catalogue_create_type_search_mode() }),
    m.catalogue_create_type_exact_id(),
  );
  await userEvent.type(await canvas.findByRole('textbox', { name: m.catalogue_create_type_search() }), id + '{Enter}');
  const select = await canvas.findByText(m.catalogue_create_type_select());
  select.focus();
  await userEvent.keyboard('{Enter}');
  await waitFor(() => expect(canvas.getByRole('button', { name: m.rw_catalogue_change() })).toHaveFocus());
  return canvas;
}
type Canvas = ReturnType<typeof within>;
async function checkIdentity(canvas: Canvas) {
  await userEvent.click(await canvas.findByRole('button', { name: m.identity_intake_search() }));
  await userEvent.click(await canvas.findByRole('button', { name: m.identity_intake_continue() }));
}
async function enterTerms(canvas: Canvas) {
  await userEvent.type(canvas.getByRole('textbox', { name: m.catalogue_create_language() }), 'en');
  await userEvent.type(canvas.getByRole('textbox', { name: m.catalogue_create_label() }), 'Red bean paste');
  await userEvent.type(
    canvas.getByRole('textbox', { name: m.catalogue_create_description() }),
    'Sweet paste made from adzuki beans',
  );
  await userEvent.type(canvas.getByRole('textbox', { name: m.catalogue_create_aliases() }), 'Anko');
}
async function fill(canvasElement: HTMLElement) {
  const canvas = await chooseType(canvasElement);
  await enterTerms(canvas);
  await checkIdentity(canvas);
  await waitFor(() => expect(canvas.getByRole('button', { name: m.rw_catalogue_review() })).toBeEnabled());
  return canvas;
}
async function reviewDraft(canvas: Canvas) {
  await userEvent.click(canvas.getByRole('button', { name: m.rw_catalogue_review() }));
  await canvas.findByRole('region', { name: m.catalogue_create_review_title() });
}
async function submit(canvasElement: HTMLElement) {
  const canvas = await fill(canvasElement);
  await reviewDraft(canvas);
  await userEvent.click(canvas.getByRole('button', { name: m.catalogue_create_submit() }));
  return canvas;
}

const observeCreation = () => fn<(fixture: ReturnType<typeof catalogueIntakeFixture>) => void>();

async function assetDraft(canvasElement: HTMLElement, kind: 'model' | 'sprite' | 'art') {
  const canvas = within(canvasElement);
  const page = within(canvasElement.ownerDocument.body);
  await userEvent.click(await canvas.findByRole('button', { name: m.rw_catalogue_asset_version() }));
  const name = kind === 'model' ? 'Tide surface' : kind === 'sprite' ? 'Beacon frames' : 'Beacon illustration';
  await userEvent.type(await canvas.findByRole('textbox', { name: m.catalogue_create_language() }), 'en');
  await userEvent.type(canvas.getByRole('textbox', { name: m.catalogue_create_label() }), name + ' 1.2');
  await checkIdentity(canvas);

  const file = await canvas.findByLabelText(m.asset_intake_choose());
  const open = async (example: File) => {
    await userEvent.upload(file, example);
    const panel = await page.findByRole('dialog', { name: m.asset_intake_review() });
    const form = within(panel);
    await form.findByRole('button', { name: m.asset_intake_apply() });
    await expect(panel).not.toHaveTextContent('private');
    return form;
  };
  const closed = () => waitFor(() => expect(page.queryByRole('dialog', { name: m.asset_intake_review() })).toBeNull());
  if (kind === 'model') {
    const warning = await open(modelFile(true));
    await expect(warning.getByRole('alert')).toHaveTextContent(m.asset_intake_outside());
    await expect(warning.getByRole('alert')).toHaveTextContent(m.asset_intake_extension());
    await userEvent.click(warning.getByRole('button', { name: m.action_cancel() }));
    await closed();
    await expect(canvas.queryByRole('textbox', { name: m.correction_amount() })).toBeNull();
  }
  const panel = await open(
    kind === 'model'
      ? modelFile()
      : await sampleImageFile(kind === 'sprite' ? 'intake-sprite.png' : 'intake-still.png', 'private-beacon.png'),
  );
  await expect(panel.queryByRole('alert')).toBeNull();
  if (kind === 'model') {
    await expect(panel.getByText(m.asset_intake_model())).toBeVisible();
    await expect(panel.getByText('30048')).toBeVisible();
  }
  await userEvent.type(panel.getByRole('textbox', { name: m.asset_intake_version() }), '1.2');
  await expect(panel.queryByRole('textbox', { name: m.asset_media_cols() })).toBeNull();
  if (kind === 'sprite') {
    const type = panel.getAllByRole('combobox').find((item) => item.textContent?.includes(m.rw_catalogue_code_art()))!;
    await chooseSelectOptionByName(type, m.rw_catalogue_code_sprite());
    await userEvent.type(panel.getByRole('textbox', { name: m.asset_media_cols() }), '4');
    await expect(panel.getByRole('button', { name: m.asset_intake_apply() })).toBeDisabled();
    await userEvent.type(panel.getByRole('textbox', { name: m.asset_media_rows() }), '2');
    await expect(panel.getByRole('status')).toHaveTextContent(m.asset_search_cell({ width: 32, height: 32 }));
    await chooseSelectOptionByName(panel.getByRole('combobox', { name: m.asset_search_format() }), 'PNG');
  }
  return { canvas, panel, closed, open, name };
}

export const AssetFileDetails: Story = {
  name: 'Review local model or image details',
  args: { example: 'sprite' },
  argTypes: { example: { control: 'select', options: ['sprite', 'model', 'art'] } },
  play: async ({ canvasElement, args }) => {
    await assetDraft(canvasElement, args.example ?? 'sprite');
  },
};

function assetJourney(kind: 'model' | 'sprite' | 'art'): Story {
  return {
    tags: ['!dev', 'interaction'],
    args: { onFixture: observeCreation() },
    play: async ({ canvasElement, args }) => {
      const { canvas, panel, closed, open, name } = await assetDraft(canvasElement, kind);
      const observed = args.onFixture as ReturnType<typeof observeCreation>;
      const posts = () => observed.mock.calls.at(-1)![0].calls.filter((call) => call.method === 'POST');
      await userEvent.click(panel.getByRole('button', { name: m.asset_intake_apply() }));
      await closed();
      const amounts = canvas.getAllByRole('textbox', { name: m.correction_amount() });
      const digits = kind === 'model' ? ['30048'] : kind === 'sprite' ? ['128', '64', '4', '2'] : ['128', '64'];
      await expect(amounts.map((input) => (input as HTMLInputElement).value)).toEqual(digits);
      for (const [index, amount] of amounts.entries()) {
        await expect(amount).toHaveAttribute('inputmode', 'numeric');
        await userEvent.clear(amount);
        await userEvent.type(amount, digits[index]!);
      }
      if (kind === 'model') {
        const conflict = await open(await sampleImageFile('intake-sprite.png', 'private-beacon.png'));
        await expect(conflict.getByRole('alert')).toHaveTextContent(m.asset_intake_blocked());
        await expect(conflict.getByRole('button', { name: m.asset_intake_apply() })).toBeDisabled();
        await userEvent.click(conflict.getByRole('button', { name: m.action_cancel() }));
        await closed();
      }
      await reviewDraft(canvas);
      const review = canvas.getByRole('region', { name: m.catalogue_create_review_title() });
      await expect(review).not.toHaveTextContent('private');
      await expect(review).toHaveTextContent(
        kind === 'model' ? 'GLB (glTF) · model/gltf-binary' : kind === 'sprite' ? 'PNG' : 'PNG · image/png',
      );
      await expect(posts()).toHaveLength(0);
      await userEvent.click(canvas.getByRole('button', { name: m.catalogue_create_submit() }));
      await waitFor(() => expect(posts()).toHaveLength(1));
      const statement = (id: string, content: unknown) => [
        { property: { id }, value: { type: 'value', content }, qualifiers: [], references: [], rank: 'normal' },
      ];
      const count = (id: string, amount: string, unit = '1') => statement(id, { amount, unit });
      const pixel = 'https://rezics.com/vocab/pixel';
      const body = posts()[0]!.body;
      await expect(body).toEqual({
        type: 'rezics:AssetVersion',
        labels: { en: name + ' 1.2' },
        descriptions: {},
        aliases: {},
        statements: {
          'rezics:assetKind': statement('rezics:assetKind', kind),
          'schema:encodingFormat': statement(
            'schema:encodingFormat',
            kind === 'model' ? 'model/gltf-binary' : kind === 'sprite' ? 'PNG' : 'image/png',
          ),
          'rezics:versionLabel': statement('rezics:versionLabel', '1.2'),
          ...(kind === 'model'
            ? { 'rezics:triangleCount': count('rezics:triangleCount', '+30048') }
            : {
                'rezics:pixelWidth': count('rezics:pixelWidth', '+128', pixel),
                'rezics:pixelHeight': count('rezics:pixelHeight', '+64', pixel),
              }),
          ...(kind === 'sprite'
            ? {
                'rezics:spriteColumns': count('rezics:spriteColumns', '+4'),
                'rezics:spriteRows': count('rezics:spriteRows', '+2'),
              }
            : {}),
        },
      });
    },
  };
}
export const LocalModel = assetJourney('model');
export const LocalSprite = assetJourney('sprite');
export const LocalIllustration = assetJourney('art');

export const VideoWork: Story = {
  name: 'Create a video work',
  args: { initialType: 'rezics:VideoWork' },
};

export const StandaloneVideo: Story = {
  tags: ['!dev', 'interaction'],
  args: { initialType: 'rezics:VideoWork', onFixture: observeCreation() },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const observed = args.onFixture as ReturnType<typeof observeCreation>;
    const posts = () => observed.mock.calls.at(-1)![0].calls.filter((call) => call.method === 'POST');
    const regular = await canvas.findByRole('radio', { name: m.work_role_video() });
    await expect(regular).toBeChecked();
    const standalone = canvas.getByRole('radio', { name: m.work_role_standalone() });
    await userEvent.click(standalone);
    await userEvent.type(canvas.getByRole('textbox', { name: m.catalogue_create_language() }), 'en');
    await userEvent.type(canvas.getByRole('textbox', { name: m.catalogue_create_label() }), 'Waves on Clay');
    await checkIdentity(canvas);
    await reviewDraft(canvas);
    const review = () => within(canvas.getByRole('region', { name: m.catalogue_create_review_title() }));
    const choice = review().getByText(m.work_role_standalone());
    await userEvent.click(within(choice.parentElement!).getByRole('button'));
    await expect(standalone).toHaveFocus();
    await userEvent.click(regular);
    await reviewDraft(canvas);
    await expect(review().queryByText(m.work_role_standalone())).toBeNull();
    await expect(review().getByText(m.catalogue_create_review_terms_only())).toBeVisible();
    await userEvent.click(standalone);
    await reviewDraft(canvas);
    await expect(posts()).toHaveLength(0);
    await userEvent.click(canvas.getByRole('button', { name: m.catalogue_create_submit() }));
    await waitFor(() => expect(posts()).toHaveLength(1));
    await expect(posts()[0]!.body).toMatchObject({
      type: 'rezics:VideoWork',
      statements: { 'rezics:videoForm': [{ value: { type: 'value', content: 'standalone' } }] },
    });
  },
};

export const CitedWatchLinks: Story = {
  tags: ['!dev', 'interaction'],
  args: { onFixture: observeCreation() },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const observed = args.onFixture as ReturnType<typeof observeCreation>;
    const posts = () => observed.mock.calls.at(-1)![0].calls.filter((call) => call.method === 'POST');
    await userEvent.click(await canvas.findByRole('button', { name: m.rw_catalogue_video() }));
    await userEvent.type(await canvas.findByRole('textbox', { name: m.catalogue_create_language() }), 'en');
    await userEvent.type(canvas.getByRole('textbox', { name: m.catalogue_create_label() }), 'Harbour Lights');
    await checkIdentity(canvas);
    const add = canvas.getByRole('button', { name: m.rw_catalogue_watch_add() });
    const destination = (host: string) => 'https://' + host + '.example/watch';
    const citation = (host: string) => 'https://' + host + '.example/news';
    for (const [index, host] of ['studio', 'festival'].entries()) {
      await userEvent.click(add);
      const url = canvas.getAllByRole('textbox', { name: m.correction_url() })[index]!;
      await expect(url).toHaveFocus();
      await userEvent.type(url, destination(host));
      if (!index) {
        await userEvent.click(canvas.getByRole('button', { name: m.rw_catalogue_review() }));
        await expect(await canvas.findByText((text) => text.includes(m.rw_catalogue_watch_cite()))).toBeVisible();
      }
      await userEvent.type(canvas.getAllByRole('textbox', { name: m.relation_citation() })[index]!, citation(host));
      if (!index) {
        await chooseSelectValue(
          canvas.getByRole('combobox', { name: m.correction_add_qualifier() }),
          'rezics:watchStatus',
        );
        await userEvent.click(canvas.getByRole('button', { name: m.correction_add() }));
        await chooseSelectOptionByName(
          canvas.getByRole('combobox', { name: m.correction_value() }),
          m.work_role_official(),
        );
      }
    }
    await reviewDraft(canvas);
    await expect(posts()).toHaveLength(0);
    await userEvent.click(canvas.getByRole('button', { name: m.catalogue_create_submit() }));
    await waitFor(() => expect(posts()).toHaveLength(1));
    await expect(posts()[0]!.body).not.toHaveProperty('statements.rezics:videoForm');
    const part = (id: string, content: string) => ({ property: { id }, value: { type: 'value', content } });
    await expect(posts()[0]!.body).toMatchObject({
      type: 'rezics:VideoWork',
      statements: {
        'rezics:watchUrl': ['studio', 'festival'].map((host, index) => ({
          ...part('rezics:watchUrl', destination(host)),
          qualifiers: index ? [] : [part('rezics:watchStatus', 'official')],
          references: [{ parts: [part('schema:url', citation(host))] }],
        })),
      },
    });
  },
};

export const Ready: Story = {
  render: () => (
    <PageStory path="/catalogue/new" visitor="Signed In" accountId={catalogueContributor} prepareSessionOnEntry />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const directory = await canvas.findByRole('navigation', { name: m.rw_catalogue_choices() });
    await expect(await canvas.findByText(m.identity_intake_authority_allowed())).toBeVisible();
    const choices = within(directory);
    await expect(choices.getAllByRole('list')).toHaveLength(4);
    await expect(choices.getByRole('link', { name: m.rw_catalogue_visual_novel() })).toHaveAttribute(
      'href',
      `/${getLocale()}/catalogue/game?genre=visual-novel`,
    );
    await expect(canvas.queryByRole('textbox', { name: m.catalogue_create_label() })).toBeNull();
    for (const link of choices.getAllByRole('link')) {
      await expect(link.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
    }
    await expect(directory.scrollWidth).toBeLessThanOrEqual(directory.clientWidth + 1);
  },
};
export const Event: Story = { args: { initialType: 'schema:Event' } };
export const ApplicationRelease: Story = {
  render: () => (
    <PageStory path="/catalogue/new" visitor="Signed In" accountId={catalogueContributor} prepareSessionOnEntry />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const entry = await canvas.findByRole('button', { name: m.rw_catalogue_software_release() });
    await expect(await canvas.findByText(m.identity_intake_authority_allowed())).toBeVisible();
    entry.focus();
    await userEvent.keyboard('{Enter}');
    const fields = await canvas.findByRole('combobox', { name: m.correction_add() });
    await expectSelectOptionAvailability(fields, 'rezics:releaseOfSoftware', true);
    const meaning = pickText(definitions.release.types['rezics:SoftwareRelease'].descriptions, getLocale());
    await expect(canvas.getByText(meaning.text)).toBeVisible();
  },
};
export const ChooseMangaAndReturn: Story = {
  beforeEach: () => {
    selectMangaStory('ready', getLocale());
    return () => clearMangaStory();
  },
  render: () => (
    <PageStory path="/catalogue/new" visitor="Signed In" accountId={catalogueContributor} prepareSessionOnEntry />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const link = await canvas.findByRole('link', { name: m.rw_catalogue_manga() });
    link.focus();
    await userEvent.keyboard('{Enter}');
    await expect(await canvas.findByRole('heading', { name: m.manga_title(), level: 1 })).toBeVisible();
    await expect(await canvas.findByRole('textbox', { name: m.catalogue_create_label() })).toBeVisible();
    const back = canvas.getByRole('link', { name: m.rw_catalogue_choices() });
    await expect(back).toHaveAttribute('href', `/${getLocale()}/catalogue/new`);
    await userEvent.click(back);
    await expect(await canvas.findByRole('navigation', { name: m.rw_catalogue_choices() })).toBeVisible();
  },
};
export const StandaloneEditor: Story = {
  args: { editor: 'literary' },
  argTypes: {
    editor: {
      control: 'select',
      options: [
        'literary',
        'manga',
        'story-arc',
        'character',
        'screen',
        'game',
        'addon',
        'people',
        'concept',
        'recipe',
        'album',
        'music-context',
        'file',
      ],
    },
  },
  render: ({ editor }) => (
    <PageStory
      path={`/catalogue/${editor}`}
      visitor="Signed In"
      accountId={catalogueContributor}
      prepareSessionOnEntry
    />
  ),
  play: async ({ canvasElement }) => {
    const back = await within(canvasElement).findByRole('link', { name: m.rw_catalogue_choices() });
    await expect(back).toHaveAttribute('href', `/${getLocale()}/catalogue/new`);
    await expect(back.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
  },
};
export const ExpiredRelatedWork: Story = {
  render: () => (
    <PageStory
      path="/catalogue/new?relatedWorkHandoff=00000000-0000-4000-8000-000000000099"
      visitor="Signed In"
      prepareSessionOnEntry
    />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText(m.related_work_handoff_invalid())).toHaveAttribute('role', 'alert');
    await expect(canvas.queryByRole('navigation', { name: m.rw_catalogue_choices() })).toBeNull();
    await expect(canvas.queryByRole('textbox', { name: m.catalogue_create_type_search() })).toBeNull();
    await expect(canvasElement.querySelector('#create-subject-submit')).toBeNull();
  },
};
export const SpecialistFromExactType: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await chooseType(canvasElement, 'schema:Book');
    await expect(canvas.getByRole('link', { name: m.catalogue_create_specialized_open() })).toHaveAttribute(
      'href',
      `/${getLocale()}/catalogue/literary`,
    );
    await expect(canvasElement.querySelector('#create-subject-submit')).toBeNull();
  },
};
export const LongDirectoryResult: Story = {
  args: { guard: 'long' },
  play: async ({ canvasElement }) => {
    const list = await openTypeDirectory(canvasElement);
    await expect(list.querySelector('[lang="de"]')).toBeVisible();
    await expect(list.querySelector('[lang="ja"]')).toBeVisible();
    await expect(list.scrollWidth).toBeLessThanOrEqual(list.clientWidth + 1);
  },
};
export const SameTypeName: Story = {
  args: { guard: 'series' },
  globals: { locale: 'en' },
  play: async ({ canvasElement }) => {
    const list = await openTypeDirectory(canvasElement);
    for (const meaning of ['Books published under a shared title.', 'Episodes of a TV or web series.']) {
      const name = m.catalogue_create_type_select() + ' Series · ' + meaning;
      await expect(within(list).getByRole('button', { name })).toBeVisible();
    }
    await expect(list.querySelector('code')).toBeNull();
    const canvas = within(canvasElement);
    const first = within(list).getByRole('button', { name: /Series · Books/ });
    first.focus();
    await userEvent.keyboard('{Enter}');
    const change = await canvas.findByRole('button', { name: m.rw_catalogue_change() });
    await waitFor(() => expect(change).toHaveFocus());
    await expect(change).toHaveAttribute('aria-description', 'Series · Books published under a shared title.');
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(canvas.getByRole('textbox', { name: m.catalogue_create_type_search() })).toHaveFocus());
  },
};
export const PossibleMatch: Story = {
  args: { guard: 'matches' },
  play: async ({ canvasElement }) => {
    const canvas = await chooseType(canvasElement);
    await enterTerms(canvas);
    canvas.getByRole('textbox', { name: m.catalogue_create_label() }).focus();
    await userEvent.keyboard('{Enter}');
    const matches = await canvas.findByRole('region', { name: m.identity_intake_results() });
    const links = within(matches).getAllByRole('link');
    await expect(links).toHaveLength(5);
    for (const link of links) await expect(link).toHaveAccessibleDescription(m.guide_new_tab());
    for (const [index, cue] of [
      'Sweetened adzuki bean filling',
      'こしあん',
      'A coarse paste made with whole beans',
    ].entries()) {
      const link = links[index]!;
      await expect(link).toHaveAccessibleName(new RegExp(cue));
      await expect(link.closest('article')).toHaveAccessibleName(new RegExp(cue));
      await expect(link.closest('article')!.querySelector('code')).toBeNull();
    }
    for (const link of links.slice(3)) {
      const id = link.getAttribute('href')!.match(/[a-f0-9-]{36}/)![0];
      const short = shortenIdentifier(id);
      await expect(link).toHaveAccessibleName(new RegExp(short));
      await expect(within(matches).getByText(short)).toBeVisible();
      await expect(within(matches).queryByText(id)).toBeNull();
    }
    await expect(matches.scrollWidth).toBeLessThanOrEqual(matches.clientWidth + 1);
    await expect(canvas.getByRole('button', { name: m.rw_catalogue_review() })).toBeDisabled();
  },
};

export const GateClosed: Story = {
  args: { guard: 'gate' },
  play: async ({ canvasElement }) => {
    const canvas = await chooseType(canvasElement);
    await enterTerms(canvas);
    await checkIdentity(canvas);
    await expect(canvas.getByText(m.identity_intake_authority_refused_gate())).toBeVisible();
    await expect(canvas.getByRole('button', { name: m.identity_intake_authority_retry() })).toHaveFocus();
    await expect(canvas.getByText(m.identity_intake_draft())).toBeVisible();
    await expect(canvas.getByRole('button', { name: m.rw_catalogue_review() })).toBeDisabled();
  },
};
export const SearchUnavailable: Story = {
  args: { guard: 'outage' },
  play: async ({ canvasElement }) => {
    const canvas = await chooseType(canvasElement);
    await enterTerms(canvas);
    await userEvent.click(canvas.getByRole('button', { name: m.identity_intake_search() }));
    await expect(await canvas.findByText(m.identity_intake_unavailable())).toBeVisible();
    const review = canvas.getByRole('button', { name: m.rw_catalogue_review() });
    await expect(review).toBeDisabled();
    await userEvent.click(canvas.getByRole('button', { name: m.identity_intake_unverified() }));
    await expect(review).toBeEnabled();
  },
};
async function openTypeDirectory(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await userEvent.click(await canvas.findByRole('button', { name: m.catalogue_create_type_search_action() }));
  return canvas.findByRole('list', { name: m.catalogue_create_type_results() });
}

export const SparseTypeDirectory: Story = {
  name: 'Type directory, one result per page',
  play: async ({ canvasElement }) => {
    const list = await openTypeDirectory(canvasElement);
    await expect(within(list).getAllByRole('listitem')).toHaveLength(1);
  },
};
export const LargeTypeDirectory: Story = {
  name: 'Type directory with 240 results',
  args: { scenario: 'large-directory' },
  play: async ({ canvasElement }) => {
    const list = await openTypeDirectory(canvasElement);
    await expect(within(list).getAllByRole('listitem')).toHaveLength(20);
  },
};
export const CreateMultilingualSubject: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await fill(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: m.catalogue_create_add_language() }));
    await userEvent.type(canvas.getAllByRole('textbox', { name: m.catalogue_create_language() })[1]!, 'ja');
    await userEvent.type(canvas.getAllByRole('textbox', { name: m.catalogue_create_label() })[1]!, 'あんこ');
    await reviewDraft(canvas);
    await userEvent.click(canvas.getByRole('button', { name: m.catalogue_create_submit() }));
    const link = await canvas.findByRole('link', { name: m.catalogue_create_open() });
    expect(link.getAttribute('href')).toBe(
      subjectHref(
        { id: catalogueCreatedId, label: pickText({ en: 'Red bean paste', ja: 'あんこ' }, getLocale()).text },
        getLocale(),
      ).href,
    );
    expect(canvas.queryByRole('button', { name: m.catalogue_create_submit() })).toBeNull();
  },
};
export const ReviewInitialTerms: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await fill(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: m.catalogue_create_add_language() }));
    const language = canvas.getAllByRole('textbox', { name: m.catalogue_create_language() })[1]!;
    const alias = canvas.getAllByRole('textbox', { name: m.catalogue_create_aliases() })[1]!;
    await userEvent.type(language, 'ja-JP');
    await userEvent.type(canvas.getAllByRole('textbox', { name: m.catalogue_create_label() })[1]!, 'あんこ');
    await userEvent.type(alias, '別名一{enter}別名二');
    const publish = canvas.getByRole('button', { name: m.rw_catalogue_review() });
    await userEvent.click(publish);
    const review = within(await canvas.findByRole('region', { name: m.catalogue_create_terms() }));
    const aliasButtons = () =>
      review.getAllByRole('button', { name: `${m.facts_review_open_field()} · ${m.catalogue_create_aliases()}` });
    await expect(review.getByText('別名一')).toBeVisible();
    await expect(review.getByText('別名二')).toBeVisible();
    await expect(aliasButtons()[1]!).toHaveAccessibleDescription('ja-JP');
    for (const button of review.getAllByRole('button')) {
      const bounds = button.getBoundingClientRect();
      await expect(Math.min(bounds.width, bounds.height)).toBeGreaterThanOrEqual(44);
    }
    aliasButtons()[1]!.focus();
    await userEvent.keyboard('{Enter}');
    await expect(alias).toHaveFocus();
    await userEvent.clear(language);
    await userEvent.type(language, 'ja');
    await expect(aliasButtons()[1]!).toBeDisabled();
    await expect(aliasButtons()[0]!).toBeEnabled();
    await expect(canvas.queryByRole('link', { name: m.catalogue_create_open() })).toBeNull();
    await userEvent.click(publish);
    await expect(await review.findByText('ja', { exact: true })).toBeVisible();
  },
};
export const PagedTypeSelectionRetainsDraft: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await fill(canvasElement);
    const change = canvas.getByRole('button', { name: m.rw_catalogue_change() });
    await userEvent.click(change);
    const query = canvas.getByRole('textbox', { name: m.catalogue_create_type_search() });
    await expect(query).toHaveValue('wd:Q2095');
    await chooseSelectOptionByName(
      canvas.getByRole('combobox', { name: m.catalogue_create_type_search_mode() }),
      m.catalogue_create_type_prefix(),
    );
    await userEvent.clear(query);
    await userEvent.type(query, '{Enter}');
    await userEvent.click(await canvas.findByRole('button', { name: visitedPageName('next') }));
    await userEvent.click(await canvas.findByRole('button', { name: visitedPageName('previous') }));
    await userEvent.type(query, 'no-such-type-prefix-93ff{Enter}');
    await expect(await canvas.findByText(m.catalogue_create_type_no_matches())).toBeVisible();
    await userEvent.keyboard('{Escape}');
    await expect(change).toHaveFocus();
    await expect(canvas.getByRole('textbox', { name: m.catalogue_create_label() })).toHaveValue('Red bean paste');
    await expect(canvas.getByRole('button', { name: m.rw_catalogue_review() })).toBeEnabled();
    const technical = await openResourceDetails(canvasElement, m.catalogue_creation_technical_details());
    await expect(technical.getByText('wd:Q2095')).toBeVisible();
  },
};
export const Loading: Story = {
  args: { scenario: 'loading' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: m.catalogue_create_type_search_action() }));
    expect(await canvas.findByText(m.catalogue_create_type_searching())).toBeVisible();
  },
};
export const NoMatches: Story = {
  args: { scenario: 'empty' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: m.catalogue_create_type_search_action() }));
    expect(await canvas.findByText(m.catalogue_create_type_no_matches())).toBeVisible();
  },
};
export const SignedOut: Story = {
  args: { scenario: 'signed-out' },
  play: async ({ canvasElement }) => {
    const canvas = await chooseType(canvasElement);
    await enterTerms(canvas);
    await checkIdentity(canvas);
    await expect(canvas.getByRole('button', { name: m.rw_catalogue_review() })).toBeDisabled();
    await expect(
      within(canvasElement.querySelector<HTMLFormElement>('form:has(#create-subject-submit)')!).getByRole('link', {
        name: m.account_sign_in(),
      }),
    ).toHaveAttribute('href', `/auth/sign-in?return_to=${encodeURIComponent('/' + getLocale() + '/catalogue/new')}`);
  },
};
export const Denied: Story = {
  args: { scenario: 'denied' },
  play: async ({ canvasElement }) => {
    const canvas = await submit(canvasElement);
    expect(await canvas.findByRole('alert')).toHaveTextContent(m.catalogue_create_denied());
    expect(canvas.getByRole('textbox', { name: m.catalogue_create_label() })).toHaveValue('Red bean paste');
  },
};
export const InvalidFields: Story = {
  play: async ({ canvasElement, step }) => {
    const canvas = await chooseType(canvasElement);
    const name = canvas.getByRole('textbox', { name: m.catalogue_create_label() });
    const language = canvas.getByRole('textbox', { name: m.catalogue_create_language() });
    const create = canvas.getByRole('button', { name: m.rw_catalogue_review() });
    await step('Validate the discovery language before reviewing the draft', async () => {
      await userEvent.type(name, 'Red bean paste');
      await userEvent.type(language, 'en_US');
      await expect(canvas.getByText(m.identity_intake_invalid())).toBeVisible();
      await expect(create).toBeDisabled();
      await userEvent.clear(language);
      await userEvent.type(language, 'en');
      await checkIdentity(canvas);
      await userEvent.click(canvas.getByRole('button', { name: m.catalogue_create_add_language() }));
      const secondLanguage = canvas.getAllByRole('textbox', { name: m.catalogue_create_language() })[1]!;
      const secondName = canvas.getAllByRole('textbox', { name: m.catalogue_create_label() })[1]!;
      await userEvent.type(secondLanguage, 'en');
      await userEvent.type(secondName, 'Another name');
      await userEvent.click(create);
      expect(await canvas.findByText(m.catalogue_create_validation_language_unique())).toHaveAttribute(
        'id',
        'create-language-1-error',
      );
      expect(secondLanguage).toHaveAttribute('aria-invalid', 'true');
      expect(secondLanguage).toHaveAttribute('aria-describedby', 'create-language-1-help create-language-1-error');
      expect(secondName).toHaveAttribute('aria-invalid', 'false');
      await userEvent.clear(secondLanguage);
      await userEvent.type(secondLanguage, 'ja');
      expect(canvas.queryByText(m.catalogue_create_validation_language_unique())).toBeNull();
      expect(secondLanguage).toHaveAttribute('aria-invalid', 'false');
      expect(secondLanguage).toHaveAttribute('aria-describedby', 'create-language-1-help');

      const aliases = canvas.getAllByRole('textbox', { name: m.catalogue_create_aliases() })[0]!;
      await userEvent.type(aliases, 'x'.repeat(251));
      await userEvent.click(create);
      expect(await canvas.findByText(m.catalogue_create_validation_alias_length())).toHaveAttribute(
        'id',
        'create-aliases-0-error',
      );
      expect(aliases).toHaveAttribute('aria-describedby', 'create-aliases-0-help create-aliases-0-error');
      await userEvent.clear(aliases);
      await userEvent.type(aliases, Array.from({ length: 33 }, (_, index) => `Alias ${index}`).join('\n'));
      await userEvent.click(create);
      expect(await canvas.findByText(m.catalogue_create_validation_alias_count())).toBeVisible();
      await userEvent.clear(aliases);
      await userEvent.type(aliases, 'Anko\n Anko ');
      await userEvent.click(create);
      expect(await canvas.findByText(m.catalogue_create_validation_alias_unique())).toBeVisible();
      await userEvent.clear(aliases);
      await userEvent.type(aliases, ' Anko \n\n');
      expect(canvas.queryByText(m.catalogue_create_validation_alias_unique())).toBeNull();
      expect(aliases).toHaveAttribute('aria-describedby', 'create-aliases-0-help');
      await userEvent.clear(secondName);
      await userEvent.click(create);
      await expect(await canvas.findByText(m.catalogue_create_validation_name_required())).toBeVisible();
      await expect(name).toHaveAttribute('aria-invalid', 'false');
      await expect(secondName).toHaveAttribute('aria-invalid', 'true');
      await expect(canvas.queryByRole('link', { name: m.catalogue_create_open() })).toBeNull();
      const alert = canvas.getByText(m.catalogue_create_invalid()).closest<HTMLElement>('[role="alert"]')!;
      await expect(within(alert).getByRole('link', { name: m.catalogue_create_label() })).toHaveAttribute(
        'href',
        '#create-label-1',
      );
      await expect(Array.from(alert.querySelectorAll('details')).every((details) => !details.open)).toBe(true);
    });
  },
};
export const RejectedValuesRefreshTypes: Story = {
  args: { scenario: 'invalid' },
  play: async ({ canvasElement }) => {
    const canvas = await submit(canvasElement);
    const alert = (await canvas.findByText(m.catalogue_create_invalid())).closest<HTMLElement>('[role="alert"]')!;
    expect(alert).toHaveTextContent(m.catalogue_create_refresh());
    expect(canvas.getByRole('textbox', { name: m.catalogue_create_label() })).toHaveAttribute('aria-invalid', 'true');
    const correction = within(alert).getByRole('link', { name: m.catalogue_create_label() });
    expect(correction).toHaveAttribute('href', '#create-label-0');
    expect(correction).not.toHaveTextContent('/labels/en');
    await userEvent.click(correction);
    expect(canvas.getByRole('textbox', { name: m.catalogue_create_label() })).toHaveFocus();
    const details = await openResourceDetails(alert, m.catalogue_creation_technical_details());
    expect(details.getByText('/labels/en')).toBeVisible();
    expect(details.getByText('invalid_format')).toBeVisible();
    expect(details.getByText(m.catalogue_creation_pointer())).toBeVisible();
    expect(details.getByText(m.catalogue_creation_error_code())).toBeVisible();
  },
};
export const Conflict: Story = {
  args: { scenario: 'conflict' },
  play: async ({ canvasElement }) => {
    const canvas = await submit(canvasElement);
    expect(await canvas.findByRole('alert')).toHaveTextContent(m.catalogue_create_conflict());
    expect(canvas.getByRole('button', { name: m.catalogue_create_submit() })).toBeDisabled();
    await userEvent.click(canvas.getByRole('button', { name: m.catalogue_create_review_new() }));
    await expect(canvas.getByRole('button', { name: m.rw_catalogue_review() })).toBeEnabled();
    await expect(canvas.getByRole('textbox', { name: m.catalogue_create_label() })).toHaveValue('Red bean paste');
  },
};
export const CorrectableRejection: Story = {
  args: { scenario: 'invalid', refreshUnavailable: true },
  play: async ({ canvasElement }) => {
    const canvas = await submit(canvasElement);
    const correction = await canvas.findByRole('link', { name: m.catalogue_create_label() });
    await expect(correction.closest('[role="alert"]')).toBeVisible();
    await userEvent.click(correction);
    const name = canvas.getByRole('textbox', { name: m.catalogue_create_label() });
    expect(name).toHaveFocus();
    expect(name).toHaveValue('Red bean paste');
    expect(canvas.getByRole('textbox', { name: m.catalogue_create_description() })).toHaveValue(
      'Sweet paste made from adzuki beans',
    );
    expect(canvas.getByRole('textbox', { name: m.catalogue_create_aliases() })).toHaveValue('Anko');
    const create = canvas.getByRole('button', { name: m.rw_catalogue_review() });
    expect(create).toBeDisabled();
    await userEvent.click(canvas.getByRole('button', { name: m.correction_reload() }));
    await userEvent.clear(name);
    await userEvent.type(name, 'Sweet red bean paste');
    await checkIdentity(canvas);
    await reviewDraft(canvas);
    await userEvent.click(canvas.getByRole('button', { name: m.catalogue_create_submit() }));
    expect(await canvas.findByRole('link', { name: m.catalogue_create_open() })).toHaveAttribute(
      'href',
      `/${getLocale()}/subjects/${catalogueCreatedId}/sweet-red-bean-paste`,
    );
  },
};
export const UnavailableRetry: Story = {
  args: { scenario: 'definitions-unavailable' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: m.catalogue_create_type_search_action() }));
    expect(await canvas.findByRole('alert')).toHaveTextContent(m.catalogue_create_type_search_failed());
    await userEvent.click(await canvas.findByRole('button', { name: m.catalogue_create_retry() }));
    expect(await canvas.findByText(m.catalogue_create_type_select())).toBeVisible();
  },
};
export const ChangedCatalogueCursor: Story = {
  args: { scenario: 'cursor-changed' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: m.catalogue_create_type_search_action() }));
    await userEvent.click(await canvas.findByRole('button', { name: visitedPageName('next') }));
    expect(await canvas.findByRole('alert')).toHaveTextContent(m.catalogue_create_type_search_changed());
    expect(canvas.queryByRole('button', { name: visitedPageName('next') })).toBeNull();
    await userEvent.click(
      within(canvas.getByRole('alert')).getByRole('button', { name: m.catalogue_create_type_search_action() }),
    );
    expect(await canvas.findByRole('button', { name: visitedPageName('next') })).toBeVisible();
  },
};
export const UncertainSubmitRetry: Story = {
  args: { scenario: 'uncertain' },
  play: async ({ canvasElement }) => {
    const canvas = await submit(canvasElement);
    expect(await canvas.findByRole('alert')).toHaveTextContent(m.catalogue_create_uncertain());
    expect(canvas.queryByText(m.identity_intake_draft())).toBeNull();
    expect(canvas.getByRole('textbox', { name: m.catalogue_create_label() })).toBeDisabled();
    await userEvent.click(canvas.getByRole('button', { name: m.catalogue_create_retry() }));
    expect(await canvas.findByRole('link', { name: m.catalogue_create_open() })).toHaveAttribute(
      'href',
      `/${getLocale()}/subjects/${catalogueCreatedId}/red-bean-paste`,
    );
  },
};
export const Saving: Story = {
  args: { scenario: 'saving' },
  play: async ({ canvasElement }) => {
    const canvas = await submit(canvasElement);
    expect(await canvas.findByRole('button', { name: m.catalogue_create_saving() })).toBeDisabled();
  },
};
export const CreatedReaderUnavailable: Story = {
  args: { scenario: 'reader-unavailable' },
  play: async ({ canvasElement }) => {
    const canvas = await submit(canvasElement);
    expect(await canvas.findByText(m.catalogue_create_reader_unavailable())).toBeVisible();
    expect(canvas.queryByRole('link', { name: m.catalogue_create_open() })).toBeNull();
    await userEvent.click(canvas.getByRole('button', { name: m.catalogue_retry_loading_result() }));
    await expect(canvas.getByText(m.catalogue_create_reader_unavailable()).closest('[role="status"]')).toBeVisible();
    expect(canvas.queryByRole('button', { name: m.catalogue_create_submit() })).toBeNull();
  },
};
export const CreatedReaderConcealed: Story = {
  args: { scenario: 'concealed' },
  play: async ({ canvasElement }) => {
    const canvas = await submit(canvasElement);
    expect(await canvas.findByText(m.catalogue_create_concealed())).toBeVisible();
    expect(canvas.queryByRole('link', { name: m.catalogue_create_open() })).toBeNull();
  },
};
