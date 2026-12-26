// SPDX-License-Identifier: Apache-2.0
import { readNativeSpoilerLevel } from '@rezics/filter';
import type { CompositionDocument, CompositionNode } from './registry.ts';

/** Priority is directional. Only an assertion held by a released source can establish its reason. */
export const relatedWorkProperties = [
  'wdt:P155',
  'wdt:P144',
  'rezics:spinOffOf',
  'rezics:sideStoryOf',
  'rezics:summaryOf',
  'rezics:crossMediaCounterpart',
  'rezics:alternativeVersion',
  'rezics:sameSetting',
  'rezics:sameCharacters',
  'rezics:alternativeSetting',
  'rezics:stylisticallyComparableTo',
  'rezics:bangumiRelatedTo',
] as const;

/** The discovery shelf is public. Higher spoiler levels remain gated in the directed streams. */
export function publicRelatedWorkStatement(statement: {
  rank: string;
  qualifiers: readonly { property: { id: string }; value: { type: string; content?: unknown } }[];
}) {
  return (
    statement.rank !== 'deprecated' &&
    statement.qualifiers.every(
      (q) =>
        q.property.id !== 'rezics:spoilerLevel' ||
        (q.value.type === 'value' && readNativeSpoilerLevel(q.value.content) === '0'),
    )
  );
}

export type RelatedWorkReason = {
  property: string;
  direction: 'in' | 'out';
  holder: string;
  statement: string;
};
type Summary = { id: string; type: string; label: { value: string } | null; creativeWork: boolean };
export type RelatedWork<T extends Summary> = {
  target: string;
  summary: T;
  reason: RelatedWorkReason;
  additional?: RelatedWorkReason[];
};

const independent = new Set([
  'schema:Book',
  'schema:BookSeries',
  'schema:ComicSeries',
  'schema:Movie',
  'schema:TVSeries',
  'schema:VideoGame',
  'wd:Q689445',
  'wd:Q209163',
  'schema:MusicAlbum',
  'rezics:VideoWork',
  'rezics:DocumentWork',
]);
const groups = [
  'out:wdt:P155',
  'in:wdt:P155',
  'out:wdt:P144',
  'out:rezics:summaryOf',
  'out:rezics:spinOffOf',
  'out:rezics:sideStoryOf',
  'in:rezics:spinOffOf',
  'in:rezics:sideStoryOf',
  'in:wdt:P144',
  'in:rezics:summaryOf',
  ...relatedWorkProperties.slice(5),
];
const group = ({ direction, property }: RelatedWorkReason) =>
  groups.includes(direction + ':' + property) ? direction + ':' + property : property;

/** Input is in native order within each declared stream. Resolve identity before diversity and paging. */
export function rankRelatedWorks<T extends Summary>(
  subject: string,
  rows: readonly { summary: T; reason: RelatedWorkReason }[],
  omit?: ReadonlySet<string>,
): RelatedWork<T>[] {
  const works = new Map<string, RelatedWork<T>>();
  const first: RelatedWork<T>[] = [];
  const rest: RelatedWork<T>[] = [];
  for (const bucket of groups) {
    let seen = false;
    for (const { summary, reason } of rows) {
      if (
        group(reason) !== bucket ||
        !summary.creativeWork ||
        !independent.has(summary.type) ||
        !summary.label?.value.trim() ||
        summary.id === subject ||
        omit?.has(summary.id)
      )
        continue;
      const prior = works.get(summary.id);
      if (prior) {
        (prior.additional ??= []).push(reason);
        continue;
      }
      const work = { target: summary.id, summary, reason };
      works.set(summary.id, work);
      (seen ? rest : first).push(work);
      seen = true;
    }
  }
  return [...first, ...rest];
}

/** A Book and other creative works inherit the same template. Only the Book selects this replacement. */
export function projectRelatedWorks(document: CompositionDocument, book: boolean): CompositionDocument {
  const shelf = document.content.find((node) => node.type === 'RelatedWorks');
  if (!shelf) return document;
  const content = document.content.filter((node) => node !== shelf);
  if (!book) return { ...document, content };
  if (!shelf.props.paged) {
    return {
      ...document,
      content: document.content.filter(
        ({ type, props }) =>
          !(
            (type === 'RelationGroups' || type === 'OutgoingRelations') &&
            relatedWorkProperties.some((property) => property === props.property) &&
            !(type === 'OutgoingRelations' && props.property === 'rezics:sideStoryOf')
          ),
      ),
    };
  }
  // The detailed streams retain every occurrence. Keep their established node addresses, including old bookmarks.
  for (const property of relatedWorkProperties) {
    for (const type of ['RelationGroups', 'OutgoingRelations']) {
      if (content.some((node) => node.type === type && node.props.property === property)) continue;
      const id = (type === 'RelationGroups' ? 'in-' : 'out-') + property.replace(':', '-');
      content.push({ type, props: { id, property, limit: 12, paged: true } });
    }
  }
  return { ...document, content: [shelf, ...content] };
}

export function relatedWorkDirectory(document: { content: readonly Pick<CompositionNode, 'type' | 'props'>[] }) {
  const node = document.content[0];
  return node?.type === 'RelatedWorks' && node.props.paged === true ? node.props.id : undefined;
}
