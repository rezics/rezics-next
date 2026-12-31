import { useStoryMember } from '../../support/visitor';
import { chooseSelectOptionByName } from '../../support/select-option';
import { useCallback } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import type { View } from '@rezics/composition';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { revealSubjectView, toggleSubjectDisclosure } from '../open-view';
import { WorkRatingSourcesContext } from '../../../features/pages/work-rating-sources';
import { animeWorkRatingSources } from '../work-rating-sources';
import { m } from '../../../paraglide/messages.js';
import accounts from '../../../kernel/recorded/accounts.json';
import {
  anime,
  animeCharacter,
  animeCoDirector,
  animeDirector,
  animeEpisodes,
  animeId,
  animeRealm,
  animeSeasons,
  animeSpecial,
  animeSummary,
  animeSynopsisDocument,
  animeSynopsisChoices,
  driver,
  filmCastSize,
  filmClips,
  filmStills,
} from '../../../kernel/fixtures/anime-showcase';
import { failNextChecklistPage, selectAnimeShowcase, type AnimeScenario } from '../../../kernel/fake/anime-showcase';
import { screenEpisodeSubjectHref } from '../../../features/catalogue/screen-episode-reader/navigation';
import { subjectVisitReturn, summaryReadingReturn } from '../../../features/pages/subject-visit-navigation';
import { subjectHref, subjectViewHref } from '../../../subject/subject-href';
import { getLocale } from '../../../paraglide/runtime.js';
import { PageStory, type PageStoryContext } from '../../page';

type Entry =
  | 'series'
  | 'film'
  | 'season'
  | 'episode'
  | 'direct-episode'
  | 'video-episode'
  | 'later-window'
  | 'sparse-season'
  | 'progress';

/** Direct entries use the same membership ids and one-hop return addresses as a manual visit. */
function entryPath(entry: Entry, locale: string, view: View, realm: boolean) {
  const identity = (id: string) => ({ id, label: animeSummary(id, locale).label.value });
  const query = realm ? `?realm=${animeRealm}` : '';
  const seriesPath = `${subjectHref(identity(anime.id), locale).href}${query}`;
  const source = (address: string) => {
    const url = new URL(address, 'https://rezics.invalid');
    return { pathname: url.pathname, searchStr: url.search, hash: url.hash };
  };
  const hrefs = { subjectHref, visitReturn: subjectVisitReturn };
  const season = animeSeasons[entry === 'sparse-season' ? 2 : 0]!;
  if (entry === 'season' && view === 'contents') return subjectViewHref(identity(season.id), locale, view, query);
  const membership = season.statements['schema:isPartOf']![0]!;
  const seasonPath = screenEpisodeSubjectHref(
    { id: season.id, membershipId: membership.id },
    identity(season.id).label,
    locale,
    source(seriesPath),
    hrefs,
  );
  if (entry === 'season' || entry === 'sparse-season') return seasonPath;
  const seasonUrl = new URL(seasonPath, 'https://rezics.invalid');
  if (entry === 'later-window') {
    seasonUrl.searchParams.set('screenCursor', 'anime:schema:isPartOf:20');
    return `${seasonUrl.pathname}${seasonUrl.search}#screen-episode-list`;
  }
  if (entry === 'video-episode') return subjectViewHref(identity(animeEpisodes[11]!.id), locale, view, query);
  if (entry === 'direct-episode') return subjectViewHref(identity(animeEpisodes[9]!.id), locale, view, query);
  if (entry === 'episode') {
    const episode = animeEpisodes[20]!;
    const statement = episode.statements['schema:isPartOf']![0]!;
    // The exact parent frontier is the later native window, not a title-derived episode index.
    seasonUrl.searchParams.set('screenCursor', 'anime:schema:isPartOf:20');
    return screenEpisodeSubjectHref(
      { id: episode.id, membershipId: statement.id },
      identity(episode.id).label,
      locale,
      source(`${seasonUrl.pathname}${seasonUrl.search}`),
      hrefs,
    );
  }
  if (entry === 'progress') {
    // The first season is the direct parent of the episodes. The series owns seasons.
    return `/${locale}/library/progress/${animeId(501)}`;
  }
  return subjectViewHref(identity(entry === 'film' ? animeSpecial.id : anime.id), locale, view, query);
}

function AnimeStory({
  entry = 'series',
  view = 'overview',
  member: fixedMember,
  scenario = 'rich',
  realm = false,
  onReady,
}: {
  entry?: Entry;
  view?: View;
  member?: boolean;
  scenario?: AnimeScenario;
  realm?: boolean;
  onReady?: (context: PageStoryContext) => () => void;
}) {
  const locale = getLocale();
  const member = useStoryMember(fixedMember);
  const prepareFixture = useCallback(() => {
    selectAnimeShowcase(scenario);
    return () => selectAnimeShowcase();
  }, [scenario]);
  return (
    <WorkRatingSourcesContext.Provider
      value={
        entry === 'series' && view === 'overview' && scenario === 'rich'
          ? animeWorkRatingSources(realm)
          : scenario === 'realm-fallback'
            ? {
                subjectId: anime.id,
                place: { id: animeRealm, name: 'Observatory night visitors' },
              }
            : undefined
      }
    >
      <PageStory
        key={`${locale}:${member}:${entry}:${view}:${scenario}:${realm}`}
        prepareFixture={prepareFixture}
        {...(onReady ? { onReady } : {})}
        previewNewTabs
        visitor={member ? 'Signed In' : 'Signed Out'}
        accountId={member ? accounts.accounts[0]!.id : undefined}
        credentialMode={member ? 'session' : 'anonymous'}
        path={entryPath(entry, locale, view, realm)}
        audienceFixture={scenario === 'rich' && !realm ? 'screen' : undefined}
        ratingsFixture={
          entry === 'sparse-season'
            ? 'subject-ratings-empty'
            : entry === 'series' && view === 'overview' && scenario === 'rich'
              ? 'subject-ratings-realms'
              : 'subject-ratings-global'
        }
      />
    </WorkRatingSourcesContext.Provider>
  );
}

const meta = {
  title: 'Subjects/Screen Works/Film and TV',
  id: 'pages-library-anime',
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'Explore The Last Observatory, an original anime series, and its companion film. Follow a season into an episode, return to the same place, browse stills and clips, or switch the synopsis language. The last season has only a title. Progress belongs to the signed-in viewer.',
      },
    },
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

async function showCommunityTools(canvasElement: HTMLElement) {
  const summary = await waitFor(() => {
    const toggle = canvasElement.querySelector<HTMLElement>('[data-slot="reading-overview-tools"] > summary');
    expect(toggle).toBeVisible();
    return toggle!;
  });
  if (!summary.closest('details')!.open) await toggleSubjectDisclosure(summary, true);
  return summary;
}

async function seriesReadsReady(canvasElement: HTMLElement) {
  const summary = await showCommunityTools(canvasElement);
  const page = within(canvasElement);
  await waitFor(() => {
    const counts = page.getByRole('group', { name: m.subject_reaction_counts_group() });
    expect(counts).toHaveAttribute('aria-busy', 'false');
    expect(counts.querySelector('[data-slot="reactions"]')).toHaveAccessibleName(m.reaction_reactions());
    expect(within(counts).queryByRole('button')).toBeNull();
    expect(page.queryByText(m.subject_reaction_recovery_failure())).toBeNull();
    expect(page.queryByText(m.subject_reaction_recovery_pending())).toBeNull();
    expect(page.queryByText(m.subject_purchase_pending())).toBeNull();
    expect(page.queryByText(m.subject_purchase_unavailable())).toBeNull();
    expect(page.queryByText(m.subject_purchase_denied())).toBeNull();
    expect(page.queryByRole('button', { name: m.subject_purchase_retry() })).toBeNull();
    expect(canvasElement.querySelector('[data-slot="subject-public-offers"]')).toBeNull();
  });
  await toggleSubjectDisclosure(summary, false);
}

export const Series = {
  name: 'Anime series',
  render: () => <AnimeStory />,
} satisfies Story;

export const SeriesInteractions: Story = {
  render: Series.render,
  tags: ['!dev', 'interaction'],
  async play({ canvasElement }) {
    const locale = getLocale();
    const slot = (name: string) => canvasElement.querySelector(`[data-slot="${name}"]`);
    await waitFor(() => expect(slot('profile-group-cast')).toBeVisible());
    await seriesReadsReady(canvasElement);
    const pathname = (href: string) => new URL(href, document.baseURI).pathname;
    const header = within(slot('subject-header') as HTMLElement);
    for (const director of [animeDirector, animeCoDirector]) {
      const link = header.getByRole<HTMLAnchorElement>('link', { name: director.label });
      await expect(link.pathname).toBe(pathname(subjectHref(director, locale).href));
    }

    const cast = slot('profile-group-cast') as HTMLElement;
    await expect(cast).toBeVisible();
    const name = animeSummary(animeCharacter.id, locale).label.value;
    const characters = within(slot('work-character-preview') as HTMLElement);
    const directory = characters.getByRole<HTMLAnchorElement>('link', { name: m.subject_characters() });
    await expect(directory.pathname).toBe(pathname(entryPath('series', locale, 'characters', false)));
    const profile = subjectHref({ id: animeCharacter.id, label: name }, locale);
    for (const group of [within(cast), characters]) {
      const character = group.getByRole<HTMLAnchorElement>('link', { name });
      await expect(character.pathname).toBe(pathname(profile.href));
    }
    const passage = slot('subject-summary')!.querySelector<HTMLElement>('[data-slot="summary-disclosure"]')!;
    const synopsis = within(passage.querySelector('details')!);
    const preview = () => passage.querySelector('[data-disclosure-preview]');
    // The expanded document installs new block nodes. Always inspect the currently mounted paragraph.
    const thirdParagraph = () => synopsis.getByText(/The first season follows a year of departures and reunions/);
    const toggle = passage.querySelector('summary')!;
    const more = toggle.querySelector('[data-disclosure-state="closed"]')!;
    const evidence = () =>
      within(slot('subject-sources') as HTMLElement).getByRole<HTMLAnchorElement>('link', {
        name: m.sources_selected_synopsis(),
      });
    const returnSelection = () => {
      const via = new URL(evidence().href).searchParams.get('via');
      return via ? summaryReadingReturn(new URL(via, document.baseURI).hash) : undefined;
    };
    const { id: documentId, candidateId, digest } = animeSynopsisDocument();
    const selection = { documentId, candidateId, digest, locale, focus: 'evidence' };
    await expect(more).toBeVisible();
    await expect(preview()).toBeVisible();
    await expect(thirdParagraph()).not.toBeVisible();
    await expect(evidence()).toBeVisible();
    await expect(returnSelection()).toMatchObject(selection);
    await expect(returnSelection()?.expanded).toBeUndefined();
    await toggleSubjectDisclosure(toggle, true);
    await waitFor(() => expect(returnSelection()).toMatchObject({ ...selection, expanded: true }));
    await expect(toggle.querySelector('[data-disclosure-state="open"]')).toBeVisible();
    await expect(preview()).not.toBeVisible();
    await waitFor(() => expect(thirdParagraph()).toBeVisible());
    await toggleSubjectDisclosure(toggle, false);
    await waitFor(() => expect(returnSelection()?.expanded).toBeUndefined());
    await expect(returnSelection()).toMatchObject(selection);
    await expect(more).toBeVisible();
    await expect(preview()).toBeVisible();
    await expect(thirdParagraph()).not.toBeVisible();

    const episodes = canvasElement.querySelector('[data-screen-episode-list]')!;
    const metadata = slot('screen-metadata')!;
    await expect(episodes.compareDocumentPosition(metadata) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const publication = slot('work-publication')!;
    await expect(publication).toHaveTextContent(m.work_overview_episodes({ count: '28' }));
    await expect(publication.querySelector('time[datetime="2023-04"]')).toBeVisible();
    await expect(publication.querySelector('time[datetime="2025-09-27"]')).toBeVisible();
    await expect(metadata.querySelector('[data-screen-field="schema:datePublished"] time')).toHaveAttribute(
      'datetime',
      '2023',
    );

    const activeTab = (view: View) => slot('view-tabs')?.querySelector<HTMLAnchorElement>(`[data-view="${view}"]`);
    await expect(activeTab('overview')).toHaveAttribute('aria-selected', 'true');
    const credits = activeTab('credits')!;
    await revealSubjectView(credits);
    await expect(credits.pathname).toBe(pathname(entryPath('series', locale, 'credits', false)));
    credits.focus();
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(activeTab('credits')).toHaveAttribute('aria-current', 'page'));
    const overview = canvasElement.querySelector<HTMLAnchorElement>('[data-slot="subject-header"] #subject-heading a')!;
    await expect(overview.href).toBe(activeTab('overview')!.href);
    overview.focus();
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(activeTab('overview')).toHaveAttribute('aria-selected', 'true'));
    await seriesReadsReady(canvasElement);
  },
};
export const SynopsisLanguages: Story = {
  name: 'Synopsis languages and sources',
  render: () => <AnimeStory scenario="synopses" />,
  async play({ canvasElement }) {
    const scope = within(canvasElement);
    const choice = await scope.findByRole('combobox', { name: m.subject_synopsis_choice() });
    const names = new Intl.DisplayNames([getLocale()], { type: 'language' });
    const otherEnglish = `${names.of('en')} · ${m.subject_synopsis_candidate({ number: 2 })}`;
    for (const [item, label, excerpt] of [
      [animeSynopsisChoices[0]!, otherEnglish, 'On the last train home'],
      [animeSynopsisChoices[1]!, names.of('ja')!, '海辺の天文台'],
    ] as const) {
      await chooseSelectOptionByName(choice, label);
      await waitFor(() => {
        expect(choice).toHaveTextContent(label);
        expect(canvasElement.querySelector('#subject-summary-reading')).toHaveTextContent(excerpt);
        const link = scope.getByRole<HTMLAnchorElement>('link', { name: m.sources_selected_synopsis() });
        const via = new URL(link.href).searchParams.get('via');
        expect(via && summaryReadingReturn(new URL(via, document.baseURI).hash)).toMatchObject({
          candidateId: item.statement.id,
          documentId: item.document.id,
          language: item.document.language,
          digest: item.document.digest,
        });
      });
    }
  },
};
export const Film: Story = {
  name: 'Film',
  render: () => <AnimeStory entry="film" member={false} />,
};

export const FilmMember: Story = { globals: { visitor: 'member' }, render: () => <AnimeStory entry="film" /> };

export const FilmInteractions: Story = {
  tags: ['!dev', 'interaction'],
  render: () => <AnimeStory entry="film" />,
  async play({ canvasElement }) {
    const page = within(canvasElement);
    await expect(await page.findByText(/the night bus driver finds an unstamped letter/)).toBeVisible();
    await expect(await page.findByText('A city caught between stops')).toBeVisible();
    const showCover = await page.findByRole('button', { name: m.subject_cover_open({ title: animeSpecial.label }) });
    await userEvent.click(showCover);
    const coverViewer = await within(canvasElement.ownerDocument.body).findByRole('dialog', {
      name: animeSpecial.label,
    });
    await waitFor(() =>
      expect(within(coverViewer).getByRole('link', { name: 'Authored Observatory artwork' })).toBeVisible(),
    );
    await userEvent.click(within(coverViewer).getByRole('button', { name: m.subject_cover_close() }));
    await waitFor(() => expect(showCover).toHaveFocus());
    const facts = await waitFor(() => {
      const section = canvasElement.querySelector<HTMLElement>('[data-slot="screen-metadata"]');
      expect(section?.querySelector('h2 a')).toBeVisible();
      expect(canvasElement.querySelector('[data-slot="profile-group-cast"] a[href*="node=credit"]')).toBeVisible();
      return section!;
    });
    const rows = facts.querySelectorAll('[data-slot="fact-row"]');
    await expect(rows.length).toBeLessThanOrEqual(6);
    const publication = canvasElement.querySelector('[data-slot="subject-header"] [data-slot="work-publication"]')!;
    const unit = (unit: string, amount: number) =>
      new Intl.NumberFormat(getLocale(), { style: 'unit', unit, unitDisplay: 'short' }).format(amount);
    await expect(publication).toHaveTextContent(unit('hour', 1) + ' ' + unit('minute', 16));
    await expect(publication).toHaveTextContent('Animated feature');
    await expect(publication.querySelector('time')).toHaveAttribute('datetime', '2024-08');
    await expect(facts.querySelector('[data-screen-field="schema:duration"]')).toBeNull();
    const company = canvasElement.querySelector(
      '[data-slot="screen-credits-facts"] [data-screen-field="schema:productionCompany"]',
    )!;
    await expect(company.querySelector('[data-slot="fact-row-link"]')).toHaveAttribute(
      'href',
      `${subjectViewHref(animeSpecial, getLocale(), 'credits')}?node=credit-schema-productionCompany#credit-schema-productionCompany`,
    );
    await expect(company.querySelector('[data-slot="fact-row-chevron"]')).toBeVisible();
    await expect(within(company.querySelector('dd')!).getByRole('link', { name: 'Studio Blue Hour' })).toHaveAttribute(
      'href',
      expect.stringContaining('/studio-blue-hour'),
    );
    const cast = canvasElement.querySelector('[data-slot="profile-group-cast"]')!;
    for (const property of ['P161', 'P725'])
      await expect(cast.querySelector(`a[href*="node=credit-wdt-${property}"]`)).toBeVisible();
    await expect(cast.querySelector('[data-slot="count"]')).toHaveTextContent(String(filmCastSize));
    await expect(cast.querySelectorAll('[data-slot="screen-cast-facts"] > li')).toHaveLength(6);
    const official = within(facts as HTMLElement).getByRole('link', {
      name: 'https://blue-hour.example/observatory/letter',
    });
    await expect(official).toHaveAttribute('href', 'https://blue-hour.example/observatory/letter');
    await expect(canvasElement.querySelector('[data-screen-episode-list]')).toBeNull();

    const details = within(facts as HTMLElement).getByRole('link', {
      name: m.subject_details(),
    });
    await expect(details).toHaveAttribute('href', subjectViewHref(animeSpecial, getLocale(), 'details'));
    await userEvent.click(details);
    await waitFor(() =>
      expect(canvasElement.querySelector('[data-slot="view-tabs"] [data-view="details"]')).toHaveAttribute(
        'aria-current',
        'page',
      ),
    );
    await userEvent.click(
      canvasElement.querySelector<HTMLAnchorElement>('[data-slot="subject-header"] #subject-heading a')!,
    );
    await waitFor(() =>
      expect(canvasElement.querySelector('[data-slot="view-tabs"] [data-view="overview"]')).toHaveAttribute(
        'aria-selected',
        'true',
      ),
    );

    const gallery = await waitFor(() => {
      const section = canvasElement.querySelector<HTMLElement>('[data-slot="screen-gallery-preview"]')!;
      expect(section).toBeVisible();
      return section;
    });
    const preview = within(gallery);
    const strip = within(preview.getByRole('group', { name: m.subject_gallery_choose() }));
    await expect(strip.getAllByRole('button')).toHaveLength(filmStills.length + filmClips.length);
    await userEvent.click(strip.getByRole('button', { name: filmClips[0]!.title }));
    await userEvent.click(await preview.findByRole('button', { name: m.video_player_show() }));
    await userEvent.click(
      await preview.findByRole('button', { name: m.video_player_check({ host: 'developer.mozilla.org' }) }),
    );
    await expect(
      await preview.findByRole('link', { name: m.subject_gallery_watch_source({ host: 'developer.mozilla.org' }) }),
    ).toHaveAttribute('href', filmClips[0]!.href);
    const visitGallery = preview.getByRole('link', {
      name: m.subject_gallery(),
    });
    await userEvent.click(visitGallery);
    await waitFor(() => {
      expect(gallery).not.toBeInTheDocument();
      expect(canvasElement.querySelector('[data-slot="view-tabs"] [data-view="gallery"]')).toHaveAttribute(
        'aria-current',
        'page',
      );
    });
    const selection = await page.findByRole('combobox', { name: m.subject_gallery_choose() });
    await expect(selection).toHaveTextContent(filmClips[0]!.title);
    await chooseSelectOptionByName(selection, filmStills[0]!.title);
    const artwork = await waitFor(() => {
      const button = page.getByRole('button', { name: m.subject_artwork_reveal() });
      expect(button).toBeEnabled();
      return button;
    });
    await userEvent.click(artwork);
    await expect(await page.findByRole('img', { name: new RegExp(filmStills[0]!.title, 'i') })).toBeVisible();
    await chooseSelectOptionByName(
      page.getByRole('combobox', { name: m.subject_gallery_choose() }),
      filmClips[0]!.title,
    );
    await userEvent.click(await page.findByRole('button', { name: m.video_player_show() }));
    await userEvent.click(
      await page.findByRole('button', { name: m.video_player_check({ host: 'developer.mozilla.org' }) }),
    );
    await expect(
      await page.findByRole('link', { name: m.subject_gallery_watch_source({ host: 'developer.mozilla.org' }) }),
    ).toHaveAttribute('href', filmClips[0]!.href);
  },
};

export const FilmGallery: Story = { render: () => <AnimeStory entry="film" view="gallery" /> };
export const FilmDetails: Story = { render: () => <AnimeStory entry="film" view="details" /> };
export const FilmCharacters: Story = {
  name: 'Film characters and performances',
  render: () => <AnimeStory entry="film" view="characters" />,
  parameters: {
    docs: {
      description: {
        story:
          'Compare the driver’s live-action prologue with Nagi’s Japanese and English performances. The series has a different lead and only one voice credit for Nagi.',
      },
    },
  },
};
export const FilmCredits: Story = {
  render: () => <AnimeStory entry="film" view="credits" />,
  async play({ canvasElement }) {
    const canvas = within(canvasElement);
    const name = animeSummary(animeCharacter.id, getLocale()).label.value;
    const voice = await canvas.findByRole('region', { name });
    await expect(within(voice).getAllByRole('link', { name })).toHaveLength(1);
    await expect(within(voice).getByRole('link', { name: 'Hana Mori' })).toBeVisible();
    await expect(within(voice).getByRole('link', { name: 'Mara Hart' })).toBeVisible();
    await expect(voice).toHaveTextContent('M. Hart');
    const actor = canvas.getByRole('region', { name: animeSummary(driver.id, getLocale()).label.value });
    await expect(within(actor).getByRole('link', { name: 'Kota Fujii' })).toBeVisible();
  },
};
export const CoverWithheld: Story = {
  render: () => <AnimeStory entry="film" member={false} scenario="withheld-cover" />,
  async play({ canvasElement }) {
    const page = within(canvasElement);
    const revealControls = await page.findAllByRole('button', { name: m.subject_cover_reveal() });
    await expect(revealControls[0]).toBeVisible();
    const labels = page.getAllByText(m.subject_cover_withheld());
    await expect(labels.some((label) => label.closest('[data-slot="cover"][data-state="withheld"]'))).toBe(true);
    await expect(page.queryByRole('button', { name: m.subject_cover_open({ title: animeSpecial.label }) })).toBeNull();
  },
};

export const RatingSources: Story = {
  tags: ['!dev', 'interaction'],
  render: Series.render,
  async play({ canvasElement }) {
    await within(canvasElement).findByText('A place worth keeping the lights on for', {}, { timeout: 15000 });
    const section = await within(canvasElement).findByRole('region', { name: m.subject_ratings() }, { timeout: 15000 });
    const ratings = () => within(within(canvasElement).getByRole('region', { name: m.subject_ratings() }));
    const prompt = await ratings().findByText('How well does the animation convey movement?');
    await expect(prompt).toBeVisible();
    await expect(section.querySelectorAll('[data-slot="work-rating-question"]')).toHaveLength(1);
    await userEvent.click(ratings().getByRole('button', { name: m.work_rating_skip() }));
    await expect(prompt).not.toBeInTheDocument();
    await expect(ratings().getByText(m.rating_source_details(), { selector: 'summary' })).toHaveFocus();
    const score = new Intl.NumberFormat(getLocale(), { minimumFractionDigits: 2 }).format(8.4);
    await waitFor(
      async () => {
        const panel = () => within(ratings().getByRole('group', { name: m.subject_ratings() }));
        await expect(
          panel().getByRole('img', { name: m.rating_public_mean({ mean: score, maximum: '10' }) }),
        ).toBeVisible();
        await expect(panel().getByRole('figure')).toBeVisible();
      },
      { timeout: 15000 },
    );
    await expect(within(canvasElement).getByRole('link', { name: m.work_reviews_heading() })).toHaveAttribute(
      'href',
      expect.stringContaining('/reviews'),
    );
    const details = () => ratings().getByText(m.rating_source_details(), { selector: 'summary' });
    await userEvent.click(details());
    await expect(await ratings().findByText(m.subject_ratings_provenance())).toBeVisible();
    await expect(ratings().queryByRole('button', { name: m.work_rating_skip() })).toBeNull();
    await expect(ratings().getByRole('link', { name: m.sources_open_detail() })).toHaveAttribute(
      'href',
      expect.stringContaining('/sources'),
    );
    await userEvent.click(details());
    await expect(ratings().getByText(m.subject_ratings_provenance())).not.toBeVisible();
  },
};
export const RealmWithoutAdoption: Story = {
  render: () => <AnimeStory realm scenario="realm-fallback" />,
};
export const RealmReviews: Story = {
  tags: ['!dev', 'interaction'],
  render: () => <AnimeStory realm />,
  async play({ canvasElement }) {
    const page = within(canvasElement);
    const ratings = within(await page.findByRole('region', { name: m.subject_ratings() }));
    const place = 'Observatory night visitors';
    await expect(await ratings.findByText(m.work_rating_members({ name: place }))).toBeVisible();
    await expect(ratings.getByText(m.work_rating_count({ count: '36' }))).toBeVisible();
    const visit = await page.findByRole('link', { name: m.work_reviews_in({ place }) });
    await expect(visit).toHaveAttribute('href', expect.stringContaining(`/${anime.id}/`));
    await expect(visit).toHaveAttribute('href', expect.stringContaining(`/reviews?realm=${animeRealm}`));
    await userEvent.click(visit);
    await expect(await page.findByText('The missing night bus', {}, { timeout: 15000 })).toBeVisible();
    const write = canvasElement.querySelector<HTMLAnchorElement>('#write-review')!;
    await expect(write).toHaveAttribute('href', expect.stringContaining(`/${anime.id}/publish/${animeRealm}/review`));
    await expect(new URL(write.href).searchParams.get('returnTo')).toContain(`realm=${animeRealm}`);
    const back = page.getByRole('link', { name: m.work_global_reviews() });
    await expect(back).toHaveAttribute('href', entryPath('series', getLocale(), 'reviews', false));
    await userEvent.click(back);
    await expect(
      await page.findByText('A place worth keeping the lights on for', {}, { timeout: 15000 }),
    ).toBeVisible();
    await expect(page.queryByText('The missing night bus')).toBeNull();
  },
};
export const SignedOut: Story = {
  globals: { visitor: 'guest' },
  name: 'Series for visitors',
  render: () => <AnimeStory />,
};
export const VisitorActions: Story = {
  globals: { visitor: 'guest' },
  tags: ['!dev', 'interaction'],
  render: () => <AnimeStory member={false} />,
  play: ({ canvasElement }) => seriesReadsReady(canvasElement),
};
export const Contents: Story = { render: () => <AnimeStory view="contents" /> };
export const Characters: Story = { render: () => <AnimeStory view="characters" /> };
export const Credits: Story = { render: () => <AnimeStory view="credits" /> };
export const Relations: Story = { render: () => <AnimeStory view="relations" /> };
export const Reviews: Story = { render: () => <AnimeStory view="reviews" /> };
export const ReviewScoreRanges: Story = {
  name: 'Interaction · inspect scores and read matching reviews',
  tags: ['!dev', 'interaction'],
  globals: { locale: 'en' },
  render: () => <AnimeStory view="reviews" />,
  async play({ canvasElement }) {
    const page = within(canvasElement);
    const band = (upper: number) => canvasElement.querySelector<HTMLAnchorElement>(`[data-star-band="${upper}"]`)!;
    const summary = () => canvasElement.querySelector<HTMLElement>('[data-slot="score-ranges"] summary')!;
    const jump = { name: m.work_read_reviews() };
    await page.findByRole('button', jump, { timeout: 15_000 });
    await expect(await page.findByText('Showing 1–6 of 7 reviews')).toBeVisible();
    await waitFor(() => expect(band(9)).toHaveAccessibleName(/8\.5–9.*860.*71%/));
    await toggleSubjectDisclosure(summary(), true);
    const table = within(page.getByRole('table', { name: m.work_rating_ranges() }));
    const row = (range: string) => within(table.getByText(range).closest('tr')!);
    await expect(row('0–1').getByText('0 × 0')).toBeVisible();
    await expect(row('0–1').getByText('0.5 × 0')).toBeVisible();
    await expect(row('0–1').getByText('1 × 0')).toBeVisible();
    await expect(row('8.5–9').getByText('8.5 × 700')).toBeVisible();
    await expect(row('8.5–9').getByText('9 × 160')).toBeVisible();
    await expect(row('9.5–10').getByText('43')).toBeVisible();
    await expect(row('9.5–10').getByText('10 × 13')).toBeVisible();
    await toggleSubjectDisclosure(summary(), false);

    await userEvent.click(band(1));
    await expect(await page.findByText(m.search_no_results())).toBeVisible();
    await expect(page.queryByRole('button', jump)).toBeNull();
    await expect(band(1)).toHaveAccessibleName(/0–1.*Clear score range/);
    await userEvent.click(band(1));
    await page.findByText('Showing 1–6 of 7 reviews');
    await userEvent.click(band(9));
    await expect(await page.findByText(m.work_reviews_citing({ range: '8.5–9' }))).toBeVisible();
    await expect(await page.findByText('2 reviews')).toBeVisible();
    await expect(page.getByText('1,203 ratings')).toBeVisible();
    await expect(summary()).toHaveTextContent('8.5–9 · 860 ratings');
    const scores = canvasElement.querySelectorAll('[data-slot="subject-review"] [data-slot="review-score"]');
    await expect(scores).toHaveLength(2);
    await expect(scores[0]).toHaveTextContent('8.5 / 10');
    await expect(scores[1]).toHaveTextContent('9 / 10');
    await userEvent.click(page.getByRole('button', jump));
    await expect(page.getByRole('link', { name: 'The music between the conversations' })).toHaveFocus();
  },
};
export const Discussion: Story = { render: () => <AnimeStory view="discussion" /> };
export const Lists: Story = { render: () => <AnimeStory view="lists" /> };
export const Details: Story = { render: () => <AnimeStory view="details" /> };
export const PublicRecovery: Story = {
  render: () => <AnimeStory entry="later-window" member={false} scenario="episode-page-recovery" />,
};
export const RecoverLaterEpisode: Story = {
  tags: ['!dev', 'interaction'],
  render: () => <AnimeStory entry="later-window" member={false} scenario="episode-page-recovery" />,
  async play({ canvasElement }) {
    const page = within(canvasElement);
    const list = await page.findByRole('region', { name: m.screen_episode_reader_episodes_title() });
    await userEvent.click(await within(list).findByRole('button', { name: m.status_retry() }, { timeout: 15000 }));
    await page.findByText(m.screen_episode_reader_empty_range(), {}, { timeout: 15000 });
    await userEvent.click(page.getByRole('link', { name: m.screen_episode_reader_continue() }));
    const finale = animeSummary(animeEpisodes[21]!.id, getLocale()).label.value;
    await expect(await page.findByRole('link', { name: finale }, { timeout: 15000 })).toBeVisible();
  },
};
let episodePage: PageStoryContext | undefined;
function rememberEpisodePage(context: PageStoryContext) {
  episodePage = context;
  return () => {
    if (episodePage === context) episodePage = undefined;
  };
}

export const PublicEpisodeReturn: Story = {
  tags: ['!dev', 'interaction'],
  render: () => <AnimeStory member={false} onReady={rememberEpisodePage} />,
  async play({ canvasElement }) {
    const page = within(canvasElement);
    const season = animeSeasons[0]!;
    const middle = animeEpisodes[17]!;
    const finale = animeEpisodes[21]!;
    const label = (subject: typeof season) => animeSummary(subject.id, getLocale()).label.value;
    const link = (name: string) => page.findByRole('link', { name, exact: true }, { timeout: 15000 });
    async function open(name: string) {
      (await link(name)).focus();
      await userEvent.keyboard('{Enter}');
    }
    async function returned(subject: typeof season) {
      const item = (await link(label(subject))).closest('li');
      await waitFor(() => expect(item).toHaveFocus());
      await expect(item).toHaveAttribute('aria-current', 'true');
      await expect(item?.querySelector('[id^="screen-episode-evidence-"]')).toBeNull();
    }
    await open(label(season));
    await userEvent.click(await page.findByRole('button', { name: '16–20' }, { timeout: 15000 }));
    await open(label(middle));
    await link(m.screen_episode_reader_return());
    if (!episodePage) throw new Error('The season router did not mount.');
    episodePage.router.history.back();
    await returned(middle);
    const range = (name: string) => page.getByRole('button', { name });
    await expect(range('16–20')).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(range('21–22'));
    await expect(page.queryByRole('link', { name: label(middle) })).toBeNull();
    await open(label(finale));
    await open(m.screen_episode_reader_return());
    await returned(finale);
    await expect(range('21–22')).toHaveAttribute('aria-pressed', 'true');
    await expect(range('1–5')).toBeInTheDocument();
    await open(m.screen_episode_reader_return());
    await returned(season);
  },
};
export const Season: Story = { render: () => <AnimeStory entry="season" /> };
export const SeasonContents: Story = {
  name: 'Season contents · episodes',
  render: () => <AnimeStory entry="season" view="contents" member={false} />,
};
export const SeasonEpisodePositions: Story = {
  tags: ['!dev', 'interaction'],
  render: () => <AnimeStory entry="season" view="contents" member={false} scenario="mixed-episode-positions" />,
  async play({ canvasElement }) {
    const page = within(canvasElement);
    const numbered = (position: string) =>
      m.screen_episode_reader_numbered({ kind: m.screen_episode_reader_episode(), position });
    async function card(index: number) {
      const name = animeSummary(animeEpisodes[index]!.id, getLocale()).label.value;
      const link = await page.findByRole('link', { name, exact: true }, { timeout: 15000 });
      return link.closest<HTMLElement>('[data-statement]')!;
    }
    await expect(within(await card(1)).getByText(numbered('2'))).toBeVisible();
    canvasElement.querySelector<HTMLAnchorElement>('a[rel="next"]')!.focus();
    await userEvent.keyboard('{Enter}');
    await expect(within(await card(12)).getByText(numbered('13'))).toBeVisible();
    for (const index of [13, 14]) {
      const name = animeSummary(animeEpisodes[index]!.id, getLocale()).label.value;
      await expect((await card(index)).innerText.trim()).toBe(name);
    }
    await expect(within(await card(15)).getByText('SP 1')).toBeVisible();
    await expect(within(await card(16)).getByText(numbered('28'))).toBeVisible();
  },
};
export const Episode: Story = { render: () => <AnimeStory entry="episode" /> };
export const DirectEpisode: Story = {
  name: 'Episode from a shared link',
  render: () => <AnimeStory entry="direct-episode" member={false} />,
};
export const EpisodeWithVideo: Story = {
  name: 'Episodes and chapters in the watch panel',
  render: () => <AnimeStory entry="video-episode" member={false} />,
};
export const ChooseNearbyEpisode: Story = {
  tags: ['!dev', 'interaction'],
  render: () => <AnimeStory entry="episode" member={false} />,
  async play({ canvas, userEvent }) {
    const name = (index: number) => animeSummary(animeEpisodes[index]!.id, getLocale()).label.value;
    const picker = () =>
      canvas.findByRole('navigation', { name: m.screen_episode_reader_episodes_title() }, { timeout: 15000 });
    const first = await picker();
    await expect(first.querySelector('[aria-current="page"]')).toHaveTextContent(name(20));
    const expand = within(first).getByRole('button', { name: m.home_see_all() });
    await userEvent.click(expand);
    const list = await canvas.findByRole('complementary', { name: m.screen_episode_reader_episodes_title() });
    const other = within(list).getByRole('link', { name: new RegExp(name(21)) });
    other.focus();
    await userEvent.keyboard('{Enter}');
    await waitFor(
      async () => {
        const current = await picker();
        await expect(current).toBe(first);
        await expect(other).toHaveAttribute('aria-current', 'page');
        await expect(other).toHaveFocus();
        const season = within(current).getByRole('link', { name: m.screen_episode_reader_season_ratings() });
        await expect(season.getAttribute('href')).toContain('/subjects/' + animeSeasons[0]!.id + '/');
        await expect(season.getAttribute('href')).toContain('/reviews');
      },
      { timeout: 15000 },
    );
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(expand).toHaveFocus());
    await expect(first.querySelector('[aria-current="page"]')).toHaveTextContent(name(21));
    const back = within(first).getByRole('link', { name: m.screen_episode_reader_return() });
    back.focus();
    await userEvent.keyboard('{Enter}');
    const restored = (await canvas.findByRole('link', { name: name(21), exact: true }, { timeout: 15000 })).closest(
      'li',
    );
    await waitFor(() => expect(restored).toHaveFocus());
    await expect(restored).toHaveAttribute('aria-current', 'true');
    const active = canvas.getByRole('button', { name: '21–22', pressed: true });
    const viewport = active.closest('[data-slot="carousel-content"]')!.getBoundingClientRect();
    const chip = active.getBoundingClientRect();
    await expect(chip.left).toBeGreaterThanOrEqual(viewport.left - 1);
    await expect(chip.right).toBeLessThanOrEqual(viewport.right + 1);
  },
};
// A signed-in Back visit may prepare the reader again after rendering an earlier URL selection.
export const MemberEpisodeBack: Story = {
  tags: ['!dev', 'interaction'],
  render: () => <AnimeStory entry="episode" onReady={rememberEpisodePage} />,
  async play({ canvas, userEvent }) {
    const back = () => canvas.findByRole('link', { name: m.screen_episode_reader_return() }, { timeout: 15000 });
    const episode = (index: number) =>
      canvas.getByRole('link', {
        name: animeSummary(animeEpisodes[index]!.id, getLocale()).label.value,
      });
    await userEvent.click(await back());
    await waitFor(() => expect(episode(20).closest('li')).toHaveFocus(), { timeout: 15000 });
    await userEvent.click(canvas.getByRole('button', { name: '16–20' }));
    await userEvent.click(episode(17));
    await canvas.findByRole('link', { name: m.screen_episode_reader_season_ratings() }, { timeout: 15000 });
    if (!episodePage) throw new Error('The season router did not mount.');
    episodePage.router.history.back();
    await waitFor(() => expect(episode(17).closest('li')).toHaveFocus(), { timeout: 15000 });
    await expect(canvas.getByRole('button', { name: '16–20' })).toHaveAttribute('aria-pressed', 'true');
  },
};
export const LaterEpisodeWindow: Story = { name: 'Later episodes', render: () => <AnimeStory entry="later-window" /> };
export const SparseSeason: Story = {
  render: () => <AnimeStory entry="sparse-season" />,
  async play({ canvasElement }) {
    const episodes = await within(canvasElement).findByRole('region', {
      name: m.screen_episode_reader_episodes_title(),
    });
    await expect(await within(episodes).findByText(m.screen_reader_empty())).toBeVisible();
    for (const slot of ['profile-group-cast', 'profile-group-credits', 'screen-gallery-preview']) {
      await expect(canvasElement.querySelector(`[data-slot="${slot}"]`)).toBeNull();
    }
  },
};
// Keep each failure visible until the reader chooses its own recovery action.
export const FailedReactionCounts: Story = {
  render: () => <AnimeStory scenario="failed-counts" />,
  async play({ canvasElement }) {
    const page = within(canvasElement);
    await showCommunityTools(canvasElement);
    await expect(await page.findByText(m.subject_reactions_unavailable())).toBeVisible();
    await expect(page.getByRole('button', { name: m.subject_reaction_counts_retry() })).toBeEnabled();
  },
};
export const FailedOwnReaction: Story = {
  render: () => <AnimeStory scenario="failed-own-reaction" />,
  async play({ canvasElement }) {
    const page = within(canvasElement);
    await showCommunityTools(canvasElement);
    await expect(await page.findByText(m.subject_reaction_recovery_failure())).toBeVisible();
    await expect(page.getByRole('button', { name: m.subject_reaction_recovery_retry() })).toBeEnabled();
  },
};
export const FailedListings: Story = {
  render: () => <AnimeStory scenario="failed-listings" />,
  async play({ canvasElement }) {
    const page = within(canvasElement);
    await expect(await page.findByText(m.subject_purchase_unavailable())).toBeVisible();
    await expect(page.queryByText(m.subject_purchase_channels())).toBeNull();
    await userEvent.click(page.getByRole('button', { name: m.subject_purchase_retry() }));
    await expect(await page.findByText(m.subject_purchase_empty())).toBeVisible();
    await expect(page.queryByText(m.subject_purchase_unavailable())).toBeNull();
  },
};
export const EpisodesUnavailable = {
  render: () => <AnimeStory scenario="failed-episodes" />,
} satisfies Story;
export const FailedEpisodeRetry: Story = {
  tags: ['!dev', 'interaction'],
  render: EpisodesUnavailable.render,
  async play({ canvasElement }) {
    const page = within(canvasElement);
    const region = { name: m.screen_episode_reader_title() };
    const episodes = within(await page.findByRole('region', region));
    await expect(await episodes.findByRole('alert')).toHaveTextContent(m.screen_reader_unavailable());
    await userEvent.click(episodes.getByRole('button', { name: m.status_retry() }));
    const firstSeason = animeSummary(animeSeasons[0]!.id, getLocale()).label.value;
    await waitFor(() =>
      expect(within(page.getByRole('region', region)).getByRole('link', { name: firstSeason })).toBeVisible(),
    );
  },
};
export const EpisodesWithheld: Story = {
  render: () => <AnimeStory member={false} scenario="withheld-episodes" />,
  async play({ canvasElement }) {
    const region = await within(canvasElement).findByRole('region', { name: m.screen_episode_reader_title() });
    const episodes = within(region);
    await expect(await episodes.findByText(m.screen_episode_reader_withheld())).toBeVisible();
    await expect(
      episodes.getByRole('link', { name: animeSummary(animeSeasons[0]!.id, getLocale()).label.value }),
    ).toBeVisible();
    await expect(
      episodes.queryByRole('link', { name: animeSummary(animeSeasons[1]!.id, getLocale()).label.value }),
    ).toBeNull();
  },
};
export const FailedPageRetry: Story = { render: () => <AnimeStory scenario="failure" /> };
export const EpisodeFile: Story = {
  name: 'One file for 25 episodes',
  render: () => <AnimeStory entry="progress" scenario="episode-file" />,
};
export const EpisodeFileRetry: Story = {
  name: 'Interrupted read and a changed episode title',
  render: () => <AnimeStory entry="progress" scenario="episode-file-retry" />,
};
export const EpisodeFileLoss: Story = {
  name: 'Access lost before saving the episode file',
  render: () => <AnimeStory entry="progress" scenario="episode-file-loss" />,
};
export const EpisodeReturn: Story = {
  name: 'Unmarked episode and special',
  render: () => <AnimeStory entry="progress" scenario="episode-return" />,
};
export const EpisodeSearch: Story = {
  name: 'Unmarked episode on page four',
  render: () => <AnimeStory entry="progress" scenario="episode-search" />,
};
function episodePageButton(page: number) {
  const section = m.library_progress_episodes_heading();
  const number = m.library_window_number({ page });
  return { name: (name: string) => name.endsWith([number, section].join(' · ')) };
}

export const MemberProgress: Story = {
  name: 'Viewing progress',
  render: () => <AnimeStory entry="progress" />,
  play: async ({ canvasElement }) => {
    const page = within(canvasElement);
    await userEvent.click(await page.findByText(m.library_progress_episodes_heading()));
    const title = (index: number) => animeSummary(animeEpisodes[index]!.id, getLocale()).label.value;
    await expect(await page.findByRole('checkbox', { name: new RegExp(title(0)) })).toBeChecked();
    await expect(page.getByRole('checkbox', { name: new RegExp(title(1)) })).not.toBeChecked();
    await expect(page.getByRole('checkbox', { name: new RegExp(title(2)) })).toBeChecked();
    await expect(page.getAllByRole('button', episodePageButton(2))[0]!).toBeEnabled();
  },
};
export const SeasonFinale: Story = {
  render: () => <AnimeStory entry="progress" />,
  async play({ canvasElement }) {
    const page = within(canvasElement);
    await userEvent.click(await page.findByText(m.library_progress_episodes_heading()));
    await userEvent.click((await page.findAllByRole('button', episodePageButton(2)))[0]!);
    const finale = { name: new RegExp(animeSummary(animeEpisodes[21]!.id, getLocale()).label.value) };
    const previous = episodePageButton(1);
    await userEvent.click(await page.findByRole('checkbox', finale));
    await expect(page.getByRole('button', previous)).toHaveAttribute('aria-disabled', 'true');
    await userEvent.click(page.getByRole('button', { name: m.library_progress_episodes_apply() }));
    await userEvent.click(await page.findByRole('button', { name: m.library_progress_confirm_correction() }));
    await expect(await page.findByText(m.library_progress_episodes_accepted())).toBeVisible();
    await userEvent.click(await page.findByRole('button', previous));
    await expect(
      await page.findByRole('checkbox', {
        name: new RegExp(animeSummary(animeEpisodes[1]!.id, getLocale()).label.value),
      }),
    ).not.toBeChecked();
    await userEvent.click(page.getAllByRole('button', episodePageButton(2))[0]!);
    await expect(await page.findByRole('checkbox', finale)).toBeChecked();
  },
};

const pageFailure = (number: number) =>
  m.library_progress_episode_page_failed({ number: new Intl.NumberFormat(getLocale()).format(number) });

export const EpisodePageRecovery: Story = {
  render: () => <AnimeStory entry="progress" scenario="episode-page-recovery" />,
  async play({ canvasElement }) {
    const page = within(canvasElement);
    await userEvent.click(await page.findByText(m.library_progress_episodes_heading()));
    await userEvent.click((await page.findAllByRole('button', episodePageButton(2)))[0]!);
    await expect(await page.findByText(pageFailure(2))).toBeVisible();
    await expect(
      page.getByRole('checkbox', { name: new RegExp(animeSummary(animeEpisodes[0]!.id, getLocale()).label.value) }),
    ).toBeChecked();
  },
};

export const EarlierEpisodePage = {
  name: 'Episode checklist · first page unavailable from page three',
  render: () => <AnimeStory entry="progress" scenario="checklist-pages" />,
  async play({ canvas, userEvent }) {
    await userEvent.click(await canvas.findByText(m.library_progress_episodes_heading()));
    await userEvent.click(await canvas.findByRole('button', episodePageButton(2)));
    await canvas.findByRole('button', episodePageButton(1));
    await userEvent.click(await canvas.findByRole('button', episodePageButton(3)));
    await canvas.findByRole('button', episodePageButton(4));
    const first = await canvas.findByRole('button', episodePageButton(1));
    failNextChecklistPage(503);
    first.focus();
    await userEvent.keyboard('{Enter}');
    await expect(await canvas.findByText(pageFailure(1))).toBeVisible();
    await expect(canvas.getByText('3', { selector: '[aria-current=page]' })).toBeVisible();
    await expect(canvas.getByRole('button', { name: m.library_progress_retry() })).toHaveAccessibleDescription(
      pageFailure(1),
    );
    await expect(canvas.getByRole('button', episodePageButton(2))).toBeEnabled();
    await expect(canvas.getByRole('button', episodePageButton(4))).toBeEnabled();
  },
} satisfies Story;

export const EarlierEpisodeAlternatives: Story = {
  tags: ['!dev', 'interaction'],
  render: EarlierEpisodePage.render,
  async play(context) {
    await EarlierEpisodePage.play(context);
    const { canvas, userEvent } = context;
    const previous = episodePageButton(2);
    const next = episodePageButton(4);
    const retry = { name: m.library_progress_retry() };
    failNextChecklistPage(503);
    await userEvent.click(canvas.getByRole('button', previous));
    await expect(await canvas.findByText(pageFailure(2))).toBeVisible();
    await userEvent.click(canvas.getByRole('button', next));
    const finale = animeSummary(animeEpisodes[21]!.id, getLocale()).label.value;
    await expect(await canvas.findByText(finale)).toBeVisible();
    await userEvent.click(canvas.getByRole('button', episodePageButton(3)));
    await canvas.findByRole('button', next);

    failNextChecklistPage(409);
    await userEvent.click(canvas.getByRole('button', previous));
    await expect(await canvas.findByText(m.library_progress_episode_page_expired())).toBeVisible();
    await expect(canvas.queryByRole('button', previous)).toBeNull();
    await expect(canvas.queryByRole('button', next)).toBeNull();
    failNextChecklistPage(503);
    await userEvent.click(canvas.getByRole('button', { name: m.library_window_first() }));
    await expect(await canvas.findByText(pageFailure(1))).toBeVisible();
    await expect(canvas.queryByRole('button', previous)).toBeNull();
    await expect(canvas.queryByRole('button', next)).toBeNull();
    await userEvent.click(canvas.getByRole('button', retry));
    await expect(
      await canvas.findByRole('checkbox', {
        name: new RegExp(animeSummary(animeEpisodes[0]!.id, getLocale()).label.value),
      }),
    ).toBeChecked();
  },
};
