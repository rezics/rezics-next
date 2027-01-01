import type { KernelClient, SubjectRead, SubjectReadQuery } from '@rezics/client';
import { pickText } from '@rezics/composition';
import type { GameSlot } from '../game-content-visit';
import { fetchGuideRelease, type GuideRelease } from '../definition-guide';
import { gameUuid } from '../game-profile';
import { encodedBytes } from '../release-fidelity/encoding';
import { selectedStatements } from '../release-fidelity/model';
import { editionProperty, gameReleaseType } from '../work-release-cards';
import { readGameAccess } from './access';
import { gameMemberships, readGameContent, validContentAddress, type Membership } from './contents';
import { gameDestinationFields, gameExternalReading, gameSources } from './external';
import type { GameStatement } from './model';

const distribution = 'rezics:gameDistributionOf';
const included = 'rezics:gameIncludedRelease';
const required = 'rezics:gameRequiredRelease';
const softwareVersion = 'schema:softwareVersion';
const platform = 'schema:gamePlatform';

export type GameProductAddress = GameSlot & {
  id: string;
  context: string;
  group: Membership;
  releaseCursor?: string;
  releaseStatement?: string;
};

export function productAddress(input: GameProductAddress): GameProductAddress {
  if (
    !validContentAddress(input) ||
    !Object.hasOwn(gameMemberships, input.group) ||
    !gameUuid.test(input.holder) ||
    !gameUuid.test(input.statement) ||
    (input.releaseStatement !== undefined && !gameUuid.test(input.releaseStatement)) ||
    (input.releaseCursor !== undefined && !validContentAddress({ ...input, cursor: input.releaseCursor }))
  )
    throw new Error('Invalid product comparison');
  const { id, context, group, holder, statement, cursor, releaseCursor, releaseStatement } = input;
  return {
    id,
    context,
    group,
    holder,
    statement,
    ...(cursor && { cursor }),
    ...(releaseCursor && { releaseCursor }),
    ...(releaseStatement && { releaseStatement }),
  };
}

function link(row: GameStatement, property: string, target: string, digest: string) {
  return (
    row.property.id === property &&
    row.property.data_type === 'wikibase-item' &&
    row.rezics.release === digest &&
    (row.rank === 'normal' || row.rank === 'preferred') &&
    row.value.type === 'value' &&
    row.value.content === target &&
    row.qualifiers.every((part) => property === editionProperty && part.property.id === 'wdt:P31')
  );
}

function releaseFacts(read: SubjectRead, definitions: GuideRelease, locale: string) {
  const { subject, related } = read;
  const sources = new Set<string>();
  const facts = (id: string, datatype: string) => {
    if (
      subject.resolution?.[id] !== undefined ||
      !definitions.types[subject.type]?.properties.includes(id) ||
      definitions.properties[id]?.datatype !== datatype
    )
      return [];
    return selectedStatements(subject.statements[id]).flatMap((row) => {
      if (
        row.rezics.release !== definitions.digest ||
        row.property.id !== id ||
        row.property.data_type !== datatype ||
        row.value.type !== 'value' ||
        typeof row.value.content !== 'string' ||
        !row.value.content.trim() ||
        row.qualifiers.some(
          (part) =>
            !definitions.properties[id]?.qualifiers.includes(part.property.id) ||
            part.property.id === 'rezics:spoilerLevel',
        ) ||
        (id !== platform &&
          (row.qualifiers.length > 1 || row.qualifiers.some((part) => part.property.id !== softwareVersion)))
      )
        return [];
      const urls = gameSources(row);
      if (!urls.length) return [];
      for (const url of urls) sources.add(url.href);
      return [{ row, value: row.value.content }];
    });
  };
  const relation = (key: string) =>
    facts(key, 'wikibase-item').flatMap(({ row, value: id }) => {
      const item = related[id];
      if (
        !gameUuid.test(id) ||
        id === subject.id ||
        !item ||
        item.redirect !== undefined ||
        (key !== platform && item.type !== gameReleaseType)
      )
        return [];
      const label = pickText(item.labels, locale).text;
      if (!label) return [];
      const part = row.qualifiers.find((part) => part.property.id === softwareVersion);
      const version =
        part?.property.data_type === 'string' && part.value.type === 'value' && typeof part.value.content === 'string'
          ? part.value.content
          : null;
      return [{ id, label, version }];
    });
  const text = (key: string) => facts(key, 'string').map(({ value }) => value);
  const reading = gameExternalReading(subject, gameDestinationFields(definitions, subject.type));
  const stage = readGameAccess(subject, definitions, locale);
  if (stage?.state === 'published') for (const source of stage.sources) sources.add(source.href);
  return {
    id: subject.id,
    version: reading.version && reading.versionSources.length ? reading.version : null,
    platforms: relation(platform).map(({ label }) => label),
    markets: text('rezics:gameMarket'),
    licenses: text('rezics:softwareLicense'),
    includes: relation(included),
    requires: relation(required),
    access:
      stage?.state === 'published'
        ? { stage: stage.stage, start: stage.start, end: stage.end, transfer: stage.transfer }
        : null,
    sources: [...sources],
  };
}

/** Recheck the chosen membership and one page of release choices. Only the selected distribution is hydrated. */
export async function readGameProduct(client: KernelClient, address: GameProductAddress, locale: string) {
  const { id, context, group, holder, statement, releaseCursor, releaseStatement } = address;
  const [page, definitions] = await Promise.all([readGameContent(client, address, locale), fetchGuideRelease(client)]);
  if (!page.ok || !page.caughtUp) return null;
  const member = page.rows.find((row) => row.statement === statement && row.summary?.id === holder);
  if (!member?.summary?.label || member.spoiler || member.summary.type !== gameMemberships[group].type) return null;
  const addon = group === 'addon';
  const property = addon ? editionProperty : distribution;
  const type = definitions.types[gameReleaseType];
  if (!type?.properties.includes(property)) return null;
  const fetch = { cache: 'no-store', redirect: 'manual' } as const;
  const [contents, response] = await Promise.all([
    addon ? null : readGameContent(client, { id: holder, context, group: 'included' }, locale),
    client.subjects({ id: holder }).links.get({
      query: { language: locale, context, property, limit: 20, ...(releaseCursor && { cursor: releaseCursor }) },
      fetch,
    }),
  ]);
  const body = response.data;
  if (
    response.status !== 200 ||
    !body?.freshness.caught_up ||
    body.links.length > 20 ||
    encodedBytes(body) > 3 * 1024 * 1024 ||
    (body.next !== null && (!body.next || body.next === releaseCursor || body.next.length > 4096))
  )
    return null;
  const choices = body.links.flatMap((item) => {
    const { summary, assertion } = item;
    if (
      !summary?.label?.value.trim() ||
      summary.id !== item.subject ||
      summary.type !== gameReleaseType ||
      !gameUuid.test(item.subject) ||
      !gameUuid.test(item.statement) ||
      !assertion ||
      assertion.id !== item.statement ||
      item.property !== property ||
      !link(assertion, property, holder, definitions.digest)
    )
      return [];
    return [{ id: item.subject, statement: item.statement, label: summary.label.value }];
  });
  const selected = releaseStatement
    ? choices.find((row) => row.statement === releaseStatement)
    : !releaseCursor && !body.next && choices.length === 1
      ? choices[0]
      : undefined;
  const items = contents?.ok
    ? contents.rows.flatMap((row) =>
        row.summary?.label && !row.spoiler ? [{ id: row.summary.id, label: row.summary.label.value }] : [],
      )
    : [];
  const common = {
    digest: definitions.digest,
    id: holder,
    label: member.summary.label.value,
    group,
    choices,
    next: body.next,
    items,
    incomplete:
      !addon && (!contents?.ok || !contents.caughtUp || !!contents.next || items.length !== contents.rows.length),
  };
  if (!selected) return { ...common, release: null };
  const exact = await client
    .subjects({ id: selected.id })
    .get({ query: { context, language: locale } as SubjectReadQuery, fetch });
  if (exact.status !== 200 || !exact.data || encodedBytes(exact.data) > 2 * 1024 * 1024)
    return { ...common, release: null };
  const read = exact.data as SubjectRead;
  const subject = read.subject;
  const fact = subject.statements[property]?.find((row) => row.id === selected.statement);
  if (
    read.account ||
    subject.id !== selected.id ||
    subject.context !== context ||
    subject.type !== gameReleaseType ||
    subject.release !== definitions.digest ||
    !fact ||
    !link(fact, property, holder, definitions.digest) ||
    subject.resolution?.[property] !== undefined ||
    !gameSources(fact).length
  )
    return { ...common, release: null };
  const result = {
    ...common,
    release: { ...releaseFacts(read, definitions, locale), label: selected.label, statement: selected.statement },
  };
  return encodedBytes(result) <= 131072 ? result : null;
}

export type GameProduct = NonNullable<Awaited<ReturnType<typeof readGameProduct>>>;
