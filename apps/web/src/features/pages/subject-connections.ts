import type { KernelClient } from '@rezics/client';
import { pickText, type SelectedContext } from '@rezics/composition';
import { loadSubjectPage } from './subject-page-load';
import { pageDataBinding } from '../catalogue/page-data-binding';
import type { GuideRelease } from './semantic-render-port';
import { subjectBody } from './subject-read';
import type { SubjectPageData } from './page-model';
import { isRecord } from './reading-values';
import type { OverviewValue, Section } from './overview-context';
import { creditVisit, type CreditVisit } from '../catalogue/credit-inspection/model';
import { characterWorkStream } from '../catalogue/character-reading-port';
import { isCastProperty, CHARACTER_QUALIFIER, VOICE_PROPERTY } from '../../subject/cast';
import { CONNECTION_BYTES, CONNECTION_LIMIT } from './subject-connections-contract';

export const connectionGroups = ['relations', 'characters', 'credits'] as const;
export type ConnectionGroup = (typeof connectionGroups)[number];
export { CONNECTION_LIMIT, CONNECTION_BYTES };
export type ConnectionStream = {
  key: string;
  property: string;
  direction: 'in' | 'out';
  group: ConnectionGroup;
  label: string;
  forwardLabel: string;
  language: string | null;
  filter?: string;
  qualifier?: string;
};
export type ConnectionSelection = { stream: string; cursor?: string; reading?: string };
export type ConnectionAddress = {
  id: string;
  locale: string;
  realm?: string | undefined;
  viewer?: string | undefined;
  context?: string | undefined;
  release?: string | undefined;
  /** The stored Subject can predate the active vocabulary used by the native stream. */
  subjectVersion?: { release: string; revision: number } | undefined;
  selection?: Partial<Record<ConnectionGroup, ConnectionSelection>> | undefined;
  only?: ConnectionGroup | undefined;
  graph?: { properties: string[]; depth: 1 | 2; direction?: 'out' } | undefined;
};
export type ConnectionWork = { calls: number; values: number; bytes: number };
export type ConnectionSection = { stream: ConnectionStream; section: Section; reading?: string };
type SubjectEndpoint = ReturnType<KernelClient['subjects']>;
export type ConnectionGraph = NonNullable<Awaited<ReturnType<SubjectEndpoint['graph']['get']>>['data']>;
export type ConnectionVisit =
  | { ok: false; status: number }
  | {
      ok: true;
      id: string;
      release: string;
      context?: SelectedContext;
      source?: { label: string; type: string };
      streams: ConnectionStream[];
      sections: Partial<Record<ConnectionGroup, ConnectionSection>>;
      graph?: { ok: true; body: ConnectionGraph } | { ok: false; status: number };
    };

/** Reuse the current admitted native credit window and a declared page node for exact return navigation. */
export function connectionCreditVisit(value: OverviewValue, current: ConnectionSection): CreditVisit | undefined {
  if (current.stream.group !== 'credits' || !current.section.ok) return;
  const node = value.relationNodes.find(({ props }) => props.property === current.stream.property);
  // Character pages have no RelationGroups nodes; the live inverse window is the locator.
  const locator = node ?? (value.relationNodes.length === 0 ? { id: current.stream.key } : undefined);
  return locator ? creditVisit(value, locator.id, current.section, 'works') : undefined;
}

/** Metadata, not a catalogue traversal: emitted bases already contain the effective type ancestry. */
export function connectionStreams(release: GuideRelease, type: string, id: string, locale: string): ConnectionStream[] {
  const definition = release.types[type];
  if (!definition) return [];
  const types = new Set([type, ...definition.bases]);
  const forward = new Set(definition.properties);
  const result: ConnectionStream[] = [];
  for (const [property, field] of Object.entries(release.properties)) {
    const relation = field.relation;
    if (!relation || field.datatype !== 'wikibase-item') continue;
    const group: ConnectionGroup =
      relation.group === 'credit' ? 'credits' : relation.group === 'appearance' ? 'characters' : 'relations';
    const add = (direction: 'in' | 'out', filter?: string, qualifier?: string) => {
      const text = pickText(
        direction === 'in' && !relation.symmetric ? (relation.inverseLabels ?? field.labels) : field.labels,
        locale,
      );
      result.push({
        key: `${direction}:${property}${filter ? ':qualified' : ''}`,
        property,
        direction,
        group,
        label: text.text,
        forwardLabel: pickText(field.labels, locale).text,
        language: text.lang,
        ...(filter ? { filter } : {}),
        ...(qualifier ? { qualifier } : {}),
      });
    };
    if (forward.has(property)) add('out');
    const incoming = field.targets?.some((target) => types.has(target));
    if (incoming && (relation.symmetric || relation.inverse !== 'none')) add('in');
    // A character's cast is qualified on its work, independent of that character's biography and appearances.
    if (
      !incoming &&
      isCastProperty(property) &&
      relation.group === 'credit' &&
      relation.slotKey === CHARACTER_QUALIFIER &&
      field.qualifiers.includes(CHARACTER_QUALIFIER) &&
      release.properties[CHARACTER_QUALIFIER]?.targets?.some((target) => types.has(target))
    )
      add('in', id, CHARACTER_QUALIFIER);
  }
  return result;
}

function representation(page: SubjectPageData): string {
  return JSON.stringify([subjectBody(page), page.profile, page.context ?? null, page.requestedReader ?? null]);
}

/** Compare delivered content without retaining it in a URL or treating a locator as authorization. */
async function readingIdentity(value: unknown): Promise<string> {
  const json = JSON.stringify(value, (_key, part: unknown) =>
    isRecord(part) ? Object.fromEntries(Object.entries(part).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) : part,
  );
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(json));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function retained(value: unknown, work: ConnectionWork): boolean {
  const bytes = new TextEncoder().encode(JSON.stringify(value)).byteLength;
  work.bytes += bytes;
  return bytes <= CONNECTION_BYTES;
}

/** Actual typed calls are counted here, where responses enter the Web reader. No endpoint is read per row. */
export async function readConnectionStream(
  client: KernelClient,
  address: ConnectionAddress,
  stream: ConnectionStream,
  context: string | undefined,
  authorization: string | undefined,
  cursor: string | undefined,
  work: ConnectionWork,
  signal?: AbortSignal,
): Promise<Section> {
  const query = {
    property: stream.property,
    language: address.locale,
    limit: CONNECTION_LIMIT,
    ...(context ? { context } : {}),
    ...(stream.filter ? { filter: stream.filter } : {}),
    ...(stream.qualifier ? { qualifier: stream.qualifier } : {}),
    ...(cursor ? { cursor } : {}),
  };
  const options = {
    query,
    fetch: { cache: 'no-store' as const, redirect: 'manual' as const, ...(signal ? { signal } : {}) },
    ...(authorization ? { headers: { authorization } } : {}),
  };
  work.calls++;
  const response =
    stream.direction === 'in'
      ? await client.subjects({ id: address.id }).links.get(options)
      : await client.subjects({ id: address.id }).relations.get(options);
  if (response.status !== 200 || !response.data) return { ok: false, status: response.status };
  const body = response.data as unknown as Record<string, unknown>;
  const rows = body[stream.direction === 'in' ? 'links' : 'relations'];
  if (!Array.isArray(rows)) return { ok: false, status: 503 };
  work.values += rows.length;
  if (rows.length > CONNECTION_LIMIT || !retained(body, work)) return { ok: false, status: 503 };
  return {
    ok: true,
    body,
    read: {
      kind: stream.direction === 'in' ? 'links' : 'relations',
      id: address.id,
      property: stream.property,
      limit: CONNECTION_LIMIT,
      ...(context ? { context } : {}),
      ...(stream.filter ? { filter: stream.filter } : {}),
      ...(stream.qualifier ? { qualifier: stream.qualifier } : {}),
      ...(cursor ? { cursor } : {}),
    },
  };
}

type ConnectionDependencies = {
  page?: typeof loadSubjectPage;
  release?: typeof pageDataBinding.definitions.readGuideRelease;
  observe?: (work: Readonly<ConnectionWork>) => void;
};

/**
 * Cost: two current page aggregates, the existing active/release pair and at most three selected streams.
 * The graph is one explicit native depth-1/2, limit-25 read instead of those streams. It has no Context selector.
 * Native engines and their indexed rows/SQL bounds remain with Semantic; this adapter introduces no query engine.
 */
export async function readConnectionVisit(
  client: KernelClient,
  address: ConnectionAddress,
  authorization?: string,
  signal?: AbortSignal,
  dependencies: ConnectionDependencies = {},
): Promise<ConnectionVisit> {
  const work: ConnectionWork = { calls: 0, values: 0, bytes: 0 };
  const page = dependencies.page ?? loadSubjectPage;
  const releaseRead = dependencies.release ?? pageDataBinding.definitions.readGuideRelease;
  const currentPage = async () => {
    work.calls++;
    return page(client, address.id, undefined, address.locale, { realm: address.realm, authorization });
  };
  try {
    const first = await currentPage();
    if (first.kind !== 'page') return { ok: false, status: first.kind === 'missing' ? 404 : 409 };
    const reading = subjectBody(first.page);
    if (!reading) return { ok: false, status: 503 };
    if (first.page.subject !== address.id || reading.subject.id !== address.id) return { ok: false, status: 409 };
    if (address.context !== undefined && address.context !== reading.subject.context) return { ok: false, status: 409 };
    if (
      address.subjectVersion &&
      (address.subjectVersion.release !== reading.subject.release ||
        address.subjectVersion.revision !== reading.subject.revision)
    )
      return { ok: false, status: 409 };
    work.calls += 2;
    const release = await releaseRead(client, undefined, authorization ? { authorization } : {});
    if (address.release !== undefined && address.release !== release.digest) return { ok: false, status: 409 };
    const streams = connectionStreams(release, reading.subject.type, address.id, address.locale);
    const sections: Partial<Record<ConnectionGroup, ConnectionSection>> = {};
    let graph: Extract<ConnectionVisit, { ok: true }>['graph'];
    if (address.graph) {
      if (address.realm || first.page.context?.population.kind === 'realm') graph = { ok: false, status: 503 };
      else {
        const properties = address.graph.properties;
        if (properties.some((property) => !streams.some((stream) => stream.property === property)))
          return { ok: false, status: 400 };
        work.calls++;
        const response = await client.subjects({ id: address.id }).graph.get({
          query: {
            property: properties,
            direction: address.graph.direction ?? 'both',
            depth: address.graph.depth,
            limit: 25,
          },
          fetch: { cache: 'no-store', redirect: 'manual', ...(signal ? { signal } : {}) },
          ...(authorization ? { headers: { authorization } } : {}),
        });
        if (response.status === 200 && response.data) {
          const body = response.data;
          work.values += body.nodes.length + body.edges.length + body.truncated.length;
          graph =
            body.nodes.length <= 501 && body.edges.length <= 500 && retained(body, work)
              ? { ok: true, body }
              : { ok: false, status: 503 };
        } else graph = { ok: false, status: response.status };
      }
    } else {
      const requested = address.only ? [address.only] : connectionGroups;
      const results = await Promise.allSettled(
        requested.map(async (group) => {
          const selected = address.selection?.[group];
          const choices = streams.filter((stream) => stream.group === group);
          const counts = (reading.subject as unknown as { relationCounts?: Record<string, number> }).relationCounts;
          const stream = selected
            ? choices.find((stream) => stream.key === selected.stream)
            : ((reading.subject.type === 'wd:Q95074'
                ? (choices.find(
                    (stream) => stream.property === VOICE_PROPERTY && characterWorkStream(stream, address.id),
                  ) ?? choices.find((stream) => characterWorkStream(stream, address.id)))
                : undefined) ??
              choices.find((stream) => stream.direction === 'out' && (counts?.[stream.property] ?? 0) > 0) ??
              choices[0]);
          if (!stream) {
            if (selected) throw new Error('Unknown connection stream');
            return;
          }
          const section = await readConnectionStream(
            client,
            address,
            stream,
            reading.subject.context,
            authorization,
            selected?.cursor,
            work,
            signal,
          );
          const identity = section.ok
            ? await readingIdentity([
                representation(first.page),
                release.digest,
                stream.key,
                selected?.cursor ?? null,
                section.body,
              ])
            : undefined;
          return {
            group,
            stream,
            section:
              selected?.reading && identity && selected.reading !== identity
                ? { ok: false as const, status: 409 }
                : section,
            ...(identity ? { reading: identity } : {}),
          };
        }),
      );
      for (let i = 0; i < results.length; i++) {
        const result = results[i]!;
        if (result.status === 'fulfilled' && result.value) {
          const { group, ...section } = result.value;
          sections[group] = section;
        } else if (result.status === 'rejected') {
          const group = requested[i]!;
          const stream = streams.find(
            (stream) =>
              stream.group === group &&
              (!address.selection?.[group] || stream.key === address.selection[group]!.stream),
          );
          if (!stream) return { ok: false, status: 400 };
          sections[group] = { stream, section: { ok: false, status: 503 } };
        }
      }
    }
    const final = await currentPage();
    if (final.kind !== 'page' || representation(final.page) !== representation(first.page) || signal?.aborted)
      return { ok: false, status: 409 };
    return {
      ok: true,
      id: address.id,
      release: release.digest,
      ...(first.page.context ? { context: first.page.context } : {}),
      ...(sections.relations?.stream.property === 'rezics:usesMusic' && sections.relations.section.ok
        ? { source: { label: pickText(reading.subject.labels, address.locale).text, type: reading.subject.type } }
        : {}),
      streams,
      sections,
      ...(graph ? { graph } : {}),
    };
  } catch (error) {
    return { ok: false, status: isRecord(error) && typeof error.status === 'number' ? error.status : 503 };
  } finally {
    dependencies.observe?.(Object.freeze({ ...work }));
  }
}
