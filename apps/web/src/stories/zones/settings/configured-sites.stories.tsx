import { chooseSelectValue } from '../../support/select-option';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { collection } from '../../../kernel/recorded/library-collection.json';
import { members } from '../../../kernel/recorded/library-collection-members.json';
import { m } from '../../../paraglide/messages.js';
import { editions, zoneEditionDirectoryPath } from '../../../kernel/fake/zone-static-editions';
import {
  composedZoneMembersFake,
  configuredStaticEmptyFake,
  configuredStaticZoneHomeFake,
  staticZoneHomeFake,
} from '../../../kernel/fixtures/static-zones';
import { PageStory, libraryCollectionReady } from '../../page';
import { SiltglassEncyclopedia } from '../encyclopedia/the-siltglass-meridian/siltglass-encyclopedia';
import { archiveZone, readSiltglassPage } from '../encyclopedia/the-siltglass-meridian/siltglass-fixture';
import { SavedReader, useZoneReaderTabs } from './reader-tab';
import { installRoutedZoneFixture, type RoutedZoneFixture } from './routed-fixture';
import { enableFixtureWriting, savedReaderJourney, settingsStory } from './routed-settings';

const meta = {
  title: 'Zones/Settings/Configured Sites',
  id: 'zones-settings-configured-sites',
  tags: ['autodocs'],
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'Preview the saved composition, then open its title in a separate reader tab. Keep this editor open while visiting saved pages. Changes stay in this example. Copy uses the ordinary web address, which requires the website.',
      },
    },
  },
} satisfies Meta;
export default meta;

const tideglass = { id: configuredStaticZoneHomeFake.zone.id };
const siltglass = { id: archiveZone.id, recordedPage: readSiltglassPage };

export const TideglassAtlas = settingsStory(tideglass);
export const SavedReaderTab = {
  name: 'Open a private guide while signed out',
  render: () => <SavedReader fallbackId={tideglass.id} />,
};
export const PrivateAtlas = {
  ...settingsStory({ ...tideglass, privateSite: true }),
  name: 'Check a private guide before sharing',
};
export const RestrictedPage = {
  ...settingsStory({ ...tideglass, guestUnavailable: 'guide' }),
  name: 'A public guide unavailable to visitors',
  play: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('combobox', { name: m.zone_editor_page() }));
    await userEvent.click(await within(canvasElement.ownerDocument.body).findByRole('option', { name: 'guide' }));
    await userEvent.click(canvas.getByRole('button', { name: m.zone_editor_preview() }));
    await canvas.findByText(m.zone_editor_guest_missing(), { exact: false });
  },
};
export const ChangedBeforePreview = {
  ...settingsStory({ ...tideglass, advanceBeforePreview: true }),
  name: 'Review a page changed elsewhere before preview',
  play: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const area = within(await within(canvasElement).findByRole('region', { name: m.rwzonehandoff_review() }));
    await userEvent.click(area.getByRole('button', { name: m.zone_editor_preview() }));
    await area.findByText(m.rwzonehandoff_changed());
  },
};
export const ConcurrentEdit = {
  ...settingsStory({
    ...tideglass,
    concurrentPage: {
      id: '455ac1ad-192d-40dd-84fd-ce4dc9c9067d',
      route: 'tide-log',
      document: {
        root: { props: {} },
        content: [
          { type: 'Heading', props: { id: 'tide-heading', level: 1, text: 'Tide log' } },
          { type: 'Text', props: { id: 'tide-entry', text: 'The harbour steps were dry an hour before low tide.' } },
        ],
      },
    },
  }),
  name: 'Recover a draft after another editor adds a page',
  globals: { locale: 'en' },
  play: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('combobox', { name: m.zone_editor_page() }));
    await userEvent.click(await within(canvasElement.ownerDocument.body).findByRole('option', { name: 'guide' }));
    await userEvent.type(canvas.getByRole('textbox', { name: m.zone_name_primary() }), ' · Winter');
    await userEvent.click(canvas.getByRole('button', { name: m.zone_editor_save() }));
    await canvas.findByRole('button', { name: m.zone_editor_reapply() });
  },
};
export const QuietCabinet = {
  ...settingsStory({ id: configuredStaticEmptyFake.zone.id }),
  parameters: {
    docs: {
      description: {
        story: 'Quiet Cabinet has saved names and a home route with an intentionally empty page composition.',
      },
    },
  },
};
export const FieldNotes = settingsStory({ id: staticZoneHomeFake.zone.id });
export const SavedListSource = {
  ...FieldNotes,
  globals: { locale: 'en' },
  name: 'Inspect a saved filter and return to its list block',
  play: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const canvas = within(canvasElement);
    const area = within(await canvas.findByRole('region', { name: m.rwzonehandoff_review() }));
    await userEvent.click(area.getByRole('button', { name: m.zone_editor_preview() }));
    await userEvent.click(await area.findByText(m.rwzonehandoff_sources()));
    expect(area.getByText(m.rwzonehandoff_read({ key: 'r0' }), { exact: false })).toBeVisible();
    await userEvent.click(area.getByText(m.rwzonehandoff_filter()));
    expect(area.getByText(/"schema:Book"/)).toBeVisible();
    const edit = area.getByRole('button', { name: m.rwzonehandoff_edit({ name: 'Books' }) });
    edit.focus();
    await userEvent.keyboard('{Enter}');
    const composition = await canvas.findByRole('group', { name: m.zone_editor_compose() });
    const filter = await waitFor(() => {
      const field = composition.querySelector<HTMLElement>('[data-list-filter] summary:focus');
      if (!field) throw new Error('The selected list filter did not receive focus.');
      return field;
    });
    expect(canvas.getByRole('button', { name: m.zone_editor_finish_blocks() })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
    const pages = within(canvas.getByRole('region', { name: m.zone_editor_pages() }));
    await userEvent.click(pages.getByRole('button', { name: m.rwzonehandoff_review() }));
    await userEvent.click(area.getByRole('button', { name: m.rwzonehandoff_return() }));
    expect(filter).toHaveFocus();
  },
};

export const BookFormCondition = {
  ...FieldNotes,
  globals: { locale: 'en' },
  name: 'Narrow Books to a literary form and reopen the saved list',
  beforeEach: () => {
    const original = globalThis.fetch;
    const concept = {
      id: '0192f3a0-6c1e-7b2a-9d4e-1a2b3c4d5ef1',
      type: 'skos:Concept',
      labels: { en: 'Light Novel' },
    };
    globalThis.fetch = (async (input, init) => {
      const url = new URL(input instanceof Request ? input.url : String(input), location.href);
      if (url.pathname !== '/api/search/suggestions') return original(input, init);
      if (
        !url.searchParams.has('release') ||
        url.searchParams.get('filter') !== JSON.stringify({ type: { in: [concept.type] } })
      )
        return new Response(null, { status: 400 });
      if (url.searchParams.get('id') === concept.id)
        return Response.json({ ...concept, state: 'ready', typeLabels: { en: 'Concept' } });
      return Response.json({
        as_of: '2026-11-04T00:00:00.000Z',
        types: { [concept.type]: { en: 'Concept' } },
        subjects: [
          { ...concept, summary: null },
          {
            id: '0192f3a0-6c1e-7b2a-9d4e-1a2b3c4d5ef2',
            type: 'schema:Book',
            labels: { en: 'Light Novel Guide' },
            summary: null,
          },
        ],
      });
    }) as typeof fetch;
    return () => {
      globalThis.fetch = original;
    };
  },
  play: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);
    const preview = await canvas.findByRole('button', { name: m.zone_editor_preview() });
    const save = canvas.getByRole('button', { name: m.zone_editor_save() });
    const editList = async () => {
      await userEvent.click(preview);
      await userEvent.click(await canvas.findByText(m.rwzonehandoff_sources()));
      await userEvent.click(canvas.getByRole('button', { name: m.rwzonehandoff_edit({ name: 'Books' }) }));
      await waitFor(() => expect(canvasElement.querySelector('[data-list-filter] summary:focus')).toBeTruthy());
      await userEvent.keyboard('{Enter}');
      return canvas.findByRole('combobox', { name: m.condition_add_statement() });
    };
    await chooseSelectValue(await editList(), 'wdt:P7937');
    await userEvent.type(await canvas.findByRole('combobox', { name: /form of creative work/i }), 'Light');
    const result = await body.findByRole('option', { name: /Light Novel/ });
    expect(body.queryByRole('option', { name: /Light Novel Guide/ })).toBeNull();
    expect(save).toBeDisabled();
    await userEvent.click(result);
    await canvas.findByText('Light Novel');
    expect(preview).toBeDisabled();
    await userEvent.click(save);
    await canvas.findByText(m.zone_editor_saved());
    await userEvent.click(canvas.getByRole('button', { name: m.zone_editor_refresh() }));
    await userEvent.click(await canvas.findByRole('button', { name: m.zone_editor_reload() }));
    await editList();
    expect(await canvas.findByText('Light Novel')).toBeVisible();
    expect(save).toBeDisabled();
  },
};

async function renameGuide(canvasElement: HTMLElement) {
  const pages = within(await within(canvasElement).findByRole('region', { name: m.zone_editor_pages() }));
  await userEvent.click(pages.getByRole('combobox', { name: m.zone_editor_page() }));
  await userEvent.click(await within(canvasElement.ownerDocument.body).findByRole('option', { name: 'guide' }));
  await userEvent.click(pages.getByText(m.zone_editor_paths(), { selector: 'summary' }));
  const path = pages.getByRole('textbox', { name: m.zone_editor_route() });
  await userEvent.type(path, '-draft');
  return path;
}

export const UnsavedPathReturn = {
  ...FieldNotes,
  globals: { locale: 'en' },
  name: 'Keep a renamed path private and return to the exact input',
  play: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const canvas = within(canvasElement);
    const pages = within(await canvas.findByRole('region', { name: m.zone_editor_pages() }));
    expect(pages.queryByRole('textbox', { name: m.zone_editor_route() })).toBeNull();
    expect(pages.getByRole('textbox', { name: m.zone_editor_new_route() })).toHaveAccessibleDescription(
      m.zone_editor_route_help(),
    );
    const path = await renameGuide(canvasElement);
    await userEvent.click(pages.getByRole('button', { name: m.rwzonehandoff_review() }));
    const area = within(canvas.getByRole('region', { name: m.rwzonehandoff_review() }));
    expect(area.getByRole('heading', { name: m.rwzonehandoff_review() })).toHaveFocus();
    expect(area.getByText(m.rwzonehandoff_unsaved())).toBeVisible();
    expect(area.queryByRole('link')).toBeNull();
    expect(area.queryByRole('button', { name: m.zone_guide_copy_public() })).toBeNull();
    expect(area.getByRole('button', { name: m.zone_editor_preview() })).toBeDisabled();
    await userEvent.click(area.getByRole('button', { name: m.rwzonehandoff_return() }));
    expect(path).toHaveFocus();
    expect(path).toHaveValue('guide-draft');
    expect(canvas.getByRole('button', { name: m.zone_editor_save() })).toBeEnabled();
  },
};

async function reviewGuide(canvasElement: HTMLElement) {
  await renameGuide(canvasElement);
  const canvas = within(canvasElement);
  const shortcuts = within(canvas.getByRole('navigation', { name: m.rwzonespot_on_this_page() }));
  await userEvent.click(shortcuts.getByRole('button', { name: m.zone_editor_changes() }));
  return within(canvas.getByRole('region', { name: m.zone_editor_changes() }));
}

async function selectPrivate(canvasElement: HTMLElement) {
  const review = await reviewGuide(canvasElement);
  await chooseSelectValue(review.getByRole('combobox', { name: m.zone_editor_visibility() }), 'private');
  return review;
}

export const PrivateBeforeSaving = {
  ...FieldNotes,
  name: 'Make the public Zone private before saving a renamed guide',
  play: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const review = await selectPrivate(canvasElement);
    expect(review.getByRole('button', { name: m.zone_editor_save() })).toBeDisabled();
    expect(review.getByRole('button', { name: m.zone_editor_publish() })).toBeEnabled();
  },
};

export const RetryVisibility = {
  ...settingsStory({ id: staticZoneHomeFake.zone.id, publish: 'fail-once' }),
  name: 'Retry a visibility change with a public guide still unsaved',
  play: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const review = await selectPrivate(canvasElement);
    await userEvent.click(review.getByRole('button', { name: m.zone_editor_publish() }));
    await review.findByText(m.zone_editor_refreshed());
    expect(review.getByRole('button', { name: m.zone_editor_save() })).toBeDisabled();
  },
};

export const LostVisibilityResponse = {
  ...settingsStory({ id: staticZoneHomeFake.zone.id, publish: 'lost-response' }),
  name: 'Recover a guide after losing the visibility response',
  play: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const review = await selectPrivate(canvasElement);
    await userEvent.click(review.getByRole('button', { name: m.zone_editor_publish() }));
    await review.findByRole('button', { name: m.zone_editor_reapply() });
  },
};

export const ConfigureOnly = {
  ...settingsStory({ id: staticZoneHomeFake.zone.id, publish: 'denied' }),
  name: 'Edit a public guide without permission to change visibility',
  play: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await reviewGuide(canvasElement);
  },
};

export const SiltglassArchive = {
  render: function ArchiveSettings() {
    const tabs = useZoneReaderTabs(siltglass);
    return (
      <SiltglassEncyclopedia
        visitor="Signed In"
        initialPath={`/my/zones/${siltglass.id}/edit`}
        {...tabs}
        onReady={enableFixtureWriting}
      />
    );
  },
};

function readingRoomSettings(id: string) {
  return { ...settingsStory({ id }), tags: ['!dev', '!autodocs'] };
}

export const ReadingRoom = readingRoomSettings(zoneEditionDirectoryPath.split('/').at(-1)!);
export const ReadingRoomBooks = readingRoomSettings(editions.book.id);
export const ReadingRoomGames = readingRoomSettings(editions.game.id);
export const ReadingRoomAnime = readingRoomSettings(editions.anime.id);
export const ReadingRoomManga = readingRoomSettings(editions.manga.id);
export const ReadingRoomSeries = readingRoomSettings(editions.series.id);
export const ReadingRoomCharacters = readingRoomSettings(editions.character.id);
export const ReadingRoomVisualNovels = readingRoomSettings(editions.visualNovel.id);
export const ReadingRoomRecipes = readingRoomSettings(editions.recipe.id);

export const TideglassSavedGuide = savedReaderJourney(tideglass, 'guide', 'Reading the atlas');

const home = composedZoneMembersFake;
const zone = { ...home.zone, navigation: [{ route: '' }] };
const subjects = members
  .map(({ subject }) => ({
    id: subject.id,
    type: subject.type,
    labels: { en: subject.label.value },
    summary: subject,
  }))
  .sort((a, b) => a.labels.en.localeCompare(b.labels.en));

// Keep just the simulated Zone across visits. Its only membership source is the public Collection.
const mountedCollection: RoutedZoneFixture = {
  id: zone.id,
  publish: 'denied',
  created: {
    zone,
    configuration: {
      labels: zone.labels,
      primaryLanguage: zone.primaryLanguage,
      scope: [],
      pages: [{ id: crypto.randomUUID(), route: '', document: home.document }],
    },
    mounts: [collection.id],
  },
  recordedPage: (route) => (route === '' ? home : undefined),
  mountedReads: (mounts) => ({
    r0: { status: 200, body: { subjects: mounts.includes(collection.id) ? subjects : [], next: null } },
  }),
};

async function reviewCollectionMount(canvasElement: HTMLElement) {
  const view = within(canvasElement);
  const shortcuts = within(await view.findByRole('navigation', { name: m.rwzonespot_on_this_page() }));
  await userEvent.click(shortcuts.getByRole('button', { name: m.zone_editor_sources() }));
  const source = await view.findByRole('checkbox', { name: collection.title });
  await expect(source).toBeChecked();
  return { source, shortcuts };
}

export const MountedCollection: StoryObj<typeof meta> = {
  ...settingsStory(mountedCollection),
  name: 'Review the Collection included in Field Notes',
  async play({ canvasElement }) {
    await reviewCollectionMount(canvasElement);
  },
};

export const RemoveCollectionMount: StoryObj<typeof meta> = {
  name: 'Remove a Collection from a Zone and reopen its public original',
  tags: ['!dev', 'interaction'],
  globals: { locale: 'en' },
  async play({ mount, canvasElement }) {
    const release = installRoutedZoneFixture(mountedCollection);
    const view = within(canvasElement);
    const path = `/zones/${zone.id}`;
    try {
      await mount(<PageStory key="before" visitor="Signed Out" path={path} />);
      const book = members[0]!.subject;
      const link = await view.findByRole('link', { name: book.label.value });
      await expect(link.getAttribute('href')).toContain(`${path}/subjects/${book.id}`);

      await mount(
        <PageStory key="editor" visitor="Signed In" path={`/my${path}/edit`} onReady={enableFixtureWriting} />,
      );
      const { source, shortcuts } = await reviewCollectionMount(canvasElement);
      await userEvent.click(source);
      await expect(source).not.toBeChecked();
      await userEvent.click(shortcuts.getByRole('button', { name: m.zone_editor_changes() }));
      await userEvent.click(view.getByRole('button', { name: m.zone_editor_save() }));
      await view.findByText(m.zone_editor_saved());

      await mount(<PageStory key="after" visitor="Signed Out" path={path} />);
      await view.findByRole('heading', { level: 1, name: zone.labels.en });
      await view.findByRole('heading', { name: m.search_no_results() });
      await expect(view.getByRole('main').querySelector('a[href*="/subjects/"]')).toBeNull();

      // The guest kept the original URL independently. Removing a mount supplies no redirect.
      await mount(<PageStory key="original" visitor="Signed Out" path={`/collections/${collection.id}`} />);
      await libraryCollectionReady({ canvasElement });
      await expect(view.getByRole('main')).toHaveTextContent(collection.curator.displayName);
    } finally {
      release();
    }
  },
};
