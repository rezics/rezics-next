import { createServerFn } from '@tanstack/react-start';
import { getRequest } from '@tanstack/react-start/server';
import * as v from 'valibot';
import { locales } from '../../../paraglide/runtime.js';
import { exploreContext } from '../../pages/graph-browser/actions';
import { bestRank, spoilerLevel, webUrl, type Snak } from '../../pages/shared';
import { matchesScreenMembership, screenMembershipPosition } from '../screen-episode-membership.ts';
import { WORK_PARTS_PAGE_CAP } from '../work-parts';

const id = v.pipe(v.string(), v.uuid());
const scope = {
  id,
  locale: v.picklist(locales),
  viewer: v.nullable(v.pipe(v.string(), v.minLength(1), v.maxLength(1024))),
  context: id,
  spoiler: v.picklist([0, 1, 2]),
  release: v.pipe(v.string(), v.minLength(1), v.maxLength(256)),
};

function text(part: Snak | undefined) {
  return part?.value.type === 'value' && typeof part.value.content === 'string' ? part.value.content : undefined;
}

function single(parts: Snak[], property: string) {
  const matched = parts.filter((part) => part.property.id === property);
  return matched.length === 1 && matched[0]?.property.data_type === 'string' ? text(matched[0]) : undefined;
}

export type AdaptationRow = {
  id: string;
  statement: string;
  type: 'schema:TVSeason' | 'schema:Episode' | 'schema:Chapter';
  number?: string | undefined;
  title?: string | undefined;
  sources: string[];
};
type Page = { items: AdaptationRow[]; next: string | null; episode?: string | undefined };

function fits(page: unknown, length: number, cursor: string | null, next: string | null) {
  return (
    length <= WORK_PARTS_PAGE_CAP &&
    (next === null || (!!next && next !== cursor && next.length <= 8192)) &&
    new TextEncoder().encode(JSON.stringify(page)).length <= 1_048_576
  );
}

export const readAdaptation = createServerFn({ method: 'POST', strict: false })
  .validator((value: unknown) =>
    v.parse(
      v.strictObject({
        ...scope,
        type: v.picklist(['schema:TVSeries', 'schema:TVSeason', 'schema:Episode', 'schema:Movie']),
        cursor: v.nullable(v.pipe(v.string(), v.minLength(1), v.maxLength(8192))),
      }),
      value,
    ),
  )
  .handler(async ({ data }): Promise<Page | null> => {
    const signal = getRequest().signal;
    const session = await exploreContext(data.locale, data.viewer, signal);
    if (!session) return null;
    const endpoint = session.client.subjects({ id: data.id });
    const options = {
      headers: session.authorization ? { authorization: session.authorization } : {},
      fetch: { signal, cache: 'no-store', redirect: 'manual' } as const,
    };
    const query = { context: data.context, language: data.locale };
    const current = await endpoint.get({ query, ...options });
    const subject = current.data?.subject;
    if (
      current.status !== 200 ||
      !subject ||
      subject.id !== data.id ||
      subject.context !== data.context ||
      subject.release !== data.release ||
      subject.type !== data.type
    )
      return null;
    const window = { ...query, limit: WORK_PARTS_PAGE_CAP, ...(data.cursor ? { cursor: data.cursor } : {}) };
    if (data.type === 'schema:TVSeason' || data.type === 'schema:TVSeries') {
      const result = await endpoint.links.get({ query: { ...window, property: 'schema:isPartOf' }, ...options });
      const page = result.data;
      if (
        result.status !== 200 ||
        !page?.freshness?.caught_up ||
        !fits(page, page.links.length, data.cursor, page.next)
      )
        return null;
      const items = page.links.flatMap((row): AdaptationRow[] => {
        const assertion = row.assertion;
        const type = row.summary?.type;
        if (
          !assertion ||
          assertion.rank === 'deprecated' ||
          row.property !== 'schema:isPartOf' ||
          !matchesScreenMembership(assertion, row.statement, data.id) ||
          spoilerLevel(assertion) > data.spoiler ||
          row.summary?.id !== row.subject ||
          (type !== 'schema:Episode' && !(type === 'schema:TVSeason' && data.type === 'schema:TVSeries'))
        )
          return [];
        return [
          {
            id: row.subject,
            statement: row.statement,
            type,
            number: screenMembershipPosition(assertion),
            title: row.summary.label?.value,
            sources: [],
          },
        ];
      });
      return { items, next: page.next };
    }
    const result = await endpoint.relations.get({ query: { ...window, property: 'rezics:featuresWork' }, ...options });
    const page = result.data;
    if (result.status !== 200 || !page || !fits(page, page.relations.length, data.cursor, page.next)) return null;
    const items = page.relations.flatMap(({ summary, statement, target }): AdaptationRow[] => {
      if (
        !statement ||
        statement.rank === 'deprecated' ||
        statement.property.id !== 'rezics:featuresWork' ||
        statement.property.data_type !== 'wikibase-item' ||
        text(statement) !== target ||
        summary?.type !== 'schema:Chapter' ||
        summary.id !== target ||
        spoilerLevel(statement) > data.spoiler ||
        single(statement.qualifiers, 'rezics:workUse') !== 'adaptation' ||
        statement.qualifiers.some(
          (part) => part.property.id === 'rezics:versionConstraint' || part.property.id === 'wdt:P518',
        )
      )
        return [];
      const sources = statement.references.flatMap((group) =>
        group.parts.flatMap((part) => {
          const url = text(part);
          return part.property.data_type === 'url' && url && webUrl(url) ? [url] : [];
        }),
      );
      if (!sources.length) return [];
      return [
        {
          id: target,
          statement: statement.id,
          type: 'schema:Chapter',
          number: single(statement.qualifiers, 'rezics:chapterLocator'),
          title: summary.label?.value,
          sources: [...new Set(sources)],
        },
      ];
    });
    const episode = single(
      bestRank(subject.statements['schema:episodeNumber'] ?? []).filter((row) => spoilerLevel(row) <= data.spoiler),
      'schema:episodeNumber',
    );
    return { items, next: page.next, episode: episode && /^[0-9]+(?:[.][0-9]+)?$/.test(episode) ? episode : undefined };
  });

// A summary's language describes its label. Only the selected publication can supply its languages.
export const readPublicationLanguages = createServerFn({ method: 'POST' })
  .validator((value: unknown) => v.parse(v.strictObject(scope), value))
  .handler(async ({ data }) => {
    const signal = getRequest().signal;
    const session = await exploreContext(data.locale, data.viewer, signal);
    if (!session) return null;
    const result = await session.client.subjects({ id: data.id }).get({
      query: { context: data.context, language: data.locale },
      headers: session.authorization ? { authorization: session.authorization } : {},
      fetch: { signal, cache: 'no-store', redirect: 'manual' },
    });
    const subject = result.data?.subject;
    if (
      result.status !== 200 ||
      !subject ||
      subject.id !== data.id ||
      subject.context !== data.context ||
      subject.release !== data.release
    )
      return null;
    return [
      ...new Set(
        bestRank(subject.statements['schema:inLanguage'] ?? []).flatMap((row) => {
          const code = text(row);
          return spoilerLevel(row) <= data.spoiler &&
            code &&
            /^[a-z]{2,3}(?:-[A-Z][a-z]{3})?(?:-(?:[A-Z]{2}|[0-9]{3}))?$/.test(code)
            ? [code]
            : [];
        }),
      ),
    ];
  });
