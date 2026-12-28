import { COLLECTION_TYPE, type CollectionCapability } from '@rezics/definitions';
import type { KernelClient } from '@rezics/client';
import { pickText } from '@rezics/composition';
import type { Release } from '../../subject/definitions';
import { getLocale } from '../../paraglide/runtime.js';
import { m } from '../../paraglide/messages.js';
import {
  defaultCoverRatio,
  listPresentationRatio,
  parseCoverRatio,
  parseListPresentation,
  type CoverRatio,
  type ListPresentation,
} from '@rezics/ui/cover';
import type { LibrarySubject } from '../subject-summary';

/** The member's own configuration wins; absent or retired Types share the portrait default. */
export function collectionMemberRatio(
  subject: Pick<LibrarySubject, 'type'> | null,
  typeRatios: Readonly<Record<string, string>> = {},
  presentations: CollectionListPresentations = {},
): CoverRatio {
  if (!subject) return defaultCoverRatio;
  const presentation = parseListPresentation(presentations[subject.type]);
  return presentation
    ? listPresentationRatio(presentation)
    : (parseCoverRatio(typeRatios[subject.type] ?? '') ?? defaultCoverRatio);
}

/** Reorder only loaded occurrences. A later page cannot claim the Collection's first position. */
export function reorderCollectionMembers<Member extends { id: string }>(
  members: readonly Member[],
  memberId: string,
  after: string | null,
  firstPage: boolean,
): Member[] {
  if (after === memberId || (!firstPage && (after === null || memberId === members[0]?.id))) return [...members];
  const moved = members.find((member) => member.id === memberId);
  if (!moved) return [...members];
  const remaining = members.filter((member) => member.id !== memberId);
  const position = after === null ? 0 : remaining.findIndex((member) => member.id === after) + 1;
  if (after !== null && position === 0) return [...members];
  return [...remaining.slice(0, position), moved, ...remaining.slice(position)];
}

type NativeCollection = NonNullable<
  Awaited<ReturnType<ReturnType<KernelClient['collections']>['get']>>['data']
>['collection'];
export type CollectionPresentationData = Partial<
  Pick<NativeCollection, 'presentationKind' | 'presentationKindSource' | 'cover' | 'coverSource'>
> & { type?: typeof COLLECTION_TYPE; subjectOwner?: 'library'; capabilities?: CollectionCapability[] };
export type CollectionTypeOption = { id: string; label: string };
export type CollectionListPresentations = Readonly<Record<string, ListPresentation>>;
export type CollectionLayout = 'grid' | 'list';

/** Keep supported filters and the selected layout intact across a native page continuation. */
export function collectionPageAddress(
  locale: string,
  id: string,
  cursor: string | undefined,
  search: Record<string, string | string[]> = {},
  layout: CollectionLayout = 'list',
  defaultGrid = false,
): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(search)) {
    if (key !== 'type' && !/^[frl]\.[a-zA-Z0-9:_.-]{1,128}$/.test(key)) continue;
    for (const item of Array.isArray(value) ? value : [value]) params.append(key, item);
  }
  if (layout === 'grid' || defaultGrid) params.set('layout', layout);
  if (cursor) params.set('cursor', cursor);
  const query = params.toString();
  return `/${locale}/collections/${encodeURIComponent(id)}${query ? `?${query}` : ''}`;
}

/** Copy only public presentation, never configured media identity or private editor data. */
export function collectionPresentationOf(collection: CollectionPresentationData): CollectionPresentationData {
  const explicit = collection.presentationKindSource === 'owner';
  return {
    ...(collection.type === COLLECTION_TYPE ? { type: collection.type } : {}),
    ...(collection.subjectOwner === 'library' ? { subjectOwner: collection.subjectOwner } : {}),
    ...(collection.capabilities ? { capabilities: collection.capabilities } : {}),
    presentationKind: explicit ? (collection.presentationKind ?? null) : null,
    presentationKindSource: explicit ? 'owner' : 'mixed',
    ...(collection.coverSource === undefined ? {} : { coverSource: collection.coverSource }),
    ...(collection.cover ? { cover: collection.cover } : {}),
  };
}

export function collectionTypeLabel(release: Release | null, kind: string | null | undefined, locale: string) {
  const labels = kind && release?.types[kind]?.labels;
  return labels ? pickText(labels, locale).text : undefined;
}

export function readCollectionTypeOptions(release: Release): CollectionTypeOption[] {
  return Object.entries(release.types)
    .filter(([id]) => id !== COLLECTION_TYPE)
    .map(([id]) => ({
      id,
      label: collectionTypeLabel(release, id, getLocale()) || m.collection_choice_type_unavailable(),
    }))
    .sort((a, b) => a.label.localeCompare(b.label));
}
