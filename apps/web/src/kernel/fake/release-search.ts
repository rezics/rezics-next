import { calendarRangeMatches, readNativeCalendarDate, type CalendarDate, type CalendarRange } from '@rezics/filter';
import type { ReleaseSearchRequest, ReleaseChildrenRequest } from '../../search/release-search';
import type { ReleaseSearchCard, ReleaseSearchGroup } from '../../search/release-search-query';
import type { FakeRoute } from '../fake-modules';
import { game, gameDefinitions, gameReleases, gameSummary, isGameShowcase } from '../fixtures/game-showcase';
import { gamePublicFigure } from './game-showcase';
import { ratingsFixtures } from './ratings';

export const gameReleaseType = 'wd:Q20631656';

function card(summary: NonNullable<ReleaseSearchCard['summary']>, date?: CalendarDate): ReleaseSearchCard {
  const { id, type, label, cover } = summary;
  if (!label) throw new Error('A release search example needs a public title');
  const language = label.language;
  return {
    id,
    type,
    kind: type,
    labels: { [language]: label.value },
    summary,
    base: {
      id,
      kind: type,
      kindLabel: { language, value: gameDefinitions.types[type]!.labels[language]! },
      title: label,
      image: cover ? { ...cover, aspect: { width: cover.width, height: cover.height } } : null,
      url: { id, label },
    },
    figure: isGameShowcase(id) ? gamePublicFigure(id) : ratingsFixtures['subject-ratings-empty'].preview.figure,
    matchEvidence: { state: 'unavailable' },
    ...(date ? { facts: { 'schema:datePublished': [{ kind: 'time', ...date }] } } : {}),
  };
}

function standalone(text: string, range?: CalendarRange): ReleaseSearchGroup[] {
  return ['海辺の作品集', '星の作品集'].flatMap((value, index) => {
    const date = { year: 2024, month: index + 2 };
    if (!value.includes(text) || (range && !calendarRangeMatches(date, range))) return [];
    const id = '018f0000-0000-7000-8000-00000000001' + index;
    const type = gameReleaseType;
    const release = card(
      { id, type, types: [type], label: { value, language: 'ja' }, creativeWork: true, cover: null },
      date,
    );
    return [{ kind: 'release', id, workLink: 'missing', release }];
  });
}

/** These public releases have one confirmed work and share identities with the mounted Subject pages. */
function harbourLights(text: string, range?: CalendarRange): ReleaseSearchGroup[] {
  const releases = [gameReleases[0]!, gameReleases[2]!, gameReleases[3]!, gameReleases[1]!].flatMap((release) => {
    const date = release.statements['schema:datePublished']?.[0]?.value;
    const published = date?.type === 'value' ? readNativeCalendarDate(date.content) : undefined;
    if ((range && !calendarRangeMatches(published, range)) || !release.labels.en?.includes(text)) return [];
    return [card(gameSummary(release.id), published)];
  });
  return releases.length ? [{ kind: 'work', id: game.id, work: card(gameSummary(game.id)), releases, next: null }] : [];
}

type Scenario = { kind: 'criteria'; platform: string } | { kind: 'harbour' };
let active: Scenario | undefined;
export function prepareReleaseSearch(scenario: Scenario) {
  active = scenario;
  return () => {
    if (active === scenario) active = undefined;
  };
}

export const routes: FakeRoute[] = [
  {
    method: 'POST',
    path: '/v1/subjects:search',
    story: async ({ request }) => {
      const fixture = active;
      if (!fixture) return;
      const body = (await request.json()) as ReleaseSearchRequest | ReleaseChildrenRequest;
      if (
        fixture !== active ||
        body.representation !== 'release-groups-v1' ||
        (body.cursor && (fixture.kind !== 'harbour' || body.cursor !== 'harbour:groups'))
      )
        return;
      const clauses = 'and' in body.filter ? body.filter.and : [body.filter];
      if (
        !clauses.some(
          (clause) => 'type' in clause && clause.type.in.length === 1 && clause.type.in[0] === gameReleaseType,
        )
      )
        return;
      let range: CalendarRange | undefined;
      for (const clause of clauses) {
        if ('type' in clause) continue;
        if ('statement' in clause) {
          const statement = clause.statement;
          if (
            statement.property === 'schema:datePublished' &&
            'range' in statement &&
            statement.range.type === 'time'
          ) {
            range = statement.range;
            continue;
          }
          if (
            fixture.kind === 'criteria' &&
            statement.property === 'schema:gamePlatform' &&
            'in' in statement &&
            statement.in.length === 1 &&
            statement.in[0] === fixture.platform &&
            !statement.qualifiers?.length
          )
            continue;
        }
        return { status: 422, code: 'unsupported_query' };
      }
      const groups = (fixture.kind === 'criteria' ? standalone : harbourLights)(body.text ?? '', range);
      const as_of = '2026-11-04T00:00:00Z';
      const group = groups[0];
      if ('childCursor' in body) {
        if (group?.kind !== 'work' || body.work !== group.id || group.releases.length <= 3) return;
        if (body.childCursor === 'harbour:3')
          return { status: 200, __responseBody: { status: 'preparing', children: [], next: 'harbour:ready:3', as_of } };
        if (body.childCursor !== 'harbour:ready:3') return;
        return {
          status: 200,
          __responseBody: { status: 'ready', children: group.releases.slice(3), next: null, as_of },
        };
      }
      if (fixture.kind === 'harbour' && !body.cursor)
        return { status: 200, __responseBody: { status: 'preparing', groups: [], next: 'harbour:groups', as_of } };
      if (group?.kind === 'work' && group.releases.length > 3)
        groups[0] = { ...group, releases: group.releases.slice(0, 3), next: 'harbour:3' };
      return { status: 200, __responseBody: { groups, status: 'ready', next: null, as_of } };
    },
  },
];
