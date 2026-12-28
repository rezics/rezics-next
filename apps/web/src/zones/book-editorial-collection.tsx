import type { ZoneLanguage } from '@rezics/composition';
import { Button } from '@rezics/ui/shadcn/button';
import { useEffect, useMemo, useState } from 'react';
import {
  CollectionPicker,
  nativeCollections,
  type CollectionChoice,
  type CollectionPickerSource,
} from '../library/collections/collection-picker';
import { m } from '../paraglide/messages.js';
import { parsePublicCollectionDirectoryAddress } from '../search/contracts/collection-directory';
import { readPublicCollectionDiscovery } from '../search/public-collection-directory/server';
import { isZoneSubjectId } from './destinations';

type Props = {
  locale: ZoneLanguage;
  workId: string | undefined;
  collectionId: string | undefined;
  disabled: boolean;
  onSelect: (collectionId: string | null) => void;
};

const books = { presentationKind: 'schema:Book' };

export function BookEditorialCollection(props: Props) {
  return <PublicBookCollection key={JSON.stringify([props.locale, props.workId, props.disabled])} {...props} />;
}

function PublicBookCollection({ locale, workId, collectionId, disabled, onSelect }: Props) {
  const [choice, setChoice] = useState<CollectionChoice | null>(null);
  const [filtered, setFiltered] = useState(false);
  const address = parsePublicCollectionDirectoryAddress({ ...books, subject: workId });
  const subject = address.state === 'ready' ? address.address.subject : undefined;
  const scoped = filtered ? subject : undefined;
  const source = useMemo<CollectionPickerSource>(
    () => ({
      async page(_viewer, cursor, signal) {
        const result = await readPublicCollectionDiscovery({
          data: { locale, ...books, ...(cursor ? { cursor } : {}), ...(scoped ? { subject: scoped } : {}) },
          signal,
        });
        if (result.status !== 'ready') throw new Error('Public book directory unavailable');
        return {
          collections: result.collections.map(({ id, title, card }) => ({
            id,
            title,
            detail: card?.curator.state === 'available' ? (card.curator.destination?.slice(1) ?? null) : null,
          })),
          next: result.next,
        };
      },
      find: nativeCollections.find,
    }),
    [locale, scoped],
  );
  useEffect(() => {
    if (!collectionId || !isZoneSubjectId(collectionId) || choice?.id === collectionId) return;
    const controller = new AbortController();
    void nativeCollections.find(null, collectionId, controller.signal).then(
      (row) => {
        if (!controller.signal.aborted && row?.id === collectionId) setChoice({ ...row, viewer: null });
      },
      () => {
        /* Preserve the exact saved reference when a public title cannot be obtained. */
      },
    );
    return () => controller.abort();
  }, [collectionId, choice?.id]);
  const selected = collectionId
    ? choice?.id === collectionId
      ? choice
      : { id: collectionId, title: '', detail: null, viewer: null }
    : null;
  return (
    <div className="min-w-0 space-y-2">
      <CollectionPicker
        directoryControls={
          subject && (
            <Button
              type="button"
              size="sm"
              variant={filtered ? 'default' : 'outline'}
              className="ui-control-sm"
              aria-pressed={filtered}
              onClick={() => setFiltered(!filtered)}
            >
              {m.bd_collection_work({}, { locale })}
            </Button>
          )
        }
        label={m.bd_collection_browse({}, { locale })}
        source={source}
        directoryKey={scoped}
        viewer={null}
        value={selected}
        disabled={disabled}
        onEditingChange={(editing) => {
          if (!editing) setFiltered(false);
        }}
        onValueChange={(item) => {
          setChoice(item);
          onSelect(item?.id ?? null);
        }}
      />
    </div>
  );
}
