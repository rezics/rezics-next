import { createHash } from 'node:crypto';
import { uuidBytes } from '../route/contract.ts';
import canonicalize from 'canonicalize';
import type {
  ChapterFacetPage,
  ChapterFacetQuery,
  ChapterPreparing,
  ChapterQuery,
  ChapterSearchPage,
} from '@rezics/composition/chapter-discovery';
import { prepareChapterPublication } from '../content/chapter-discovery.ts';
import { ProblemError } from '../http/problem.ts';
import { decodeListCursor, encodeListCursor } from '../tokens/list-cursor.ts';
import { contains, evaluate, type Choice, type Match } from './chapter-discovery-match.ts';
import {
  chapters,
  confirmCheckpoint,
  placementKey,
  sourceWindow,
  summaries,
  type DiscoveryReader,
  type Frontier,
  type Locator,
} from './chapter-discovery-source.ts';

type Checkpoint = { start?: Frontier; witnesses?: Locator[]; after?: string[] };
type Facet = ChapterFacetQuery['facets'][number];
const profile = 'search';
const preparedWindows = 4;

// Two encrypted seeks have no reliable compression ratio. Pack only native
// UUIDs, at most 22 witnesses of 48 bytes each across the three facet budgets.
function packWitness({ holder, statement, volume }: Locator) {
  const ids = volume ? [holder, statement, volume] : [holder, statement];
  return Buffer.concat(ids.map(uuidBytes)).toString('base64url');
}

function unpackWitness(value: string): Locator {
  const bytes = Buffer.from(value, 'base64url');
  if (bytes.length !== 32 && bytes.length !== 48) throw new ProblemError('invalid_request');
  const id = (offset: number) =>
    bytes.toString('hex', offset, offset + 16).replace(/(.{8})(.{4})(.{4})(.{4})(.{12})/, '$1-$2-$3-$4-$5');
  return { holder: id(0), statement: id(16), ...(bytes.length === 48 ? { volume: id(32) } : {}) };
}

/** Preserve the native ordered seeks and at most one page of supporting locators.
 * No labels, decisions, chapter bodies or previously accepted assertions are retained.
 * Every continuation passes through the same subject and statement readers. */
function continuations(reader: DiscoveryReader, method: 'search' | 'facets', query: object) {
  const { actor, releasePin, subject, tokens, clock } = reader;
  const binding = {
    route: 'POST /v1/subjects/{id}/chapters:' + method,
    viewer: actor.kind === 'account' ? actor.accountId : null,
    query: { digest: createHash('sha256').update(canonicalize({ actor, releasePin, subject, query })!).digest('hex') },
  };
  return {
    binding,
    async write(state: Checkpoint) {
      const { witnesses, ...frontier } = state;
      const after = [JSON.stringify(frontier), witnesses?.map(packWitness).join('.') ?? ''];
      return encodeListCursor(tokens, binding, { epoch: 2, after }, clock(), { profile });
    },
    async read(token: string, individual?: typeof binding) {
      let result = await decodeListCursor(tokens, binding, token, clock(), { profile });
      // A completed facet can also be advanced in the first slot of a combined request.
      if (!result.ok && individual) result = await decodeListCursor(tokens, individual, token, clock(), { profile });
      if (!result.ok || result.epoch !== 2) throw new ProblemError('invalid_request');
      const [frontier, witnesses] = result.after;
      if (typeof frontier !== 'string' || typeof witnesses !== 'string') throw new ProblemError('invalid_request');
      const state = JSON.parse(frontier) as Checkpoint;
      if (witnesses) state.witnesses = witnesses.split('.').map(unpackWitness);
      return state;
    },
  };
}

async function authorizeVisit(reader: DiscoveryReader) {
  const root = await summaries(reader, [reader.subject]);
  const book = root.values.get(reader.subject);
  if (!book || book.id !== reader.subject) throw new ProblemError('not_found');
  const { scope } = reader.query;
  const direct = reader.release.types[book.type]?.properties.includes(chapters);
  const viaVolumes = scope.kind === 'volumes' || (scope.kind === 'hosted' && !direct);
  if (viaVolumes ? !book.types.includes('schema:CreativeWorkSeries') : !direct)
    throw new ProblemError('unsupported_query');
  const exact = 'exactReading' in reader.query ? reader.query.exactReading : undefined;
  const publication = scope.kind === 'hosted' ? await prepareChapterPublication(reader, scope, exact) : undefined;
  if (publication === null) throw new ProblemError('not_found');
  return {
    viaVolumes,
    async verify() {
      await root.verify();
      // The catalogue and chapters can remain unchanged when a new
      // manuscript opening removes the Subject during a search.
      if (publication?.verify && !(await publication.verify())) throw new ProblemError('not_found');
    },
  };
}

function searchPage(matches: Match[], next: string | null): ChapterSearchPage {
  const labels = new Map<string, Choice>();
  for (const { row, options } of matches) {
    const ids = new Set([row.matched.placementKind, ...row.matched.tags, ...row.matched.characters]);
    for (const choices of Object.values(options))
      for (const choice of choices) if (ids.has(choice.id)) labels.set(choice.id, choice);
  }
  return { items: matches.map((x) => x.row), labels: [...labels.values()], next, basis: 'recordedFacts' };
}

export async function searchChapters(
  reader: DiscoveryReader & { query: ChapterQuery },
): Promise<ChapterSearchPage | ChapterPreparing> {
  const { cursor, ...query } = reader.query;
  if (query.exactReading && query.scope.kind !== 'hosted') throw new ProblemError('unsupported_query');
  const limit = query.limit ?? 8;
  const tokens = continuations(reader, 'search', query);
  const state = cursor ? await tokens.read(cursor) : {};
  const { verify, viaVolumes } = await authorizeVisit(reader);
  if (query.through) await confirmCheckpoint(reader, query.through);
  const selected = state.witnesses?.length ? await evaluate(reader, state.witnesses) : [];
  let start = state.start ?? {};
  for (let i = 0; i < preparedWindows; i++) {
    const { points, next } = await sourceWindow(reader, start, viaVolumes);
    const batch = await evaluate(reader, points);
    // An exact lookup is complete on its first verified placement. A sparse
    // miss still needs the native frontier until the directory is exhausted.
    if (query.exactReading && batch.length) {
      await verify();
      return searchPage(batch, null);
    }
    for (const match of batch) {
      if (selected.length === limit) {
        await verify();
        return searchPage(selected, await tokens.write({ start: { ...start, resume: match.point.statement } }));
      }
      selected.push(match);
    }
    if (!next) {
      await verify();
      return searchPage(selected, null);
    }
    start = next;
  }
  await verify();
  return { preparing: true, next: await tokens.write({ start, witnesses: selected.map((item) => item.point) }) };
}

function facetWindow(facet: Facet, after: string, budget: number) {
  // The one extra value proves whether a further, non-empty page exists.
  const size = Math.min(facet.size ?? 8, budget);
  const top = new Map<string, { choice: Choice; point: Locator }>();
  return {
    collect({ options, point }: Match) {
      for (const choice of options[facet.property]) {
        if (choice.id <= after || top.has(choice.id) || !contains(choice.label.value, facet.text)) continue;
        top.set(choice.id, { choice, point });
        if (top.size > size + 1) top.delete([...top.keys()].sort().at(-1)!);
      }
    },
    witnesses() {
      return [...top.values()].map((x) => x.point);
    },
    async finish(tokens: ReturnType<typeof continuations>) {
      const keys = [...top.keys()].sort();
      const items = keys.slice(0, size).map((id) => top.get(id)!.choice);
      const next = keys.length > size ? await tokens.write({ after: [keys[size - 1]!] }) : null;
      return { property: facet.property, items, next };
    },
  };
}

/** Each completed facet has a continuation valid independently of its siblings.
 * A preparing page resumes the whole request through the first facet's cursor. */
export async function chapterFacets(
  reader: DiscoveryReader & { query: ChapterFacetQuery },
): Promise<ChapterFacetPage | ChapterPreparing> {
  const { facets, ...selection } = reader.query;
  if (!facets.length || new Set(facets.map((f) => f.property)).size !== facets.length)
    throw new ProblemError('invalid_request');
  const specs = facets.map(({ cursor: _, ...spec }) => spec);
  const tokens = continuations(reader, 'facets', { ...selection, facets: specs });
  const individual = specs.map((spec) => continuations(reader, 'facets', { ...selection, facets: [spec] }));
  const state = facets[0]?.cursor
    ? await tokens.read(facets[0].cursor, facets.length > 1 ? individual[0]!.binding : undefined)
    : {};
  if (state.start && state.after?.length !== facets.length) throw new ProblemError('invalid_request');
  const after = state.after ?? [''];
  if (!state.start) {
    for (const [i, f] of facets.entries()) {
      if (i === 0) continue;
      const sibling = f.cursor ? await individual[i]!.read(f.cursor) : {};
      if (sibling.start) throw new ProblemError('invalid_request');
      after[i] = sibling.after?.[0] ?? '';
    }
  }
  const { verify, viaVolumes } = await authorizeVisit(reader);
  const windows = facets.map((facet, i) => facetWindow(facet, after[i] ?? '', Math.floor(20 / facets.length)));
  const collect = async (points: Locator[]) => {
    for (const item of await evaluate(reader, points)) for (const window of windows) window.collect(item);
  };
  if (state.witnesses?.length) await collect(state.witnesses);
  let start = state.start ?? {};
  for (let i = 0; i < preparedWindows; i++) {
    const { points, next } = await sourceWindow(reader, start, viaVolumes);
    await collect(points);
    if (!next) {
      await verify();
      return { facets: await Promise.all(windows.map((window, i) => window.finish(individual[i]!))) };
    }
    start = next;
  }
  await verify();
  const unique = new Map(windows.flatMap((w) => w.witnesses()).map((p) => [placementKey(p), p]));
  return { preparing: true, next: await tokens.write({ start, after, witnesses: [...unique.values()] }) };
}
