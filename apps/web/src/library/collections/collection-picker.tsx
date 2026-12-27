import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { ResourcePicker, type ResourceChoice, type ResourcePickerProps, type PickerSource } from '../../resource-picker';
import { siteLink } from '../../threads/post-link';
import { dynamicCollectionTitle } from './reader/dynamic-collection';

type Collection = { id: string; title: string; detail: string | null };
export type CollectionChoice = ResourceChoice<Collection>;
type Page = { collections: Collection[]; next: string | null };
export type CollectionPickerSource = PickerSource<Collection, Page, string>;

export function collectionFromLink(input: string, origin: string) {
  const link = siteLink(input, origin);
  const address = link?.parts;
  const value = address
    ? address[0] === 'collections' && address.length === 2
      ? address[1]
      : undefined
    : input.trim();
  return value && /^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/i.test(value) ? value.toLowerCase() : null;
}

export const nativeCollections: CollectionPickerSource = {
  async page(viewer, cursor, signal) {
    const locale = getLocale();
    if (viewer === null) {
      const { readPublicCollectionDiscovery } = await import('../../search/public-collection-directory');
      const result = await readPublicCollectionDiscovery({ data: { locale, ...(cursor ? { cursor } : {}) }, signal });
      if (result.status !== 'ready') throw new Error('Collection directory unavailable');
      return {
        collections: result.collections.map(({ id, title, card }) => ({
          id,
          title,
          detail: card?.curator.state === 'available' ? (card.curator.destination?.slice(1) ?? null) : null,
        })),
        next: result.next,
      };
    }
    const { readMineCollectionsViewerPage } = await import('./directory/mine-collections-route');
    const { sessionSubject, page } = await readMineCollectionsViewerPage({
      data: { layout: 'rows', ...(cursor ? { cursor } : {}) },
      signal,
    });
    if (sessionSubject !== viewer || !page.signedIn || page.state !== 'loaded')
      throw new Error('Collection reader unavailable');
    return {
      collections: page.collections.map((row) => ({
        id: row.id,
        title: dynamicCollectionTitle(row, locale),
        detail: row.description || null,
      })),
      next: page.next,
    };
  },
  async find(viewer, id, signal) {
    const { readCollectionChoice } = await import('./collection-choice');
    return readCollectionChoice({ data: { id, viewer, locale: getLocale() }, signal });
  },
};

type Props = ResourcePickerProps<Collection> & { source?: CollectionPickerSource | undefined };
export function CollectionPicker({ source = nativeCollections, ...props }: Props) {
  const mine = props.viewer !== null;
  return (
    <ResourcePicker
      {...props}
      source={source}
      items={(page) => page.collections}
      reference={(row) => row}
      parse={collectionFromLink}
      messages={{
        fallback: m.library_following_kind_collection(),
        change: m.catalogue_terms_action(),
        choose: m.feeds_choose_collection(),
        clear: m.collection_workbench_clear_selection(),
        input: m.board_preview_collection(),
        invalid: m.collection_picker_invalid(),
        unavailable: m.collection_picker_unavailable(),
        loading: m.library_collection_move_loading(),
        failed: mine ? m.library_collections_unavailable() : m.collection_discovery_unavailable(),
        retry: m.collection_discovery_retry(),
        directory: mine ? m.library_collections_heading() : m.collection_discovery_heading(),
        emptyPage: m.collection_discovery_page_empty(),
        empty: mine ? m.library_collections_empty() : m.collection_discovery_empty(),
        previous: m.collection_discovery_previous(),
        more: m.collection_discovery_next(),
        looking: m.candidate_loading(),
        lookup: m.collection_picker_find(),
        confirm: m.collection_picker_use(),
      }}
    />
  );
}
