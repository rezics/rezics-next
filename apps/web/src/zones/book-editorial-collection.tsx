import type { ZoneLanguage } from '@rezics/composition';
import { Button } from '@rezics/ui/shadcn/button';
import { useEffect, useRef, useState } from 'react';
import { m } from '../paraglide/messages.js';
import {
  continuePublicCollectionDirectory,
  parsePublicCollectionDirectoryAddress,
  type PublicCollectionDirectoryAddress,
} from '../search/contracts/collection-directory';
import type { PublicCollectionDiscoveryState } from '../search/public-collection-directory/read';
import { readPublicCollectionDiscovery } from '../search/public-collection-directory/server';

type Props = {
  locale: ZoneLanguage;
  workId: string | undefined;
  collectionId: string | undefined;
  disabled: boolean;
  onSelect: (collectionId: string | null) => void;
};

const books = { presentationKind: 'schema:Book' };

export function BookEditorialCollection(props: Props) {
  return <CollectionPicker key={JSON.stringify([props.locale, props.workId, props.disabled])} {...props} />;
}

function CollectionPicker({ locale, workId, collectionId, disabled, onSelect }: Props) {
  const options = { locale };
  const scoped = parsePublicCollectionDirectoryAddress({ ...books, subject: workId });
  const request = useRef<AbortController | null>(null);
  const [page, setPage] = useState<{
    address: PublicCollectionDirectoryAddress;
    result: PublicCollectionDiscoveryState;
    signal: AbortSignal;
  }>();

  useEffect(() => () => request.current?.abort(), []);

  function close() {
    request.current?.abort();
    request.current = null;
    setPage(undefined);
  }

  async function load(address: PublicCollectionDirectoryAddress) {
    if (disabled) return;
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    const { signal } = controller;
    setPage({ address, signal, result: { status: 'loading' } });
    try {
      const result = await readPublicCollectionDiscovery({ data: { locale, ...address }, signal });
      if (!signal.aborted) setPage({ address, signal, result });
    } catch {
      if (!signal.aborted) setPage({ address, signal, result: { status: 'unavailable' } });
    }
  }

  function browse(label: string, address: PublicCollectionDirectoryAddress) {
    return (
      <Button type="button" variant="outline" size="sm" onClick={() => void load(address)}>
        {label}
      </Button>
    );
  }

  function directory({ address, result, signal }: NonNullable<typeof page>) {
    if (result.status === 'loading') return <p role="status">{m.collection_discovery_loading({}, options)}</p>;
    const first =
      address.cursor && browse(m.collection_discovery_first({}, options), continuePublicCollectionDirectory(address));
    if (result.status !== 'ready') {
      return (
        <>
          <p role="status">{m.bd_collection_unavailable({}, options)}</p>
          <div className="flex flex-wrap gap-1">
            {first}
            {browse(m.collection_discovery_retry({}, options), address)}
          </div>
        </>
      );
    }
    return (
      <>
        {result.collections.length ? (
          <ul className="max-h-72 divide-y overflow-y-auto">
            {result.collections.map((collection) => {
              const selected = collection.id === collectionId;
              return (
                <li key={collection.id} className="py-1">
                  <Button
                    type="button"
                    variant="ghost"
                    className="h-auto w-full flex-wrap justify-between whitespace-normal text-start"
                    disabled={disabled || selected}
                    onClick={() => {
                      if (disabled || selected || signal.aborted) return;
                      close();
                      onSelect(collection.id);
                    }}
                  >
                    <span className="min-w-0 flex-1 wrap-anywhere">
                      <bdi lang={collection.titleLanguage}>
                        {collection.title || m.subject_value_unlabelled({}, options)}
                      </bdi>
                      <code className="block text-xs text-muted-foreground">{collection.id}</code>
                    </span>
                    {selected ? m.bd_collection_selected({}, options) : m.bd_collection_use({}, options)}
                  </Button>
                </li>
              );
            })}
          </ul>
        ) : (
          <p role="status">
            {result.next
              ? m.collection_discovery_page_empty({}, options)
              : m.collection_discovery_filtered_empty({}, options)}
          </p>
        )}
        <div className="flex flex-wrap gap-1">
          {first}
          {result.next &&
            browse(m.bd_collection_next({}, options), continuePublicCollectionDirectory(address, result.next))}
        </div>
      </>
    );
  }

  const filtered = !!page?.address.subject;
  return (
    <div className="min-w-0 space-y-2">
      <div className="flex flex-wrap gap-1">
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-auto min-h-8 max-w-full whitespace-normal"
          disabled={disabled}
          aria-expanded={!!page}
          onClick={() => (page ? close() : void load(books))}
        >
          {page ? m.bd_collection_close({}, options) : m.bd_collection_browse({}, options)}
        </Button>
        {page && scoped.state === 'ready' && scoped.address.subject && (
          <Button
            type="button"
            variant={filtered ? 'default' : 'outline'}
            size="sm"
            className="h-auto min-h-8 max-w-full whitespace-normal"
            aria-pressed={filtered}
            onClick={() => void load(filtered ? books : scoped.address)}
          >
            {m.bd_collection_work({}, options)}
          </Button>
        )}
      </div>
      {page && directory(page)}
    </div>
  );
}
