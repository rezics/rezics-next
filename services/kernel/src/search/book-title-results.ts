import type { FilterRelease } from '@rezics/filter';
import type { SearchText } from '@rezics/search-text';
import { routeOf } from '../route/route.ts';
import { hasPublicBookSearchShape } from './request.ts';
import type { SearchFilterDocument } from './service-contract.ts';
import { releaseWorkLink } from './release-search-grouping.ts';
import { subjectPartition, type IndexedSubject, type RelationFacetMatch, type SubjectSource } from './source.ts';
import type { TextNode } from './text.ts';

/** Only ordinary literal searches and the literary family group independently matching Works. */
export function bookTitleQuery(
  text: SearchText | undefined,
  sort: string,
  filter: SearchFilterDocument | undefined,
): TextNode | undefined {
  if (sort !== 'relevance' || typeof text !== 'string' || !text.trim()) return;
  const literal = text.trim();
  // Preserve full ISBN spellings, including hyphens and an ISBN-10 check letter. Short numeric titles stay text.
  if (
    /^(?:https?:\/\/|(?:urn:)?isbn\b)/iu.test(literal) ||
    /^(?:\d{9}[\dX]|97[89]\d{10})$/iu.test(literal.replace(/[\s-]/gu, ''))
  )
    return;
  if (filter !== undefined) {
    if (!hasPublicBookSearchShape({ filter }) || !('type' in filter)) return;
    if (!filter.type.in.includes('schema:Book') || !filter.type.in.includes('bf:Instance')) return;
  }
  // A phrase must occur inside one current name. Conjunctive search_text can span several values.
  return { kind: 'phrase', value: literal };
}

type TitleSource = Pick<SubjectSource, 'readCompleteWorkLinks'>;

async function editionParents(source: TitleSource, ids: readonly string[]) {
  const parents = new Map<string, string>();
  if (!source.readCompleteWorkLinks) return parents;
  const homes = new Map<number, string[]>();
  for (const id of ids) {
    const home = subjectPartition(id);
    const group = homes.get(home) ?? [];
    group.push(id);
    homes.set(home, group);
  }
  // The complete reader admits at most 20 distinct releases per home. Bound concurrent home reads too.
  const batches = [...homes].flatMap(([home, group]) => {
    const parts = [];
    for (let i = 0; i < group.length; i += 20) parts.push({ home, ids: group.slice(i, i + 20) });
    return parts;
  });
  const read = source.readCompleteWorkLinks.bind(source);
  for (let i = 0; i < batches.length; i += 4) {
    await Promise.all(
      batches.slice(i, i + 4).map(async ({ home, ids }) => {
        const links = await read(home, ids);
        for (const id of ids) {
          const evidence = links.get(id);
          if (!evidence?.complete) continue;
          const link = releaseWorkLink(evidence.complete, evidence.values);
          if (link.kind === 'linked' && link.work !== id && routeOf(link.work) !== null) parents.set(id, link.work);
        }
      }),
    );
  }
  return parents;
}

/** Inputs are already admitted by the current reader. A parent outside the raw window must have its own
 * nomination on the same observation and pass the same disclosure. Never insert or rerank that nomination.
 */
export async function groupedBookEditions<Candidate>(options: {
  release: FilterRelease;
  source: TitleSource;
  subjects: ReadonlyMap<Candidate, IndexedSubject>;
  title: TextNode;
  match: (subject: IndexedSubject, query: TextNode) => Promise<RelationFacetMatch>;
  trackParent?: (id: string) => void;
  more?: (ids: readonly string[]) => Promise<ReadonlyMap<Candidate, IndexedSubject>>;
  recheck: (candidates: readonly Candidate[]) => Promise<ReadonlyMap<Candidate, IndexedSubject>>;
  closing: (() => Promise<boolean>)[];
}): Promise<Map<string, string>> {
  const { release, source, subjects, title, match, recheck, closing } = options;
  const is = (type: string, base: string) => type === base || release.types[type]?.bases?.includes(base);
  const visible = (subject: IndexedSubject) => subject.visibility === 'visible' && subject.redirect === null;
  const editions = new Set<string>();
  const works = new Map<string, IndexedSubject>();
  function admit(subject: IndexedSubject) {
    if (!visible(subject)) return;
    if (is(subject.type, 'bf:Instance')) editions.add(subject.id);
    else if (is(subject.type, 'schema:Book')) works.set(subject.id, subject);
  }
  for (const subject of subjects.values()) admit(subject);
  const parents = await editionParents(source, [...editions]);
  if (!parents.size) return parents;
  const targets = new Set(parents.values());
  for (const id of targets) options.trackParent?.(id);
  const missing = [...targets].filter((id) => !works.has(id));
  const more = missing.length && options.more ? await options.more(missing) : undefined;
  if (more) for (const subject of more.values()) if (targets.has(subject.id)) admit(subject);
  const matching = new Set<string>();
  for (const id of targets) {
    const work = works.get(id);
    if (work && (await match({ ...work, descriptions: [] }, title)) === true) matching.add(id);
  }
  for (const [id, parent] of parents) if (!matching.has(parent)) parents.delete(id);
  if (parents.size) {
    // Recheck all supporting nominations after presentation. They need not be in the returned page.
    const supporting = [...subjects, ...(more ?? [])].filter(
      ([, subject]) => parents.has(subject.id) || matching.has(subject.id),
    );
    closing.push(async () => {
      for (let i = 0; i < supporting.length; i += 200) {
        const batch = supporting.slice(i, i + 200);
        const current = await recheck(batch.map(([candidate]) => candidate));
        for (const [candidate, original] of batch) {
          const subject = current.get(candidate);
          if (
            !subject ||
            !visible(subject) ||
            subject.id !== original.id ||
            subject.type !== original.type ||
            subject.securityRevision !== original.securityRevision
          )
            return false;
          if (matching.has(subject.id) && (await match({ ...subject, descriptions: [] }, title)) !== true) return false;
        }
      }
      const links = await editionParents(source, [...parents.keys()]);
      for (const [id, parent] of parents) if (links.get(id) !== parent) return false;
      return true;
    });
  }
  return parents;
}
