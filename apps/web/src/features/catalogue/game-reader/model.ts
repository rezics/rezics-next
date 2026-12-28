import type {
  KernelClient,
  SubjectLinksResponse,
  SubjectRead,
  SubjectReadQuery,
  WorkReleaseCards,
} from '@rezics/client';
import { pickText } from '@rezics/composition';
import { isRecord } from '../../pages/reading-values';
import { typeExtends } from '@rezics/definitions/contract';
import { gameGroups, gameType, gameUuid, type GameGroup } from '../game-profile';
import type { GuideRelease } from '../definition-guide';
import { selectedStatements } from '../release-fidelity/model';
import { gameDestinationFields } from './external';
import { encodedBytes } from '../release-fidelity/encoding';
import { admitWorkReleaseCards, editionProperty, gameReleaseType } from '../work-release-cards';

export { editionProperty };
export const gameReaderLimit = 20;
type Endpoint = ReturnType<KernelClient['subjects']>;
type Links = NonNullable<Awaited<ReturnType<Endpoint['links']['get']>>['data']>;
export type GameStatement = SubjectRead['subject']['statements'][string][number];
export type GameReaderAddress = { id: string; context: string; type: string; cursor?: string };
export type GameReaderRead =
  | { ok: false; reason: 'unavailable' | 'withheld' | 'invalid' | 'restart' }
  | {
      ok: true;
      public: SubjectRead;
      digest: string;
      admitted: boolean;
      destinationFields?: string[];
      grain: ReturnType<typeof pickText>;
      groups: { id: GameGroup; fields: GameReaderField[] }[];
      unsupported: ('platform' | 'engine' | 'language' | 'status')[];
      editions: Links['links'];
      workReleaseCards?: WorkReleaseCards;
      editionTypes: string[];
      editionsAdmitted: boolean;
      editionFailure?: { ok: false; reason: 'unavailable' | 'withheld' | 'invalid' | 'restart' };
      next: string | null;
      caughtUp: boolean;
      labels: Record<string, ReturnType<typeof pickText>>;
    };
export type GameReaderField = {
  property: string;
  label: ReturnType<typeof pickText>;
  date: boolean;
  statements: GameStatement[];
};
export type GameReaderTransport = (address: GameReaderAddress) => Promise<GameReaderRead>;
export type GameReaderReady = Extract<GameReaderRead, { ok: true }>;

/** The ordinary reader owns works. Add-ons and actual software releases retain their separate readers. */
export function gameWork(release: GuideRelease, type: string): boolean {
  return (
    gameType(release, type) && !typeExtends(release, type, gameReleaseType) && !typeExtends(release, type, 'wd:Q209163')
  );
}
export function gameReaderEntry(type: string, bases?: readonly string[]): boolean {
  return (
    type !== gameReleaseType &&
    type !== 'wd:Q209163' &&
    (type === 'schema:VideoGame' || type === 'wd:Q689445' || !!bases?.includes('schema:VideoGame'))
  );
}
export function validGameReaderAddress(address: GameReaderAddress): boolean {
  return (
    !!address &&
    gameUuid.test(address.id) &&
    gameUuid.test(address.context) &&
    typeof address.type === 'string' &&
    address.type.length > 0 &&
    address.type.length <= 256 &&
    (address.cursor === undefined ||
      (typeof address.cursor === 'string' && address.cursor.length > 0 && address.cursor.length <= 4096))
  );
}
const expected = {
  platform: ['schema:gamePlatform'],
  engine: ['wdt:P408'],
  language: ['schema:inLanguage'],
  status: ['schema:creativeWorkStatus', 'wdt:P5804', 'rezics:releaseStatus'],
};

/** The page supplies public statements. A direct reader supplies the current reader's selected statements. */
export function gameReaderFacts(
  release: Pick<GuideRelease, 'types' | 'properties'>,
  type: string,
  locale: string,
  properties: Record<GameGroup, string[]> | undefined,
  statementsFor: (property: string) => GameStatement[],
) {
  const groups: GameReaderReady['groups'] = [];
  const unsupported: GameReaderReady['unsupported'] = [];
  if (properties) {
    for (const id of ['facts', 'classification', 'credits', 'relations'] as const) {
      const fields: GameReaderField[] = [];
      for (const property of properties[id]) {
        const statements = statementsFor(property);
        const definition = release.properties[property];
        const date = definition?.datatype === 'time';
        if (statements.length || date) {
          fields.push({ property, label: pickText(definition?.labels ?? {}, locale), date, statements });
        }
      }
      if (fields.length) groups.push({ id, fields });
    }
    for (const kind of ['platform', 'engine', 'language', 'status'] as const) {
      if (
        !expected[kind].some(
          (property) => release.types[type]?.properties.includes(property) && release.properties[property],
        )
      )
        unsupported.push(kind);
    }
  }
  return {
    destinationFields: gameDestinationFields(release, type),
    grain: pickText(release.types[type]?.labels ?? {}, locale),
    groups,
    unsupported,
    labels: Object.fromEntries(
      Object.entries(release.properties).map(([id, property]) => [id, pickText(property.labels, locale)]),
    ),
  };
}

const failure = (status: number): GameReaderRead => ({
  ok: false,
  reason: [403, 404, 308].includes(status) ? 'withheld' : 'unavailable',
});

/** Four bounded reads: Subject, active pointer, immutable release and one inverse edition page. No target hydration. */
export async function readGameReader(
  client: KernelClient,
  definitions: GuideRelease | Promise<GuideRelease>,
  address: GameReaderAddress,
  locale: string,
): Promise<GameReaderRead> {
  if (!validGameReaderAddress(address)) return { ok: false, reason: 'invalid' };
  try {
    const [current, release] = await Promise.all([
      client.subjects({ id: address.id }).get({
        query: { context: address.context, language: locale, includeViewerActions: true } as SubjectReadQuery,
      }),
      definitions,
    ]);
    if (current.status !== 200 || !current.data) return failure(current.status);
    const read = current.data as SubjectRead;
    if (
      read.subject.id !== address.id ||
      read.subject.context !== address.context ||
      read.subject.type !== address.type
    )
      return { ok: false, reason: 'withheld' };
    if (encodedBytes(read) > 2 * 1024 * 1024) return { ok: false, reason: 'unavailable' };
    const admitted = gameWork(release, address.type);
    const editionTypes = Object.keys(release.types).filter((type) => typeExtends(release, type, gameReleaseType));
    const relation = release.properties[editionProperty];
    const editionsAdmitted =
      admitted &&
      !!relation?.relation?.inverse &&
      relation.relation.inverse !== 'none' &&
      !!relation.targets?.some((target) => typeExtends(release, address.type, target)) &&
      editionTypes.some((type) => release.types[type]?.properties.includes(editionProperty));
    if (address.cursor && !editionsAdmitted) return { ok: false, reason: 'invalid' };
    const common: GameReaderReady = {
      ok: true,
      public: read,
      digest: release.digest,
      admitted,
      ...gameReaderFacts(
        release,
        address.type,
        locale,
        admitted ? gameGroups(release, address.type) : undefined,
        (property) => selectedStatements(read.subject.statements[property]),
      ),
      editions: [],
      editionTypes,
      editionsAdmitted,
      next: null,
      caughtUp: true,
    };
    if (!editionsAdmitted) return common;
    const response = await client.subjects({ id: address.id }).links.get({
      query: {
        property: editionProperty,
        context: address.context,
        language: locale,
        limit: gameReaderLimit,
        ...(address.cursor ? { cursor: address.cursor } : {}),
      },
    });
    return gameReaderEditionPage(common, address, response.status, response.data);
  } catch {
    return { ok: false, reason: 'unavailable' };
  }
}

/** Admit the same native inverse page whether it arrived in composition or through explicit continuation. */
export function gameReaderEditionPage(
  common: GameReaderReady,
  address: GameReaderAddress,
  status: number,
  body: unknown,
): GameReaderRead {
  // The links owner currently reports both stale and invalid cursors as invalid_request.
  // Neither means that the native stream is exhausted or that retrying the token will help.
  if (status === 400 && address.cursor) return { ok: false, reason: 'restart' };
  if (status !== 200 || !isRecord(body)) return failure(status);
  const page = body as SubjectLinksResponse;
  if (!Array.isArray(page.links) || !isRecord(page.freshness) || typeof page.freshness.caught_up !== 'boolean')
    return { ok: false, reason: 'unavailable' };
  const { workReleaseCards, ...membershipPage } = page;
  if (
    page.links.length > gameReaderLimit ||
    encodedBytes(membershipPage) > gameReaderLimit * 128 * 1024 + 64 * 1024 ||
    (page.next !== null &&
      (typeof page.next !== 'string' || !page.next.length || page.next.length > 4096 || page.next === address.cursor))
  )
    return { ok: false, reason: 'unavailable' };
  const seen = new Set<string>();
  for (const row of page.links) {
    if (!isRecord(row) || typeof row.subject !== 'string' || typeof row.statement !== 'string')
      return { ok: false, reason: 'unavailable' };
    const key = `${row.subject}:${row.statement}`;
    if (
      encodedBytes(row) > 128 * 1024 ||
      seen.has(key) ||
      !gameUuid.test(row.subject) ||
      !gameUuid.test(row.statement) ||
      row.property !== editionProperty ||
      (row.summary != null && (!isRecord(row.summary) || row.summary.id !== row.subject)) ||
      (row.assertion !== undefined &&
        (!isRecord(row.assertion) ||
          row.assertion.id !== row.statement ||
          !isRecord(row.assertion.property) ||
          !isRecord(row.assertion.value) ||
          row.assertion.property.id !== editionProperty ||
          row.assertion.value.type !== 'value' ||
          row.assertion.value.content !== address.id))
    )
      return { ok: false, reason: 'unavailable' };
    seen.add(key);
  }
  return {
    ...common,
    editions: page.links,
    workReleaseCards: admitWorkReleaseCards(workReleaseCards, page.links, address.id),
    next: page.next,
    caughtUp: page.freshness.caught_up,
  };
}
