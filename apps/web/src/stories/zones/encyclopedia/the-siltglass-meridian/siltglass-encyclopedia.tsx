import { artworkUrl } from '../../../../../../../fixtures/storybook/images';
import { ChoiceField } from '@rezics/ui/choice-field';
import type { ZoneHeaderMode } from '@rezics/composition';
import type { FilterDocument } from '@rezics/filter';
import { Link, useLocation, useMatches, type AnyRouter, type LinkComponentProps } from '@tanstack/react-router';
import { ArrowRight, BookOpen, ChevronRight, Compass, History, MapPin, Users } from 'lucide-react';
import { createContext, useContext, useMemo, useRef, useState, type ReactNode } from 'react';
import { StoryPagePresentation } from '../../../../../.storybook/route-root';
import { prepareZoneFollow } from '../../../../kernel/fake/zone-follow';
import { localizeHref } from '../../../../paraglide/runtime.js';
import type { DiscoveryPage } from '../../../../search/discovery';
import { PageStory, type PageStoryContext, type PreparePageFixture } from '../../../page';
import type { ZonePageRouteOutcome } from '../../../../zones/zone-read';
import type { SecondaryCrumb } from '../../../../shell/secondary-navigation';
import { ZoneShell } from '../../../../zones/zone-shell';
import {
  archiveIndex,
  archiveName,
  archivePath,
  archiveRecord,
  archiveZone,
  cataloguePath,
  categories,
  categoryIds,
  categoryPath,
  characterDebuts,
  characterSummary,
  companions,
  configuredViews,
  directorySections,
  directorySummary,
  directoryTitle,
  editingGuide,
  editingPath,
  entriesIn,
  entryPath,
  featuredCharacters,
  groupCharactersBySurname,
  groupPath,
  groups,
  groupsIn,
  indexHeading,
  orderedCharacters,
  readSiltglassPage,
  readingOrder,
  readingPath,
  records,
  seriesPath,
  seriesSummary,
  seriesTitle,
  sources,
  storyArcs,
  timeline,
  timelinePath,
  timelineYears,
  volumes,
  wikiWorkshop,
  workshopPath,
  zoneConfiguration,
  type ArchiveEntry,
  type Category,
  type CharacterEntry,
  type Group,
  type TimelineEvent,
} from './siltglass-fixture';
import { siltglassMenu } from './siltglass-menu';
import './siltglass.css';

const northSill = artworkUrl('north-sill');
const headerArtwork = artworkUrl('siltglass-header');

const categoryIcons = { works: BookOpen, characters: Users, world: Compass };
const noOrganization = 'No organization listed';
const archiveHome = { label: archiveName, href: archivePath };
const directoryIndex = { label: directoryTitle, href: cataloguePath };
const referenceLinks = [
  { label: 'Reading order', href: readingPath },
  { label: 'Timeline', href: timelinePath },
  { label: 'Editing guide', href: editingPath },
  { label: 'Wiki workshop', href: workshopPath },
];
const seriesRecord = { label: 'Series record', href: seriesPath };
const archiveSections = categoryIds.map((id) => ({
  landing: { label: categories[id].title, href: categoryPath(id) },
  children: groupsIn(id).map((group) => ({
    label: groups[group].title,
    href: groupPath(group),
  })),
}));
const archiveDestinations = [
  archiveHome,
  directoryIndex,
  ...archiveSections.flatMap(({ landing, children }) => [landing, ...children]),
  ...referenceLinks,
  seriesRecord,
];
type ArchivePresentation = { headerMode: ZoneHeaderMode; catalogueSearch: boolean };
const ArchivePresentation = createContext<ArchivePresentation>({
  headerMode: zoneConfiguration.headerMode,
  catalogueSearch: false,
});

export const archiveSearchCondition = {
  or: [{ type: { in: ['schema:Book'] } }, { type: { in: ['schema:BookSeries'] } }],
} satisfies FilterDocument;
export const archiveSearchLanguages = ['en', 'zh-Hant'];
const archiveSearchDefaults = {
  q: seriesTitle,
  condition: JSON.stringify(archiveSearchCondition),
  language: archiveSearchLanguages,
};

/** Illustrative native Search response for the sample's synthetic catalogue record. */
function prepareArchiveCatalogueSearch() {
  const previous = globalThis.fetch;
  const id = seriesPath.split('/')[2]!;
  const type = 'schema:BookSeries';
  const response = {
    hits: [
      {
        key: { owner: 'semantic', kind: type, route: Number.parseInt(id.slice(24, 28), 16), id },
        summary: {
          kind: 'subject',
          value: {
            id,
            type,
            types: [type],
            label: { value: seriesTitle, language: 'en' },
            creativeWork: true,
            cover: null,
          },
        },
        matchEvidence: { state: 'unavailable' },
        labels: { en: seriesTitle },
      },
    ],
    kinds: { values: [{ id: type, labels: { en: 'Book series' }, icon: 'book' }], next: null },
    applicability: { type: 'all', statement: 'all' },
    next: null,
    as_of: '2026-11-01T00:00:00Z',
  } satisfies DiscoveryPage;
  globalThis.fetch = Object.assign(
    async (input: RequestInfo | URL, init?: RequestInit) => {
      const request = new Request(input, init);
      if (request.url === 'http://kernel.local/v1/subjects:search' && request.method === 'POST') {
        const body = (await request.clone().json()) as { representation?: string; text?: string };
        if (body.representation === 'discovery-v1' && body.text === seriesTitle) return Response.json(response);
      }
      return previous(input, init);
    },
    { preconnect: previous.preconnect },
  ) as typeof fetch;
  return () => {
    globalThis.fetch = previous;
  };
}
function ArchiveLink(props: LinkComponentProps<'a', AnyRouter, string, string, string, ''>) {
  return <Link<AnyRouter, string, string> activeOptions={{ exact: true }} {...props} />;
}

function EntryLink({ id }: { id: string }) {
  return <ArchiveLink to={entryPath(id)}>{archiveRecord(id).title}</ArchiveLink>;
}

function entryCategory(entry: ArchiveEntry): Category {
  return entry.group ? groups[entry.group].category : 'characters';
}

function archiveTrail(path: string): SecondaryCrumb[] {
  const record = records.find((entry) => entryPath(entry.id) === path);
  const parent =
    record && ('year' in record ? timelinePath : record.group ? groupPath(record.group) : categoryPath('characters'));
  const address = parent ?? path;
  const trail = archiveDestinations
    .filter(({ href }) => address === href || address.startsWith(`${href}/`))
    .sort((left, right) => left.href.length - right.href.length)
    .map(({ label, href }): SecondaryCrumb => ({ label, href }));
  if (record) trail.push({ label: record.title });
  return trail;
}

function SiltglassPresentation({ children }: { children: ReactNode }) {
  const path = useLocation({ select: (location) => location.pathname });
  const { headerMode, catalogueSearch } = useContext(ArchivePresentation);
  const routed = useMatches({
    select: (matches) => matches.at(-1)?.loaderData as ZonePageRouteOutcome | undefined,
  });
  const menu = useMemo(() => siltglassMenu(path), [path]);
  const route =
    path === archivePath || path.startsWith(`${archivePath}/`) ? path.slice(archivePath.length + 1) : undefined;
  const savedPage = routed?.kind === 'page' && routed.page.zone.id === archiveZone.id ? routed.page : undefined;
  if (
    route !== undefined &&
    savedPage &&
    JSON.stringify(savedPage.document) !== JSON.stringify(readSiltglassPage(route)?.document)
  )
    return children;
  const view = route === undefined ? undefined : configuredViews.get(route);
  const entry = records.find((item) => entryPath(item.id) === path);
  let page: ReactNode;
  if (view) page = <ConfiguredPage view={view} />;
  else if (path === seriesPath) page = <SeriesPage />;
  else if (entry) page = 'year' in entry ? <EventPage event={entry} /> : <EntryPage entry={entry} />;
  else return children;
  return (
    <div lang="en" className="min-w-0">
      <ZoneShell
        zone={savedPage?.zone ?? { ...archiveZone, headerMode }}
        locale="en"
        menu={menu}
        branding={{ avatar: northSill, artwork: headerArtwork }}
        statistic={{
          count: archiveIndex.length,
          label: 'Entries',
          href: localizeHref(cataloguePath) + '#' + indexHeading.id,
          locale: 'en',
        }}
        trail={archiveTrail(path)}
        trailLabel="Archive location"
        {...(catalogueSearch
          ? { searchPreset: { action: localizeHref('/search'), params: archiveSearchDefaults } }
          : {})}
      >
        <div className="siltglass py-5">{page}</div>
      </ZoneShell>
    </div>
  );
}

function ReadingList({ list, summaries = false }: { list: readonly ArchiveEntry[]; summaries?: boolean }) {
  return (
    <ol className="siltglass-reading-list">
      {list.map((entry) => (
        <li key={entry.id}>
          <ArchiveLink to={entryPath(entry.id)}>
            <span className="siltglass-reading-mark" aria-hidden="true">
              {entry.group === 'main-trilogy' ? String(volumes.indexOf(entry) + 1).padStart(2, '0') : <BookOpen />}
            </span>
            <span>
              <strong>{entry.title}</strong>
              <small>
                {entry.kind} · {entry.publication?.year}
              </small>
              {summaries && <small>{entry.summary}</small>}
            </span>
            <ChevronRight aria-hidden="true" />
          </ArchiveLink>
        </li>
      ))}
    </ol>
  );
}

function TimelineList({
  events = timeline,
  layout = 'timeline',
}: {
  events?: readonly TimelineEvent[];
  layout?: 'overview' | 'timeline' | 'related';
}) {
  const Heading = layout === 'timeline' ? 'h2' : 'h3';
  return (
    <ol className={layout === 'overview' ? 'siltglass-timeline siltglass-timeline-preview' : 'siltglass-timeline'}>
      {events.map((event, index) => (
        <li
          key={event.id}
          id={layout === 'timeline' && events[index - 1]?.year !== event.year ? `year-${event.year}` : undefined}
        >
          <span className="siltglass-year">SR {event.year}</span>
          <div>
            <Heading>
              <ArchiveLink to={entryPath(event.id)}>{event.title}</ArchiveLink>
            </Heading>
            <p>{event.summary}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}

function TopicGrid() {
  return (
    <ul className="siltglass-topic-grid">
      {categoryIds.map((id) => {
        const Icon = categoryIcons[id];
        return (
          <li key={id}>
            <ArchiveLink to={categoryPath(id)}>
              <span className="siltglass-topic-icon" data-tone={id}>
                <Icon aria-hidden="true" />
              </span>
              <span>
                <strong>{categories[id].title}</strong>
                <small>{categories[id].summary}</small>
              </span>
              <ArrowRight aria-hidden="true" />
            </ArchiveLink>
          </li>
        );
      })}
      <li>
        <ArchiveLink to={timelinePath}>
          <span className="siltglass-topic-icon" data-tone="timeline">
            <History aria-hidden="true" />
          </span>
          <span>
            <strong>Timeline</strong>
            <small>Events in the coastal calendar</small>
          </span>
          <ArrowRight aria-hidden="true" />
        </ArchiveLink>
      </li>
    </ul>
  );
}

function SectionLinks({ label, items }: { label: string; items: readonly { id: string; title: string }[] }) {
  return (
    <nav className="siltglass-section-links" aria-label={label}>
      <ul>
        {items.map(({ id, title }) => (
          <li key={id}>
            <a href={`#${id}`}>{title}</a>
          </li>
        ))}
      </ul>
    </nav>
  );
}

function WikiDirectory() {
  return (
    <>
      <header className="siltglass-page-heading">
        <div>
          <h1>{directoryTitle}</h1>
          <p>{directorySummary}</p>
        </div>
      </header>
      <SectionLinks label="Wiki directory contents" items={[indexHeading, ...directorySections]} />
      <div className="siltglass-index-sections">
        <section
          id={indexHeading.id}
          aria-labelledby="all-entries-heading"
          className="siltglass-index-full scroll-mt-[calc(var(--shell-header-height)+1rem)]"
        >
          <h2 id="all-entries-heading">{indexHeading.title}</h2>
          <ul className="siltglass-entry-index">
            {archiveIndex.map((record) => (
              <li key={record.id}>
                <ArchiveLink to={entryPath(record.id)}>
                  <span>{record.title}</span>
                  <small>{'year' in record ? 'Event' : record.kind}</small>
                </ArchiveLink>
              </li>
            ))}
          </ul>
        </section>
        {directorySections.map(({ id, title, summary, href, links }) => (
          <section key={id} id={id} aria-labelledby={`${id}-heading`}>
            <h2 id={`${id}-heading`}>{title}</h2>
            <p>{summary}</p>
            {href && (
              <ArchiveLink className="siltglass-text-link" to={href}>
                Browse {title.toLowerCase()} <ArrowRight aria-hidden="true" />
              </ArchiveLink>
            )}
            <ul className="siltglass-reference-list">
              {links.map(({ href, label, summary }) => (
                <li key={href}>
                  <ArchiveLink to={href}>{label}</ArchiveLink>
                  <p>{summary}</p>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </>
  );
}

function ArchiveOverview() {
  return (
    <>
      <section className="siltglass-hero" aria-labelledby="siltglass-title">
        <div className="siltglass-hero-copy">
          <p className="siltglass-kicker">Series encyclopedia</p>
          <h1 id="siltglass-title">{seriesTitle}</h1>
          <p>{seriesSummary}</p>
          <ArchiveLink className="siltglass-button" to={readingPath}>
            Reading order <ArrowRight aria-hidden="true" />
          </ArchiveLink>
        </div>
        <figure className="siltglass-hero-art">
          <img src={northSill} alt="A lantern-lit stone tide station over misty tidal flats" />
          <figcaption>
            <ArchiveLink to={entryPath('north-sill')}>
              <MapPin aria-hidden="true" /> North Sill
            </ArchiveLink>
          </figcaption>
        </figure>
      </section>
      <section className="siltglass-investigation" aria-labelledby="siltglass-investigation">
        <h2 id="siltglass-investigation">Follow the missing hour</h2>
        <ol className="siltglass-debuts">
          {storyArcs.map(({ id, title, question }) => (
            <li key={id}>
              <p className="siltglass-kicker">{title}</p>
              <ArchiveLink to={categoryPath('world')} hash={id}>
                {question}
              </ArchiveLink>
            </li>
          ))}
        </ol>
      </section>
      <div className="siltglass-overview-columns">
        <section aria-labelledby="siltglass-browse">
          <h2 id="siltglass-browse">Browse the archive</h2>
          <TopicGrid />
          <ArchiveLink className="siltglass-text-link" to={cataloguePath}>
            Open the wiki directory <ArrowRight aria-hidden="true" />
          </ArchiveLink>
        </section>
        <section aria-labelledby="siltglass-start">
          <h2 id="siltglass-start">Start reading</h2>
          <ReadingList list={volumes} />
          <ArchiveLink className="siltglass-text-link" to={readingPath}>
            Full reading order <ArrowRight aria-hidden="true" />
          </ArchiveLink>
        </section>
      </div>
      <section className="siltglass-timeline-section" aria-labelledby="siltglass-chronology">
        <div className="siltglass-section-header">
          <h2 id="siltglass-chronology">From the timeline</h2>
          <ArchiveLink className="siltglass-text-link" to={timelinePath}>
            Full timeline <ArrowRight aria-hidden="true" />
          </ArchiveLink>
        </div>
        <TimelineList events={timeline.slice(0, 3)} layout="overview" />
      </section>
    </>
  );
}

function GroupDirectory({ category }: { category: Category }) {
  return (
    <ul className="siltglass-directory" aria-label={`${categories[category].title} directories`}>
      {groupsIn(category).map((id) => (
        <li key={id}>
          <ArchiveLink to={groupPath(id)}>
            <span>
              <strong>{groups[id].title}</strong>
              <small>{groups[id].summary}</small>
            </span>
            <ArrowRight aria-hidden="true" />
          </ArchiveLink>
        </li>
      ))}
    </ul>
  );
}

export function CharacterLookup({ characters }: { characters: readonly CharacterEntry[] }) {
  const nameField = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [organization, setOrganization] = useState('all');
  const terms = query
    .toLocaleLowerCase('en')
    .split(/[\s,]+/)
    .filter(Boolean);
  const matches = characters.filter((entry) => {
    const names = `${entry.title} ${entry.indexName}`.toLocaleLowerCase('en');
    return (
      (organization === 'all' || (entry.group ?? 'none') === organization) &&
      terms.every((term) => names.includes(term))
    );
  });

  return (
    <>
      <div className="siltglass-character-filters">
        <label>
          Character name{' '}
          <input ref={nameField} type="search" value={query} onChange={(event) => setQuery(event.target.value)} />
        </label>
        <ChoiceField
          label="Organization"
          value={organization}
          onValueChange={setOrganization}
          items={[
            { value: 'all', label: 'All organizations' },
            ...groupsIn('characters').map((group) => ({ value: group, label: groups[group].title })),
            ...(characters.some((entry) => !entry.group) ? [{ value: 'none', label: noOrganization }] : []),
          ]}
        />
        {(query || organization !== 'all') && (
          <button
            type="button"
            onClick={() => {
              setQuery('');
              setOrganization('all');
              nameField.current?.focus();
            }}
          >
            Clear filters
          </button>
        )}
      </div>
      <p role="status">
        {matches.length
          ? `${matches.length} ${matches.length === 1 ? 'character' : 'characters'}`
          : 'No characters match these filters.'}
      </p>
      <div className="siltglass-character-index">
        {groupCharactersBySurname(matches).map(({ letter, characters }) => (
          <div key={letter}>
            <h3>{letter}</h3>
            <ul>
              {characters.map((entry) => (
                <li key={entry.id}>
                  <div>
                    <ArchiveLink to={entryPath(entry.id)}>{entry.title}</ArchiveLink>
                    <p>{entry.summary}</p>
                  </div>
                  <small>
                    {entry.group ? (
                      <ArchiveLink to={groupPath(entry.group)}>{groups[entry.group].title}</ArchiveLink>
                    ) : (
                      noOrganization
                    )}
                  </small>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </>
  );
}

function CharacterContents() {
  return (
    <>
      <SectionLinks
        label="Character page contents"
        items={[
          { id: 'character-index', title: 'Find a character' },
          { id: 'featured', title: 'Featured characters' },
          { id: 'affiliations', title: 'Subcategories' },
          { id: 'first-appearances', title: 'First appearances' },
        ]}
      />
      <div className="siltglass-index-sections">
        <section className="siltglass-index-full" id="character-index" aria-labelledby="character-index-heading">
          <h2 id="character-index-heading">All character entries</h2>
          <p>Alphabetical by surname.</p>
          <CharacterLookup characters={orderedCharacters} />
        </section>
        <section id="featured" aria-labelledby="featured-heading">
          <h2 id="featured-heading">Featured characters</h2>
          <ul className="siltglass-reference-list">
            {featuredCharacters.map((entry) => (
              <li key={entry.id}>
                <EntryLink id={entry.id} />
                <p>{entry.summary}</p>
              </li>
            ))}
          </ul>
        </section>
        <section id="affiliations" aria-labelledby="affiliations-heading">
          <h2 id="affiliations-heading">Character subcategories</h2>
          <GroupDirectory category="characters" />
        </section>
        <section className="siltglass-index-full" id="first-appearances" aria-labelledby="first-appearances-heading">
          <h2 id="first-appearances-heading">First appearances by volume</h2>
          <ol className="siltglass-debuts">
            {characterDebuts.map(({ volume, characters }) => (
              <li key={volume.id}>
                <h3>
                  <ArchiveLink to={entryPath(volume.id)}>
                    {volume.kind} · {volume.title}
                  </ArchiveLink>
                </h3>
                <ul>
                  {characters.map((entry) => (
                    <li key={entry.id}>
                      <EntryLink id={entry.id} />
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ol>
        </section>
      </div>
    </>
  );
}

const formats = ['print', 'digital'] as const;

function EditionMatrix() {
  return (
    <section className="siltglass-editions" aria-labelledby="edition-formats">
      <h2 id="edition-formats">Edition formats by work</h2>
      <table aria-labelledby="edition-formats">
        <thead>
          <tr>
            <th scope="col">Work</th>
            <th scope="col">Print</th>
            <th scope="col">Digital</th>
          </tr>
        </thead>
        <tbody>
          {readingOrder.map((entry) => (
            <tr key={entry.id}>
              <th scope="row">
                <EntryLink id={entry.id} />
                <small>{entry.kind}</small>
              </th>
              {formats.map((format) => (
                <td key={format}>
                  {entry.publication?.editions
                    .filter((edition) => edition.format === format)
                    .map(({ label }) => label)
                    .join(', ') || 'None listed'}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

function CategoryPage({ category }: { category: Category }) {
  const { title, summary } = categories[category];
  const Icon = categoryIcons[category];
  return (
    <>
      <header className="siltglass-page-heading">
        <span className="siltglass-topic-icon" data-tone={category}>
          <Icon aria-hidden="true" />
        </span>
        <div>
          <h1>{title}</h1>
          <p>{category === 'characters' ? characterSummary : `${summary}.`}</p>
        </div>
      </header>
      {category === 'characters' ? (
        <CharacterContents />
      ) : (
        <>
          {category === 'works' && <EditionMatrix />}
          <section className="siltglass-category-directories" aria-labelledby="category-directories-heading">
            <h2 id="category-directories-heading">{category === 'works' ? 'Work categories' : 'World reference'}</h2>
            <GroupDirectory category={category} />
          </section>
          {category === 'world' && (
            <section id="story-arcs" className="siltglass-guide" aria-labelledby="story-arcs-heading">
              <h2 id="story-arcs-heading">Story arcs</h2>
              {storyArcs.map(({ id, title, question, summary, records }) => (
                <section key={id} id={id} aria-labelledby={`${id}-heading`} tabIndex={-1}>
                  <h3 id={`${id}-heading`}>{title}</h3>
                  <p>
                    {question} {summary}
                  </p>
                  <ReferenceLinks ids={records} />
                </section>
              ))}
              <ArchiveLink className="siltglass-text-link" to={timelinePath}>
                All events by year <ArrowRight aria-hidden="true" />
              </ArchiveLink>
            </section>
          )}
        </>
      )}
    </>
  );
}

function GroupPage({ group }: { group: Group }) {
  const directory = groups[group];
  const { category, title, summary } = directory;
  const records = entriesIn(group);
  return (
    <>
      <header className="siltglass-page-heading">
        <div>
          <h1>{title}</h1>
          <p>{summary}</p>
          {'faction' in directory && (
            <ArchiveLink className="siltglass-text-link" to={entryPath(directory.faction)}>
              View organization article <ArrowRight aria-hidden="true" />
            </ArchiveLink>
          )}
        </div>
      </header>
      {category === 'works' ? (
        <ReadingList list={records} />
      ) : (
        <ul className="siltglass-directory" aria-label={`${title} entries`}>
          {records.map((entry) => (
            <li key={entry.id}>
              <ArchiveLink to={entryPath(entry.id)}>
                <span>
                  <strong>{entry.title}</strong>
                  <small>{entry.summary}</small>
                </span>
                <ArrowRight aria-hidden="true" />
              </ArchiveLink>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function ArticleHeading({
  record,
  kind,
  mark,
}: {
  record: { title: string; summary: string };
  kind: string;
  mark: ReactNode;
}) {
  return (
    <header className="siltglass-article-heading">
      <span className="siltglass-portrait" aria-hidden="true">
        {mark}
      </span>
      <div>
        <p className="siltglass-kicker">{kind}</p>
        <h1>{record.title}</h1>
        <p className="siltglass-article-intro">{record.summary}</p>
      </div>
    </header>
  );
}

function RelatedEvents({ entry }: { entry: ArchiveEntry }) {
  const isPlace = entry.kind === 'Place';
  const events = timeline.filter((event) => {
    if (isPlace) return event.place === entry.id;
    if (entry.kind === 'Character') return event.participants?.includes(entry.id);
    return event.organizations.some(({ id }) => id === entry.id);
  });
  if (!events.length) return null;

  return (
    <>
      <section aria-labelledby="siltglass-related-events">
        <h2 id="siltglass-related-events">
          {isPlace ? 'Events at' : 'Events involving'} {entry.title}
        </h2>
        <TimelineList events={events} layout="related" />
      </section>
      {isPlace && (
        <section aria-labelledby="siltglass-place-organizations">
          <h2 id="siltglass-place-organizations">Organizations in these events</h2>
          <ul className="siltglass-reference-list">
            {Array.from(new Set(events.flatMap(({ organizations }) => organizations.map(({ id }) => id))), (id) => (
              <li key={id}>
                <EntryLink id={id} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

function ReferenceLinks({ ids }: { ids: readonly string[] }) {
  return (
    <ul className="siltglass-links">
      {ids.map((id) => (
        <li key={id}>
          <EntryLink id={id} />
        </li>
      ))}
    </ul>
  );
}

function Sources({ entryId }: { entryId: string }) {
  const citations = sources.filter(({ references }) => references.includes(entryId));
  if (!citations.length) return null;

  return (
    <section aria-labelledby="siltglass-sources">
      <h2 id="siltglass-sources">Sources</h2>
      <ol className="siltglass-reference-list">
        {citations.map(({ book, edition, id, location }) => (
          <li key={id}>
            <ArchiveLink to={entryPath(book.id)} hash={id}>
              {book.title} · {location}
            </ArchiveLink>
            <small>
              {edition.label} · {book.publication?.year}
            </small>
          </li>
        ))}
      </ol>
    </section>
  );
}

function BookReferences({ book }: { book: ArchiveEntry }) {
  const position = readingOrder.indexOf(book);
  const previous = readingOrder[position - 1];
  const next = readingOrder[position + 1];
  const debuts = characterDebuts.find(({ volume }) => volume === book)?.characters;
  return (
    <>
      <nav aria-label="Reading order" className="siltglass-book-navigation">
        <ArchiveLink to={readingPath}>Reading order</ArchiveLink>
        {previous && <ArchiveLink to={entryPath(previous.id)}>Previous · {previous.title}</ArchiveLink>}
        {next && (
          <ArchiveLink to={entryPath(next.id)}>
            {next.kind === 'Companion' ? 'Optional companion' : 'Next'} · {next.title}
          </ArchiveLink>
        )}
      </nav>
      {debuts && (
        <section aria-labelledby="siltglass-debuts">
          <h2 id="siltglass-debuts">First appearances</h2>
          <ReferenceLinks ids={debuts.map(({ id }) => id)} />
        </section>
      )}
      <section aria-labelledby="siltglass-passages">
        <h2 id="siltglass-passages">Cited passages</h2>
        {book.publication?.passages.map(({ id, edition, location, excerpt, references }) => (
          <section key={id} id={id} aria-labelledby={`${id}-heading`} tabIndex={-1}>
            <h3 id={`${id}-heading`}>{location}</h3>
            <small>
              {edition.label} · {book.publication?.year}
            </small>
            <blockquote>{excerpt}</blockquote>
            <ReferenceLinks ids={references} />
          </section>
        ))}
      </section>
    </>
  );
}

function EventPage({ event }: { event: TimelineEvent }) {
  return (
    <article>
      <ArticleHeading record={event} kind="Timeline event" mark={<History />} />
      <div className="siltglass-article-columns">
        <aside className="siltglass-facts" aria-labelledby="siltglass-event-details">
          <h2 id="siltglass-event-details">Event details</h2>
          <dl>
            <div>
              <dt>Year</dt>
              <dd>SR {event.year}</dd>
            </div>
            <div>
              <dt>Place</dt>
              <dd>
                <EntryLink id={event.place} />
              </dd>
            </div>
            {event.reference && (
              <div>
                <dt>{event.reference.label}</dt>
                <dd>
                  <EntryLink id={event.reference.id} />
                </dd>
              </div>
            )}
          </dl>
          <ArchiveLink className="siltglass-text-link" to={timelinePath} hash={`year-${event.year}`}>
            Timeline · SR {event.year}
          </ArchiveLink>
        </aside>
        <div className="siltglass-article-body">
          <section>
            <h2>What happened</h2>
            <p>{event.account}</p>
          </section>
          {event.participants && (
            <section aria-labelledby="siltglass-participants">
              <h2 id="siltglass-participants">Participants</h2>
              <ReferenceLinks ids={event.participants} />
            </section>
          )}
          <section aria-labelledby="siltglass-event-organizations">
            <h2 id="siltglass-event-organizations">Organizations and roles</h2>
            <ul className="siltglass-reference-list">
              {event.organizations.map(({ id, role }) => (
                <li key={id}>
                  <EntryLink id={id} />
                  <p>{role}</p>
                </li>
              ))}
            </ul>
          </section>
          <Sources entryId={event.id} />
        </div>
      </div>
    </article>
  );
}

function EntryPage({ entry }: { entry: ArchiveEntry }) {
  const category = entryCategory(entry);
  const affiliation = groupsIn('characters').find((group) => {
    const directory = groups[group];
    return 'faction' in directory && directory.faction === entry.id;
  });
  const Icon = categoryIcons[category];
  return (
    <article>
      <ArticleHeading
        record={entry}
        kind={entry.kind}
        mark={
          entry.kind === 'Character' ? (
            entry.title
              .split(' ')
              .map((name) => name[0])
              .join('')
          ) : (
            <Icon />
          )
        }
      />
      <div className="siltglass-article-columns">
        <aside className="siltglass-facts" aria-labelledby="siltglass-facts-heading">
          <h2 id="siltglass-facts-heading">Entry details</h2>
          <dl>
            <div>
              <dt>Related work</dt>
              <dd>
                <ArchiveLink to={seriesPath}>{seriesTitle}</ArchiveLink>
              </dd>
            </div>
            {entry.facts?.map((fact) => (
              <div key={fact.label}>
                <dt>{fact.label}</dt>
                <dd>{'entry' in fact ? <EntryLink id={fact.entry} /> : fact.value}</dd>
              </div>
            ))}
            {entry.kind === 'Character' && (
              <>
                <div>
                  <dt>Affiliation</dt>
                  <dd>{entry.group ? <EntryLink id={groups[entry.group].faction} /> : noOrganization}</dd>
                </div>
                <div>
                  <dt>First appearance</dt>
                  <dd>
                    <EntryLink id={entry.firstAppearance} />
                  </dd>
                </div>
              </>
            )}
          </dl>
          {entry.group && (
            <ArchiveLink className="siltglass-text-link" to={groupPath(entry.group)}>
              {entry.kind === 'Character'
                ? `Characters in ${groups[entry.group].title}`
                : `Browse ${groups[entry.group].title}`}
            </ArchiveLink>
          )}
          {affiliation && (
            <ArchiveLink className="siltglass-text-link" to={groupPath(affiliation)}>
              Characters in {entry.title}
            </ArchiveLink>
          )}
        </aside>
        <div className="siltglass-article-body">
          {entry.sections.map(({ title, text }) => (
            <section key={title}>
              <h2>{title}</h2>
              <p>{text}</p>
            </section>
          ))}
          {entry.publication && <BookReferences book={entry} />}
          {entry.publication && (
            <section>
              <h2>Editions</h2>
              <p>First published in {entry.publication.year}.</p>
              <ul>
                {entry.publication.editions.map(({ label }) => (
                  <li key={label}>{label}</li>
                ))}
              </ul>
            </section>
          )}
          {(entry.kind === 'Place' || entry.kind === 'Organization' || entry.kind === 'Character') && (
            <RelatedEvents entry={entry} />
          )}
          {!entry.publication && <Sources entryId={entry.id} />}
          {entry.id === 'north-sill' && (
            <img className="siltglass-location-art" src={northSill} alt="North Sill station above the tidal cut" />
          )}
        </div>
      </div>
    </article>
  );
}

function ReadingPage() {
  return (
    <>
      <header className="siltglass-page-heading">
        <div>
          <h1>Reading order</h1>
          <p>Follow the trilogy by volume, then read the companion records.</p>
        </div>
      </header>
      <div className="siltglass-guide">
        <section>
          <h2>Main trilogy</h2>
          <ReadingList list={volumes} summaries />
        </section>
        <section>
          <h2>After the trilogy</h2>
          <p>Salt Ledger revisits the final survey. Save it until you finish The Last True Sounding.</p>
          <ReadingList list={companions} summaries />
        </section>
        <ArchiveLink className="siltglass-text-link" to={categoryPath('works')}>
          Browse works and editions <ArrowRight aria-hidden="true" />
        </ArchiveLink>
      </div>
    </>
  );
}

function TimelinePage() {
  return (
    <>
      <header className="siltglass-page-heading">
        <div>
          <h1>Timeline</h1>
          <p>Dates use Survey Reckoning (SR), the calendar of the coastal stations.</p>
        </div>
      </header>
      <SectionLinks
        label="Timeline years"
        items={timelineYears.map(({ year }) => ({ id: `year-${year}`, title: `SR ${year}` }))}
      />
      <TimelineList />
    </>
  );
}

function SeriesPage() {
  return (
    <>
      <header className="siltglass-page-heading">
        <div>
          <p className="siltglass-kicker">Book series · Catalogue record</p>
          <h1>{seriesTitle}</h1>
          <p>{seriesSummary}</p>
        </div>
      </header>
      <div className="siltglass-guide">
        <section>
          <h2>Volumes</h2>
          <ReadingList list={volumes} />
        </section>
        <section>
          <h2>Related encyclopedia</h2>
          <ArchiveLink className="siltglass-text-link" to={archivePath}>
            {archiveName} <ArrowRight aria-hidden="true" />
          </ArchiveLink>
        </section>
      </div>
    </>
  );
}

function ContributorPage({ workshop }: { workshop: boolean }) {
  const title = workshop ? 'Wiki workshop' : 'Editing guide';
  const sections = workshop ? wikiWorkshop : editingGuide;
  return (
    <>
      <header className="siltglass-page-heading">
        <div>
          <h1>{title}</h1>
          <p>{workshop ? 'Resources and open work for contributors.' : 'How to record names, editions and dates.'}</p>
        </div>
      </header>
      <div className="siltglass-guide">
        {sections.map(({ id, title, text }) => (
          <section id={id} key={id} className="siltglass-index-full">
            <h2>{title}</h2>
            <p>{text}</p>
          </section>
        ))}
      </div>
    </>
  );
}

function ConfiguredPage({ view }: { view: NonNullable<ReturnType<typeof configuredViews.get>> }) {
  switch (view.kind) {
    case 'overview':
      return <ArchiveOverview />;
    case 'catalogue':
      return <WikiDirectory />;
    case 'category':
      return <CategoryPage category={view.category} />;
    case 'group':
      return <GroupPage group={view.group} />;
    case 'reading-order':
      return <ReadingPage />;
    case 'timeline':
      return <TimelinePage />;
    case 'editing-guide':
      return <ContributorPage workshop={false} />;
    case 'wiki-workshop':
      return <ContributorPage workshop />;
  }
}

export function SiltglassEncyclopedia({
  initialPath = archivePath,
  headerMode = zoneConfiguration.headerMode,
  catalogueSearch = false,
  onReady,
  visitor = 'Signed In',
  prepareFixture,
  previewNewTabs = false,
}: {
  initialPath?: string;
  headerMode?: ZoneHeaderMode;
  catalogueSearch?: boolean;
  onReady?: (context: PageStoryContext) => void | (() => void);
  visitor?: 'Signed In' | 'Signed Out';
  prepareFixture?: PreparePageFixture;
  previewNewTabs?: import('../../../support/preview-navigation').PreviewNewTabs;
}) {
  const prepare = useMemo(() => {
    const setup = prepareFixture ?? (catalogueSearch ? prepareArchiveCatalogueSearch : undefined);
    // Article and series deep links use the archive masthead outside the configured Zone route.
    if (initialPath.startsWith(archivePath)) return setup;
    return () => {
      const release = setup?.();
      const releaseFollow = prepareZoneFollow(archiveZone.id);
      return () => {
        releaseFollow();
        release?.();
      };
    };
  }, [prepareFixture, catalogueSearch, initialPath]);
  return (
    <StoryPagePresentation value={SiltglassPresentation}>
      <ArchivePresentation value={{ headerMode, catalogueSearch }}>
        <PageStory
          visitor={visitor}
          path={initialPath}
          previewNewTabs={previewNewTabs}
          {...(onReady ? { onReady } : {})}
          {...(prepare ? { prepareFixture: prepare } : {})}
        />
      </ArchivePresentation>
    </StoryPagePresentation>
  );
}
