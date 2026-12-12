import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { m } from '../../../../paraglide/messages.js';
import { getLocale } from '../../../../paraglide/runtime.js';
import { filterApplicationCopy } from '../../../../search/filter-application-copy';
import type { PageStoryContext } from '../../../page';
import { archiveSearchCondition, archiveSearchLanguages, SiltglassEncyclopedia } from './siltglass-encyclopedia';
import archiveIcon from './north-sill.webp';
import {
  archiveName,
  archivePath,
  cataloguePath,
  categoryPath,
  directoryTitle,
  entryPath,
  groupPath,
  indexHeading,
  readingPath,
  records,
  seriesPath,
  seriesTitle,
  timelinePath,
} from './siltglass-fixture';

const meta = {
  title: 'Zones/Encyclopedia/The Siltglass Meridian',
  id: 'zones-work-encyclopedia',
  component: SiltglassEncyclopedia,
  args: { headerMode: 'replace' },
  argTypes: { headerMode: { control: 'radio', options: ['replace', 'auto-hide'] } },
  parameters: {
    layout: 'fullscreen',
    controls: { include: ['headerMode'] },
    docs: {
      description: {
        component:
          'A reader’s wiki for a fictional trilogy in the REZICS shell. Follow a question from the archive home to a place, event or character, then check the cited passage in its edition. The trilogy, companion, quotations and artwork are original fixtures. The series record is a linked catalogue destination.',
      },
    },
  },
} satisfies Meta<typeof SiltglassEncyclopedia>;

export default meta;
type Story = StoryObj<typeof meta>;

const appPath = (path: string) => `/${getLocale()}${path}`;

function archiveNavigation(canvas: ReturnType<typeof within>) {
  return within(canvas.getByRole('navigation', { name: 'Browse archive' }));
}

function menuPanel(canvasElement: HTMLElement) {
  return within(canvasElement.ownerDocument.body);
}

async function openHeaderSearch(header: HTMLElement) {
  const view = within(header);
  const name = m.search_label();
  const field = view.queryByRole('combobox', { name });
  if (field) await userEvent.click(field);
  else await userEvent.click(header.querySelector<HTMLElement>('.header-search-trigger')!);
  return view.findByRole('combobox', { name });
}

async function openArchiveBranch(canvasElement: HTMLElement, ...branches: string[]) {
  const menu = archiveNavigation(within(canvasElement));
  const world = menu.queryByRole('button', { name: 'World' });
  if (world) await userEvent.click(world);
  else {
    await userEvent.click(menu.getByRole('button', { name: 'Browse archive' }));
    await userEvent.click(
      await menuPanel(canvasElement).findByText('World', { selector: '[data-slot="menu-entry-label"]' }),
    );
  }
  for (const branch of branches)
    await userEvent.click(await menuPanel(canvasElement).findByRole('button', { name: branch }));
}

async function followArchiveMenu(canvasElement: HTMLElement, entry: string, ...branches: string[]) {
  await openArchiveBranch(canvasElement, ...branches);
  await userEvent.click(await menuPanel(canvasElement).findByRole('link', { name: entry }));
}

export const Home: Story = {};

export const Guest: Story = {
  args: { visitor: 'Signed Out' },
};

export const FollowFromHero: Story = {
  tags: ['!dev', 'interaction'],
  name: 'Follow the archive and return from its directory',
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('heading', { level: 1, name: seriesTitle });
    const toolbar = () => within(canvasElement.querySelector<HTMLElement>('[data-zone-masthead] [data-zone-toolbar]')!);
    await userEvent.click(await toolbar().findByRole('button', { name: m.library_follow() }));
    await expect(await toolbar().findByRole('button', { name: m.library_follow_unfollow() })).toBeVisible();
    await userEvent.click(canvas.getByRole('link', { name: 'Open the wiki directory' }));
    await canvas.findByRole('heading', { level: 1, name: directoryTitle });
    await userEvent.click(await toolbar().findByRole('button', { name: m.library_follow_unfollow() }));
    await expect(await toolbar().findByRole('button', { name: m.library_follow() })).toBeVisible();
    await userEvent.click(canvas.getByRole('link', { name: archiveName }));
    await canvas.findByRole('heading', { level: 1, name: seriesTitle });
    await expect(await toolbar().findByRole('button', { name: m.library_follow() })).toBeVisible();
  },
};

export const WikiDirectory: Story = {
  name: 'Wiki directory',
  args: { initialPath: cataloguePath },
};

export const EntriesFromHero: Story = {
  tags: ['!dev', 'interaction'],
  name: 'Open every indexed entry from the archive count',
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('heading', { level: 1, name: seriesTitle });
    const addresses = new Set(records.map(({ id }) => appPath(entryPath(id))));
    const statistic = canvas.getByRole('link', { name: `${addresses.size} Entries` });
    await expect(statistic).toHaveAttribute('href', appPath(cataloguePath) + '#' + indexHeading.id);
    statistic.focus();
    await userEvent.keyboard('{Enter}');
    const index = within(await canvas.findByRole('region', { name: indexHeading.title }));
    const links = index.getAllByRole('link');
    await expect(links).toHaveLength(addresses.size);
    await expect(new Set(links.map((link) => link.getAttribute('href')))).toEqual(addresses);
    await userEvent.click(index.getByRole('link', { name: /^The winter hearing Event$/ }));
    await expect(await canvas.findByRole('heading', { level: 1, name: 'The winter hearing' })).toBeVisible();
    await userEvent.click(canvas.getByRole('link', { name: `${addresses.size} Entries` }));
    await expect(await canvas.findByRole('region', { name: indexHeading.title })).toBeVisible();
  },
};

export const ReadingOrder: Story = {
  name: 'Trilogy and optional companion',
  args: { initialPath: readingPath },
};

export const Editions: Story = {
  name: 'Compare print and digital editions',
  args: { initialPath: categoryPath('works') },
};

export const VolumeArticle: Story = {
  name: 'Volume two · First appearances and passages',
  args: { initialPath: entryPath('a-chart-for-the-drift') },
};

export const World: Story = {
  name: 'World and story arcs',
  args: { initialPath: categoryPath('world') },
};

export const Timeline: Story = {
  name: 'Events by year',
  args: { initialPath: timelinePath },
};

export const PlaceArticle: Story = {
  name: 'North Sill · Station history',
  args: { initialPath: entryPath('north-sill') },
};

export const EventArticle: Story = {
  name: 'The Unmarked Hour · Compare accounts',
  args: { initialPath: entryPath('north-sill-unmarked-hour') },
};

export const OrganizationArticle: Story = {
  name: 'Tidemark Assembly · Hearings and members',
  args: { initialPath: entryPath('tidemark-assembly-faction') },
};

export const FollowReadingOrder: Story = {
  name: 'Read through the trilogy to the companion',
  tags: ['!dev', 'interaction'],
  args: { initialPath: readingPath },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('link', { name: /^The Hour Below Volume 1/ }));
    await canvas.findByRole('heading', { level: 1, name: 'The Hour Below' });
    const sequence = () => within(canvas.getByRole('navigation', { name: 'Reading order' }));
    await expect(sequence().queryByRole('link', { name: /^Previous/ })).toBeNull();
    await userEvent.click(sequence().getByRole('link', { name: 'Next · A Chart for the Drift' }));
    await canvas.findByRole('heading', { level: 1, name: 'A Chart for the Drift' });
    const debuts = within(canvas.getByRole('region', { name: 'First appearances' }));
    await expect(debuts.getAllByRole('link').map((link) => link.textContent)).toEqual(['Dain Aster', 'Sera Orr']);
    await userEvent.click(sequence().getByRole('link', { name: 'Next · The Last True Sounding' }));
    await canvas.findByRole('heading', { level: 1, name: 'The Last True Sounding' });
    await userEvent.click(sequence().getByRole('link', { name: 'Optional companion · Salt Ledger' }));
    await canvas.findByRole('heading', { level: 1, name: 'Salt Ledger' });
    await expect(sequence().queryByRole('link', { name: /^(Next|Optional companion)/ })).toBeNull();
    await userEvent.click(sequence().getByRole('link', { name: 'Previous · The Last True Sounding' }));
    await expect(await canvas.findByRole('heading', { level: 1, name: 'The Last True Sounding' })).toBeVisible();
  },
};

export const TraceSource: Story = {
  name: 'Follow the hearing to the ferry logs and back',
  tags: ['!dev', 'interaction'],
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('link', { name: 'Why did the ferry logs agree?' }));
    const hearing = within(await canvas.findByRole('region', { name: 'The harbour hearing' }));
    await userEvent.click(hearing.getByRole('link', { name: 'The winter hearing' }));
    await canvas.findByRole('heading', { level: 1, name: 'The winter hearing' });
    const sources = within(canvas.getByRole('region', { name: 'Sources' }));
    const citation = sources.getByRole('link', { name: 'A Chart for the Drift · Chapter 7 · One clock' });
    await expect(citation).toHaveAttribute('href', appPath(`${entryPath('a-chart-for-the-drift')}#one-clock`));
    await userEvent.click(citation);
    const passage = within(await canvas.findByRole('region', { name: 'Chapter 7 · One clock' }));
    await expect(passage.getByText('First paperback · 2025')).toBeVisible();
    await expect(passage.getByText(/They both took the hour from the notice/)).toBeVisible();
    await userEvent.click(passage.getByRole('link', { name: 'The winter hearing' }));
    await expect(await canvas.findByRole('heading', { level: 1, name: 'The winter hearing' })).toBeVisible();
  },
};

export const ExploreArchive: Story = {
  name: 'Archive Navigation',
  tags: ['!dev', 'interaction'],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('heading', { level: 1, name: seriesTitle });
    const header = canvasElement.querySelector<HTMLElement>('[data-shell-header]')!;
    const masthead = canvasElement.querySelector<HTMLElement>('[data-zone-masthead]')!;
    const navigation = canvas.getByRole('navigation', { name: 'Browse archive' });
    if (canvasElement.ownerDocument.defaultView!.matchMedia('(min-width: 768px)').matches)
      await expect(within(header).getByRole('link', { name: 'REZICS' })).toBeVisible();
    else await expect(await within(header).findByRole('button', { name: m.shell_open_navigation() })).toBeVisible();
    await expect(masthead).toContainElement(navigation);
    await expect(navigation).toHaveAttribute('data-shell-secondary-navigation');
    await expect(canvas.queryByRole('navigation', { name: 'Archive location' })).not.toBeInTheDocument();
    await expect(masthead.querySelector('[data-zone-header-artwork]')).toBeInTheDocument();
    await expect(masthead.querySelector('[data-slot="avatar"]')).not.toBeInTheDocument();
    await expect(canvasElement.ownerDocument.head.querySelector('link[rel="icon"]')).toHaveAttribute(
      'href',
      archiveIcon,
    );
    const topics = within(canvas.getByRole('region', { name: 'Browse the archive' }));
    await userEvent.click(topics.getByRole('link', { name: 'Open the wiki directory' }));
    await canvas.findByRole('heading', { level: 1, name: directoryTitle });

    await openArchiveBranch(canvasElement, 'Characters');
    const sheet = within(canvasElement.ownerDocument.body).queryByRole('dialog', { name: 'Characters' });
    if (sheet) {
      await userEvent.click(within(sheet).getByRole('button', { name: /Back$/ }));
      await userEvent.click(await menuPanel(canvasElement).findByRole('button', { name: 'Characters' }));
    }
    const characters = await menuPanel(canvasElement).findByRole('link', { name: 'Characters overview' });
    await expect(characters).toHaveAttribute('href', appPath(categoryPath('characters')));
    await userEvent.click(characters);

    await canvas.findByRole('heading', { level: 1, name: 'Characters' });
    const debuts = within(canvas.getByRole('region', { name: 'First appearances by volume' }));
    await expect(debuts.getByRole('link', { name: 'Volume 1 · The Hour Below' })).toHaveAttribute(
      'href',
      appPath(entryPath('the-hour-below')),
    );
    const index = within(canvas.getByRole('region', { name: 'All character entries' }));
    await expect(index.getAllByRole('heading', { level: 3 }).map((heading) => heading.textContent)).toEqual([
      'A',
      'O',
      'V',
    ]);
    await expect(index.getByRole('link', { name: 'Iona Venn' })).toHaveAttribute(
      'href',
      appPath(entryPath('iona-venn')),
    );
    await openArchiveBranch(canvasElement, 'Characters', 'By affiliation', 'Coast Survey');
    const survey = await menuPanel(canvasElement).findByRole('link', { name: 'Coast Survey overview' });
    await expect(survey).toHaveAttribute('href', appPath(groupPath('coast-survey')));
    await userEvent.click(survey);
    await canvas.findByRole('heading', { level: 1, name: 'Coast Survey' });
    const iona = canvas.getByRole('link', { name: /^Iona Venn The North Sill/ });
    await expect(iona).toHaveAttribute('href', appPath(entryPath('iona-venn')));
    await userEvent.click(iona);

    await canvas.findByRole('heading', { level: 1, name: 'Iona Venn' });
    const facts = within(canvas.getByRole('complementary', { name: 'Entry details' }));
    await expect(facts.getByRole('link', { name: seriesTitle })).toHaveAttribute('href', appPath(seriesPath));
    await expect(facts.getByRole('link', { name: 'Coast Survey' })).toHaveAttribute(
      'href',
      appPath(entryPath('coast-survey-faction')),
    );

    await openArchiveBranch(canvasElement, 'Characters', 'By affiliation', 'Coast Survey');
    const active = await menuPanel(canvasElement).findByRole('link', { name: 'Iona Venn' });
    await expect(active).toHaveAttribute('aria-current', 'page');
    await userEvent.click(await menuPanel(canvasElement).findByRole('link', { name: 'Coast Survey overview' }));
    await canvas.findByRole('heading', { level: 1, name: 'Coast Survey' });
    await followArchiveMenu(canvasElement, 'Characters overview', 'Characters');
    await canvas.findByRole('heading', { level: 1, name: 'Characters' });
    await followArchiveMenu(canvasElement, directoryTitle);
    await canvas.findByRole('heading', { level: 1, name: directoryTitle });
    const overview = canvas.getByRole('link', { name: archiveName });
    await expect(overview).toHaveAttribute('href', appPath(archivePath));
    await userEvent.click(overview);
    await expect(await canvas.findByRole('heading', { level: 1, name: seriesTitle })).toBeVisible();
  },
};

export const ArchiveToRezicsHome: Story = {
  tags: ['!dev', 'interaction'],
  name: 'Open Rezics Home from the archive',
  args: { initialPath: cataloguePath },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('heading', { level: 1, name: directoryTitle });
    const desktopRail = canvas.queryByRole('navigation', { name: m.shell_navigation() });
    if (!desktopRail) await userEvent.click(canvas.getByRole('button', { name: m.shell_open_navigation() }));
    const platformMenu =
      desktopRail ?? (await menuPanel(canvasElement).findByRole('dialog', { name: m.shell_navigation() }));
    await userEvent.click(within(platformMenu).getByRole('link', { name: m.nav_home() }));
    await canvas.findByRole('heading', { level: 1, name: m.nav_home() });
    const favicon = canvasElement.ownerDocument.head.querySelector('link[rel="icon"]');
    await expect(favicon).toHaveAttribute('href', '/favicon.svg');
    canvasElement.ownerDocument.defaultView!.history.back();
    await canvas.findByRole('heading', { level: 1, name: directoryTitle }, { timeout: 5000 });
    await expect(canvasElement.ownerDocument.head.querySelector('link[rel="icon"]')).toHaveAttribute(
      'href',
      archiveIcon,
    );
  },
};

export const CharacterCategory: Story = {
  name: 'Find a character by name or affiliation',
  args: { initialPath: categoryPath('characters') },
};

export const CharacterCategoryJourney: Story = {
  tags: ['!dev', 'interaction'],
  args: { initialPath: categoryPath('characters') },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const index = within(await canvas.findByRole('region', { name: 'All character entries' }));
    const name = index.getByRole('searchbox', { name: 'Character name' });
    const organization = index.getByRole('combobox', { name: 'Organization' });

    await userEvent.type(name, 'VENN, iona');
    await expect(index.getByRole('status')).toHaveTextContent('1 character');
    await expect(index.getByRole('link', { name: 'Iona Venn' })).toHaveAttribute(
      'href',
      appPath(entryPath('iona-venn')),
    );
    await userEvent.selectOptions(organization, 'tidemark-assembly');
    await expect(index.getByRole('status')).toHaveTextContent('No characters match these filters.');

    await userEvent.click(index.getByRole('button', { name: 'Clear filters' }));
    await expect(name).toHaveFocus();
    await expect(index.getByRole('status')).toHaveTextContent('5 characters');
    await userEvent.selectOptions(organization, 'tidemark-assembly');
    await expect(index.getByRole('status')).toHaveTextContent('2 characters');
    await userEvent.click(index.getByRole('link', { name: 'Sera Orr' }));
    await canvas.findByRole('heading', { level: 1, name: 'Sera Orr' });
    await followArchiveMenu(canvasElement, 'Characters overview', 'Characters');
    await expect(await canvas.findByRole('heading', { level: 1, name: 'Characters' })).toBeVisible();
  },
};

export const CharacterArticle: Story = {
  name: 'Iona Venn · Survey records',
  args: { initialPath: entryPath('iona-venn') },
};

export const SearchArchivePages: Story = {
  tags: ['!dev', 'interaction'],
  name: 'Find an archive page in the top bar',
  args: { initialPath: cataloguePath },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('heading', { level: 1, name: directoryTitle });
    const header = canvasElement.querySelector<HTMLElement>('[data-shell-header]')!;
    await waitFor(() => expect(header.textContent).toContain(archiveName));
    const input = await openHeaderSearch(header);
    const scope = within(header).getByRole('button', { name: m.header_search_remove_scope({ scope: archiveName }) });
    await expect(scope.parentElement?.querySelector('[data-slot="avatar"]')).toBeInTheDocument();
    await userEvent.type(input, 'Iona Venn');
    await within(header).findByRole('option', { name: 'Iona Venn' });
    await userEvent.keyboard('{ArrowDown}{Enter}');
    await expect(await canvas.findByRole('heading', { level: 1, name: 'Iona Venn' })).toBeVisible();
  },
};

let archiveSearchVisit: PageStoryContext | undefined;
function captureArchiveSearchVisit(context: PageStoryContext) {
  archiveSearchVisit = context;
  return () => {
    if (archiveSearchVisit === context) archiveSearchVisit = undefined;
  };
}

export const ArchiveCatalogueQuery: Story = {
  name: 'Archive catalogue search',
  args: { initialPath: cataloguePath, catalogueSearch: true },
};

export const ArchiveCatalogueQueryJourney: Story = {
  tags: ['!dev', 'interaction'],
  args: { initialPath: cataloguePath, catalogueSearch: true },
  render: (args) => <SiltglassEncyclopedia {...args} onReady={captureArchiveSearchVisit} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('heading', { level: 1, name: directoryTitle });
    const header = canvasElement.querySelector<HTMLElement>('[data-shell-header]')!;
    await waitFor(() => expect(header.textContent).toContain(archiveName));
    const field = await openHeaderSearch(header);
    await expect(field).toHaveValue(seriesTitle);
    const initial = new FormData(within(header).getByRole<HTMLFormElement>('search'));
    await expect(JSON.parse(String(initial.get('condition')))).toEqual(archiveSearchCondition);
    await expect(initial.getAll('language')).toEqual(archiveSearchLanguages);
    await userEvent.click(within(header).getByRole('button', { name: new RegExp(`^${m.search_filters()}`) }));
    const results = () =>
      waitFor(() => {
        const panel = header.querySelector<HTMLElement>('[data-search-overlay-results]');
        expect(panel).toBeInTheDocument();
        return panel!;
      });
    await results();
    await expect(canvasElement.querySelector('main h1')).toHaveTextContent(directoryTitle);
    const removeLanguage = await menuPanel(canvasElement).findByRole('button', {
      name: m.condition_languages_remove({ language: 'zh-Hant' }),
    });
    const form = removeLanguage.closest('form')!;
    const expected = new FormData(form);
    await expect(JSON.parse(String(expected.get('condition')))).toEqual(archiveSearchCondition);
    await expect(expected.getAll('language')).toEqual(archiveSearchLanguages);
    await userEvent.click(removeLanguage);
    const apply = within(form).getByRole('button', { name: filterApplicationCopy(getLocale()).apply });
    await userEvent.click(apply);
    await waitFor(() => {
      const committed = new FormData(header.querySelector('form[role="search"]') as HTMLFormElement);
      expect(committed.getAll('language')).toEqual(['en']);
      expect(committed.get('q')).toBe(seriesTitle);
      expect(JSON.parse(String(committed.get('condition')))).toEqual(archiveSearchCondition);
    });
    const scopeLabel = m.header_search_remove_scope({ scope: archiveName });
    await expect(await within(header).findByRole('button', { name: scopeLabel })).toBeVisible();
    const panel = await results();
    const work = await within(panel).findByRole('link', { name: seriesTitle }, { timeout: 5000 });
    panel.scrollTop = panel.scrollHeight;
    const scroll = panel.scrollTop;
    await userEvent.click(work);
    await expect(await canvas.findByRole('heading', { level: 1, name: seriesTitle })).toBeVisible();
    archiveSearchVisit!.router.history.back();
    const returned = await results();
    await expect(await within(returned).findByRole('link', { name: seriesTitle }, { timeout: 5000 })).toBeVisible();
    await waitFor(() => expect(Math.abs(returned.scrollTop - scroll)).toBeLessThan(2));
    await expect(canvasElement.querySelector('main h1')).toHaveTextContent(directoryTitle);
    await expect(within(header).getAllByRole('combobox', { name: m.search_label() })).toHaveLength(1);
    await userEvent.click(within(header).getByRole('button', { name: scopeLabel }));
    await waitFor(() => {
      const composer = within(header).getByRole<HTMLFormElement>('search');
      const retained = new FormData(composer);
      expect(within(header).queryByRole('button', { name: scopeLabel })).toBeNull();
      expect(retained.get('q')).toBe(seriesTitle);
      expect(JSON.parse(String(retained.get('condition')))).toEqual(archiveSearchCondition);
    });
  },
};

export const ArchiveNavigationOnScroll: Story = {
  tags: ['!dev', 'interaction'],
  name: 'Replace the top bar',
  args: { initialPath: entryPath('iona-venn'), headerMode: 'replace' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const view = canvasElement.ownerDocument.defaultView!;
    const desktop = view.matchMedia('(min-width: 768px)').matches;
    await canvas.findByRole('heading', { level: 1, name: 'Iona Venn' });
    const header = canvasElement.querySelector<HTMLElement>('[data-shell-header]')!;
    const masthead = canvasElement.querySelector<HTMLElement>('[data-zone-masthead]')!;
    view.scrollTo({ top: 0, behavior: 'instant' });

    const checkInlineMasthead = () => {
      expect(header).toHaveAttribute('data-zone-header-state', 'normal');
      expect(within(header).getByRole('link', { name: 'REZICS' })).toBeVisible();
      if (!desktop) expect(within(header).getByRole('button', { name: m.shell_open_navigation() })).toBeVisible();
      expect(header.querySelector('[data-zone-header-title]')).toBeNull();
      expect(masthead).toContainElement(canvas.getByRole('navigation', { name: 'Browse archive' }));
    };
    await waitFor(checkInlineMasthead);
    const toolbar = masthead.querySelector<HTMLElement>('[data-zone-toolbar]')!;
    await expect(await within(toolbar).findByRole('button', { name: m.report_more() })).toBeVisible();
    const search = header.querySelector('[data-header-search]')!;
    const handoff = masthead.getBoundingClientRect().bottom - header.offsetHeight;
    try {
      view.scrollTo({ top: Math.max(0, handoff - 24), behavior: 'instant' });
      await waitFor(checkInlineMasthead);

      view.scrollTo({ top: handoff + 64, behavior: 'instant' });
      await waitFor(() => {
        expect(header).toHaveAttribute('data-zone-header-state', 'replaced');
        expect(within(header).getByRole('link', { name: 'REZICS' })).toBeVisible();
        expect(within(header).queryByRole('button', { name: m.report_more() })).toBeNull();
        expect(within(header).getByRole('button', { name: m.account_menu() })).toBeVisible();
        const artwork = header.querySelector('[data-zone-header-artwork]')!;
        const title = within(header).getByRole('link', { name: archiveName });
        const menu = canvas.getByRole('navigation', { name: 'Browse archive' });
        if (desktop) expect(artwork).toBeVisible();
        expect(header).toContainElement(menu);
        expect(masthead).toContainElement(toolbar);
        expect(header.querySelectorAll('[data-header-search]')).toHaveLength(1);
        expect(header.querySelector('[data-header-search]')).toBe(search);
        const searchMode = header.querySelector<HTMLElement>('[data-shell-header-search]')?.dataset.searchPresentation;
        const items = [...menu.querySelectorAll('[data-zone-menu-item]')];
        const labels = ['World', 'Series', 'Formats', 'Editing guide', 'Wiki workshop', 'Reading order'];
        expect(items.map((item) => item.textContent)).toEqual(labels.slice(0, items.length));
        const overflow = within(menu).queryByRole('button', { name: 'Browse archive' });
        if (items.length < labels.length) {
          expect(overflow).toBeVisible();
          expect(overflow).toHaveTextContent(/^$/);
        } else expect(overflow).toBeNull();
        if (searchMode === 'field') {
          expect(overflow).toBeNull();
          expect(within(header).getByRole('combobox', { name: m.search_label() })).toBeVisible();
        } else {
          expect(searchMode).toBe('icon');
          expect(search.querySelector('.header-search-trigger')).toBeVisible();
        }
        expect(header.scrollWidth).toBeLessThanOrEqual(header.clientWidth + 1);
        if (desktop)
          expect(artwork.getBoundingClientRect().right).toBeLessThanOrEqual(title.getBoundingClientRect().left);
        expect(title.getBoundingClientRect().right).toBeLessThanOrEqual(menu.getBoundingClientRect().left);
        expect(menu.getBoundingClientRect().right).toBeLessThanOrEqual(search.getBoundingClientRect().left);
      });
    } finally {
      view.scrollTo({ top: 0, behavior: 'instant' });
    }
    await waitFor(checkInlineMasthead);
  },
};

export const AutoHideArchiveHeader: Story = {
  tags: ['!dev', 'interaction'],
  name: 'Hide and reveal on scroll',
  args: { initialPath: entryPath('iona-venn'), headerMode: 'auto-hide' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const view = canvasElement.ownerDocument.defaultView!;
    const header = canvasElement.querySelector<HTMLElement>('[data-shell-header]')!;
    const rail = canvas.queryByRole('navigation', { name: m.shell_navigation() });
    const railFollowsHeader = () => {
      if (rail)
        expect(Math.abs(rail.getBoundingClientRect().top - header.getBoundingClientRect().bottom)).toBeLessThan(2);
    };
    await canvas.findByRole('heading', { level: 1, name: 'Iona Venn' });
    try {
      view.scrollTo({ top: 390, behavior: 'instant' });
      await waitFor(() => expect(header).toHaveAttribute('data-zone-header-state', 'hidden'));
      await waitFor(railFollowsHeader);
      await expect(canvas.queryByRole('navigation', { name: 'Browse archive' })).toBeNull();
      view.scrollBy({ top: -80, behavior: 'instant' });
      await waitFor(() => expect(header).toHaveAttribute('data-zone-header-state', 'normal'));
      await waitFor(railFollowsHeader);
      await expect(canvas.getByRole('navigation', { name: 'Browse archive' })).toBeVisible();
    } finally {
      view.scrollTo({ top: 0, behavior: 'instant' });
    }
  },
};

export const TracePlaceHistory: Story = {
  tags: ['!dev', 'interaction'],
  name: 'Trace an event from a place',
  args: { initialPath: cataloguePath },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const eventTitle = 'The Unmarked Hour at North Sill';
    await canvas.findByRole('heading', { level: 1, name: directoryTitle });
    await userEvent.click(canvas.getByRole('link', { name: 'Browse world' }));
    await canvas.findByRole('heading', { level: 1, name: 'World' });
    await openArchiveBranch(canvasElement, 'Places');
    const places = await menuPanel(canvasElement).findByRole('link', { name: 'Places overview' });
    await expect(places).toHaveAttribute('href', appPath(groupPath('places')));
    await userEvent.click(places);
    await canvas.findByRole('heading', { level: 1, name: 'Places' });
    await userEvent.click(canvas.getByRole('link', { name: /^North Sill A stone signal station/ }));

    await canvas.findByRole('heading', { level: 1, name: 'North Sill' });
    const placeEvents = within(canvas.getByRole('region', { name: 'Events at North Sill' }));
    await expect(placeEvents.getAllByRole('link').map((link) => link.textContent)).toEqual([
      'The first coast survey',
      eventTitle,
    ]);
    const placeOrganizations = within(canvas.getByRole('region', { name: 'Organizations in these events' }));
    await expect(placeOrganizations.getByRole('link', { name: 'Tidemark Assembly' })).toHaveAttribute(
      'href',
      appPath(entryPath('tidemark-assembly-faction')),
    );
    await userEvent.click(placeEvents.getByRole('link', { name: eventTitle }));

    await canvas.findByRole('heading', { level: 1, name: eventTitle });
    const facts = within(canvas.getByRole('complementary', { name: 'Event details' }));
    await expect(facts.getByText('SR 109')).toBeVisible();
    const organizations = within(canvas.getByRole('region', { name: 'Organizations and roles' }));
    await expect(organizations.getByText(/^Later requested independent crew logs/)).toBeVisible();
    await userEvent.click(organizations.getByRole('link', { name: 'Tidemark Assembly' }));

    await canvas.findByRole('heading', { level: 1, name: 'Tidemark Assembly' });
    const organizationEvents = within(canvas.getByRole('region', { name: 'Events involving Tidemark Assembly' }));
    await userEvent.click(organizationEvents.getByRole('link', { name: eventTitle }));
    await canvas.findByRole('heading', { level: 1, name: eventTitle });
    const eventDetails = within(canvas.getByRole('complementary', { name: 'Event details' }));
    await userEvent.click(eventDetails.getByRole('link', { name: 'North Sill' }));
    await expect(await canvas.findByRole('heading', { level: 1, name: 'North Sill' })).toBeVisible();
    await followArchiveMenu(canvasElement, 'Places overview', 'Places');
    await canvas.findByRole('heading', { level: 1, name: 'Places' });
    await openArchiveBranch(canvasElement);
    const back = await menuPanel(canvasElement).findByRole('link', { name: 'World overview' });
    await userEvent.click(back);
    await canvas.findByRole('heading', { level: 1, name: 'World' });
    await followArchiveMenu(canvasElement, directoryTitle);
    await expect(await canvas.findByRole('heading', { level: 1, name: directoryTitle })).toBeVisible();
  },
};
