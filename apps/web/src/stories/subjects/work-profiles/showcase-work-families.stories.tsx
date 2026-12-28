import { useCallback, useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { pickText } from '@rezics/composition';
import recorded from '../../../kernel/recorded/definitions-release.json';
import { relationDefinitions } from '../../../subject/relations';
import type { Related, Subject } from '../../../subject/read-contract';
import { OverviewContext, type OverviewValue } from '../../../features/pages/overview-context';
import type { LinkProps } from '../../../features/pages/shared';
import { subjectVisitReturn } from '../../../features/pages/subject-visit-navigation';
import { m } from '../../../paraglide/messages.js';
import { kindLabel } from '../../../features/pages/showcase-work/relation';
import { WorkFranchiseOverview } from '../../../features/pages/showcase-work/overview';
import type { ProfileRelationWindow } from '../../../features/pages/profile-relation-windows';
import { getLocale } from '../../../paraglide/runtime';
import { AppShell } from '../../../shell/shell';
import { PatternStory } from '../../page';

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const bookGirl = id(499);
const kara = id(2815);
const volumeGirl = id(5329);
const volumeKara = id(10862);
const anime = id(233);
const episode = id(10);
const voice = id(11);
const director = id(12);
const publisherGirl = id(13);
const publisherKara = id(14);
const properties = [
  'wdt:P179',
  'schema:publisher',
  'rezics:crossMediaCounterpart',
  'schema:isPartOf',
  'wdt:P725',
  'schema:director',
] as const;

type Statement = Subject['statements'][string][number];

function citation(subject: number): Statement['references'][number] {
  return {
    hash: `bgm.tv/subject/${subject}`,
    parts: [
      {
        property: { id: 'schema:url', data_type: 'url' },
        value: { type: 'value', content: `https://bgm.tv/subject/${subject}` },
      },
    ],
  };
}

function assertion(property: string, target: string, n: number, subject: number): Statement {
  return {
    id: id(n),
    rank: 'normal',
    property: { id: property, data_type: 'wikibase-item' },
    value: { type: 'value', content: target },
    qualifiers: [],
    references: [citation(subject)],
    rezics: { revision: 1, release: recorded.digest },
  };
}

function summary(target: string, type: string, language: string, value: string, aliases?: Record<string, string[]>) {
  return { id: target, type, types: [type], label: { language, value }, cover: null, ...(aliases ? { aliases } : {}) };
}

function windowFor(
  node: string,
  property: string,
  direction: 'forward' | 'inverse',
  rows: unknown[],
): ProfileRelationWindow {
  return { node, property, direction, rows, status: 200, valid: true, complete: true, limit: 3 };
}

function work(
  subjectId: string,
  type: string,
  labels: Record<string, string>,
  aliases: Record<string, string[]>,
  statements: Subject['statements'],
): Subject {
  return {
    id: subjectId,
    context: id(1),
    type,
    revision: 1,
    release: recorded.digest,
    labels,
    aliases,
    statements,
  } as unknown as Subject;
}

type Entry = 'series' | 'adaptation' | 'novel';

function FamiliesJourney({ entry = 'series' }: { entry?: Entry }) {
  return <FamilyReading key={getLocale() + entry} initial={entry} />;
}

function FamilyReading({ initial }: { initial: Entry }) {
  const locale = getLocale();
  // Only this pair has both readings in the fixture. Follow the real destination and its validated return.
  const [visit, setVisit] = useState<{ entry: Entry; href: string; back?: string }>();
  const entry = visit?.entry ?? initial;
  const FamilyLink = useCallback(
    (props: LinkProps) => (
      <a
        {...props}
        onClick={(event) => {
          if (
            event.defaultPrevented ||
            event.button ||
            event.ctrlKey ||
            event.metaKey ||
            event.altKey ||
            event.shiftKey ||
            props.target
          )
            return;
          const url = new URL(props.href, location.origin);
          const [, language, section, id, slug, extra] = url.pathname.split('/');
          if (url.origin !== location.origin || language !== locale || section !== 'subjects' || !slug || extra) return;
          if (id !== kara && id !== anime) return;
          const back = subjectVisitReturn(url.searchParams.get('via'), locale);
          if (!back && !url.hash.startsWith('#work-franchise?')) return;
          event.preventDefault();
          setVisit({
            entry: id === anime ? 'adaptation' : 'series',
            href: url.pathname + url.hash,
            ...(back ? { back } : {}),
          });
        }}
      />
    ),
    [locale],
  );
  const definitions = relationDefinitions(recorded.release, properties, locale);
  const related = {
    [volumeGirl]: { type: 'schema:Book', types: ['schema:Book'], labels: { und: '“文学少女”と死にたがりの道化' } },
    [volumeKara]: { type: 'schema:Book', types: ['schema:Book'], labels: { und: '空の境界' } },
    [publisherGirl]: {
      type: 'schema:Organization',
      types: ['schema:Organization'],
      labels: { und: 'エンターブレイン' },
    },
    [publisherKara]: { type: 'schema:Organization', types: ['schema:Organization'], labels: { und: '講談社' } },
    [anime]: { type: 'schema:TVSeries', types: ['schema:TVSeries'], labels: { und: '空の境界' } },
    [kara]: { type: 'schema:BookSeries', types: ['schema:BookSeries'], labels: { und: '空の境界' } },
    [episode]: { type: 'schema:Episode', types: ['schema:Episode'], labels: { ja: '俯瞰風景' } },
    [voice]: { type: 'schema:Person', types: ['schema:Person'], labels: { und: '前田愛' } },
    [director]: { type: 'schema:Person', types: ['schema:Person'], labels: { und: 'あおきえい' } },
  } as unknown as Related;
  const bookGirlWork = work(
    bookGirl,
    'schema:BookSeries',
    { und: '文学少女', ja: '“文学少女”シリーズ' },
    { und: ['文学少女'] },
    {
      'schema:publisher': [assertion('schema:publisher', publisherGirl, 20, 499)],
    },
  );
  const karaWork = work(
    kara,
    'schema:BookSeries',
    { und: '空の境界', ja: '空の境界' },
    { und: ['空の境界'] },
    {
      'schema:publisher': [assertion('schema:publisher', publisherKara, 30, 2815)],
    },
  );
  const animeWork = work(
    anime,
    'schema:TVSeries',
    { und: '空の境界', ja: '空の境界' },
    { und: ['空の境界'] },
    {
      'wdt:P725': [assertion('wdt:P725', voice, 40, 233)],
      'schema:director': [assertion('schema:director', director, 41, 233)],
      'rezics:crossMediaCounterpart': [assertion('rezics:crossMediaCounterpart', kara, 42, 233)],
    },
  );
  const bookGirlWindows: ProfileRelationWindow[] = [
    windowFor('series-works', 'wdt:P179', 'inverse', [
      {
        subject: volumeGirl,
        property: 'wdt:P179',
        statement: id(21),
        assertion: assertion('wdt:P179', bookGirl, 21, 5329),
        summary: summary(volumeGirl, 'schema:Book', 'und', '“文学少女”と死にたがりの道化'),
        related: {},
      },
    ]),
  ];
  const karaWindows: ProfileRelationWindow[] = [
    windowFor('series-works', 'wdt:P179', 'inverse', [
      {
        subject: volumeKara,
        property: 'wdt:P179',
        statement: id(31),
        assertion: assertion('wdt:P179', kara, 31, 10862),
        summary: summary(volumeKara, 'schema:Book', 'und', '空の境界'),
        related: {},
      },
    ]),
    windowFor('counterparts', 'rezics:crossMediaCounterpart', 'inverse', [
      {
        subject: anime,
        property: 'rezics:crossMediaCounterpart',
        statement: id(42),
        assertion: assertion('rezics:crossMediaCounterpart', kara, 42, 233),
        summary: summary(anime, 'schema:TVSeries', 'und', '空の境界'),
        related: {},
      },
    ]),
  ];
  const animeWindows: ProfileRelationWindow[] = [
    windowFor('parts', 'schema:isPartOf', 'inverse', [
      {
        subject: episode,
        property: 'schema:isPartOf',
        statement: id(50),
        assertion: assertion('schema:isPartOf', anime, 50, 233),
        summary: summary(episode, 'schema:Episode', 'ja', '俯瞰風景'),
        related: {},
      },
    ]),
  ];
  const [subject, windows, title, slug] =
    entry === 'novel'
      ? ([bookGirlWork, bookGirlWindows, '文学少女', 'bungaku-shoujo'] as const)
      : entry === 'adaptation'
        ? ([animeWork, animeWindows, '空の境界', 'kara-no-kyoukai-anime'] as const)
        : ([karaWork, karaWindows, '空の境界', 'kara-no-kyoukai'] as const);
  const value = {
    locale,
    subject: subject.id,
    subjectLabel: title,
    subjectType: subject.type,
    link: FamilyLink,
    reader: { spoilerLevel: 0, suitability: 'show' },
    labels: { cover: {}, spoilerHide: 'Hide' },
    unlabelled: 'Unlabelled',
    spoilerShow: 'Reveal',
    relations: definitions,
    sections: new Map(),
    candidatePropertyLabel: (property: string) => {
      const released = recorded.release.properties as Record<string, { labels: Record<string, string> }>;
      return pickText(released[property]?.labels ?? {}, locale).text;
    },
  } as unknown as OverviewValue;
  const route = `/${locale}/subjects/${subject.id}/${slug}`;
  return (
    <PatternStory key={subject.id} path={visit?.href ?? route} visitor="Signed Out">
      <AppShell>
        <div className="mx-auto max-w-3xl space-y-5 p-4 sm:p-8">
          {visit?.back && (
            <FamilyLink href={visit.back} className="inline-flex items-center gap-2 text-primary">
              <span aria-hidden="true">←</span>
              {m.subject_connections_return()}
            </FamilyLink>
          )}
          <h1 className="flex flex-wrap items-baseline gap-x-3 text-3xl font-semibold">
            <span lang="und">{title}</span>
            <span className="text-base font-medium text-muted-foreground">
              {kindLabel(entry === 'adaptation' ? 'screen' : 'book-series', locale)}
            </span>
          </h1>
          <OverviewContext.Provider value={value}>
            <WorkFranchiseOverview
              subject={subject}
              related={related}
              definitions={definitions}
              locale={locale}
              returnTo={route}
              link={FamilyLink}
              currentHref={visit?.href}
              readerSpoiler={value.reader.spoilerLevel}
              windows={windows}
            />
          </OverviewContext.Provider>
        </div>
      </AppShell>
    </PatternStory>
  );
}

async function destination(canvas: HTMLElement, target: string, name: string) {
  const link = await waitFor(() => {
    const region = canvas.querySelector<HTMLElement>(
      `[data-work-action="browse"]:has(a[href*="/subjects/${target}/"])`,
    );
    if (!region) throw new Error(`Missing related work ${name} (${target})`);
    return within(region).getByRole('link', { name: (text) => text.startsWith(name + ' · ') });
  });
  await expect(link).toBeVisible();
  return link;
}

const meta = {
  title: 'Subjects/Work Profiles/Showcase Work Families',
  id: 'pages-subjects-showcase-work-families',
  component: FamiliesJourney,
  parameters: {
    layout: 'fullscreen',

    docs: {
      description: {
        component:
          'A book and its screen adaptation share a title. Use the type to choose between them and expand the evidence to see which work records the relationship. These examples use illustrative records and synthetic identities.',
      },
    },
  },
} satisfies Meta<typeof FamiliesJourney>;
export default meta;
type Story = StoryObj<typeof meta>;

export const WorkFamiliesReading: Story = {
  name: 'Book and adaptation with the same title',
  play: async ({ canvasElement }) => {
    const volume = await destination(canvasElement, volumeKara, '空の境界');
    await expect(volume).toHaveAccessibleName(`空の境界 · ${kindLabel('book', getLocale())}`);
    const adaptation = await destination(canvasElement, anime, '空の境界');
    await expect(adaptation).toHaveAccessibleName(`空の境界 · ${kindLabel('screen', getLocale())}`);
    const row = adaptation.closest<HTMLElement>('[data-work-statement]')!;
    const why = row.querySelector<HTMLElement>('[data-work-action="evidence"]')!;
    await userEvent.click(why);
    await expect(within(row).getByText('https://bgm.tv/subject/233')).toBeVisible();
    await userEvent.click(why);
    await destination(canvasElement, publisherKara, '講談社');
    await userEvent.click(adaptation);
    await destination(canvasElement, episode, '俯瞰風景');
    await userEvent.click(within(canvasElement).getByRole('link', { name: m.subject_connections_return() }));
    await expect(await destination(canvasElement, anime, '空の境界')).toHaveFocus();
  },
};

export const Adaptation: Story = {
  args: { entry: 'adaptation' },
  play: async ({ canvasElement }) => {
    await destination(canvasElement, kara, '空の境界');
    await destination(canvasElement, episode, '俯瞰風景');
    await destination(canvasElement, voice, '前田愛');
    await destination(canvasElement, director, 'あおきえい');
  },
};

export const BookGirl: Story = {
  args: { entry: 'novel' },
  play: async ({ canvasElement }) => {
    await destination(canvasElement, volumeGirl, '“文学少女”と死にたがりの道化');
    await destination(canvasElement, publisherGirl, 'エンターブレイン');
  },
};
