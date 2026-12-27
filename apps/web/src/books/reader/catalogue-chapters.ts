import type { KernelClient } from '@rezics/client';
import { spoilerLevel, type Stmt } from '../../features/pages/shared';
import { parseCanonicalChapterHref } from './address';
import { nativeBookSelection } from './languages';
import { bookPublicationFromNative, bookSelectionFromNative } from './native-mapper';
import type { HostedCatalogueApi } from './native-api';
import { sameSelection } from './source';

type ForwardPage = NonNullable<Awaited<ReturnType<ReturnType<KernelClient['subjects']>['relations']['get']>>['data']>;
type ChapterAssertion = NonNullable<ForwardPage['relations'][number]['statement']>;

export const chapterMembership = 'rezics:chapter';
export const chapterReading = 'rezics:hostedChapter';
export const chapterWindowSize = 24;
export type ChapterPlacement = {
  id: string;
  label: string;
  lang: string | undefined;
  statement: string;
  position: string | undefined;
};
export type ChapterSeek = { position: string; subject?: string | undefined; statement?: string | undefined };
export type ChapterWindow = { items: ChapterPlacement[]; next: string | null };

/** Ordinals distinguish controls that would have the same caption. They
 * are local to this displayed list and never enter an address or a match. */
export function placementOrdinals(
  rows: readonly (Pick<ChapterPlacement, 'label' | 'position' | 'statement'> & { volume?: string | undefined })[],
) {
  const numbers = new Map<string, number>();
  const groups = Map.groupBy(rows, (row) => JSON.stringify([row.volume, row.label, row.position]));
  for (const group of groups.values()) {
    if (group.length > 1) group.forEach((item, i) => numbers.set(item.statement, i + 1));
  }
  return numbers;
}

function placement(
  statement: Stmt | null | undefined,
  summary: { id: string; type: string; label?: { value: string; language: string } | null } | null | undefined,
  target: string,
  spoiler: number,
): ChapterPlacement[] {
  if (
    !summary ||
    !statement ||
    statement.rank === 'deprecated' ||
    statement.property.id !== chapterMembership ||
    statement.property.data_type !== 'wikibase-item' ||
    statement.value.type !== 'value' ||
    statement.value.content !== target ||
    spoilerLevel(statement) > spoiler
  )
    return [];
  const positions = statement.qualifiers.filter((part) => part.property.id === 'schema:position');
  const position =
    positions.length === 1 && positions[0]?.value.type === 'value' ? positions[0].value.content : undefined;
  return [
    {
      id: summary.id,
      label: summary.label?.value ?? '',
      lang: summary.label?.language,
      statement: statement.id,
      position: typeof position === 'string' ? position : undefined,
    },
  ];
}

/** One ordered relation window. Inverse results carry the same assertion as the forward placement. */
export async function chapterWindow(
  client: KernelClient,
  {
    id,
    context,
    locale,
    inverse,
    cursor,
    spoiler,
    seek,
    before,
  }: {
    id: string;
    context: string;
    locale: string;
    inverse: boolean;
    cursor: string | null;
    spoiler: number;
    seek?: ChapterSeek | undefined;
    before?: boolean | undefined;
  },
  signal: AbortSignal,
  inspect?: (row: ChapterPlacement, assertion: ChapterAssertion) => void,
): Promise<ChapterWindow | null> {
  const query = {
    context,
    language: locale,
    property: chapterMembership,
    limit: chapterWindowSize,
    ...(cursor
      ? { cursor }
      : seek
        ? {
            position: seek.position,
            ...(seek.subject && seek.statement
              ? {
                  positionSubject: seek.subject,
                  positionStatement: seek.statement,
                }
              : {}),
          }
        : {}),
    ...(before ? { direction: 'before' as const } : {}),
  };
  const options = { query, fetch: { signal, cache: 'no-store', redirect: 'manual' } as const };
  const subject = client.subjects({ id });
  const result = inverse ? await subject.links.get(options) : await subject.relations.get(options);
  if (result.status !== 200 || !result.data) return null;
  const page = result.data;
  // An inverse list that is still catching up cannot establish a standalone
  // Chapter or a unique parent for a reading. Retry it like hosted discovery.
  if (inverse && !page.freshness?.caught_up) return null;
  if (('links' in page ? page.links : page.relations).length > chapterWindowSize) return null;
  if (page.next !== null && (!page.next || page.next === cursor || page.next.length > 8192)) return null;
  const items =
    'links' in page
      ? page.links.flatMap((row) =>
          row.property === chapterMembership && row.summary?.id === row.subject && row.statement === row.assertion?.id
            ? placement(row.assertion, row.summary, id, spoiler)
            : [],
        )
      : page.relations.flatMap((row) => {
          if (!row.statement || row.summary?.type !== 'schema:Chapter' || row.target !== row.summary.id) return [];
          const placements = placement(row.statement, row.summary, row.summary.id, spoiler);
          if (placements[0]) inspect?.(placements[0], row.statement);
          return placements;
        });
  return { items, next: page.next };
}

/** A statement can cite a historical release. Check its exact selection under current Content disclosure. */
export async function linkedChapterTitle(api: HostedCatalogueApi, href: string): Promise<string | null> {
  const chapter = parseCanonicalChapterHref(href);
  if (!chapter) return null;
  const {
    input: { catalogueId },
    release,
    selection,
  } = chapter;
  const result = await api.metadata(catalogueId, selection.occurrenceId, {
    kind: 'publication',
    revisionId: release,
    ...nativeBookSelection(selection),
  });
  if (result.state !== 'ready') return null;
  const publication = bookPublicationFromNative(result.value);
  const row = result.value.occurrence;
  return publication?.id === catalogueId &&
    publication.releaseRevisionId === release &&
    row.availability === 'available' &&
    row.kind === 'chapter' &&
    sameSelection(selection, bookSelectionFromNative(row, catalogueId))
    ? row.title
    : null;
}
