import { Button } from '@rezics/ui/shadcn/button';
import { Popover, PopoverContent, PopoverDescription, PopoverTitle, PopoverTrigger } from '@rezics/ui/shadcn/popover';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { History } from 'lucide-react';
import { useState } from 'react';
import { m } from '../paraglide/messages.js';
import type { Locale } from '../paraglide/runtime.js';
import { sameHostedTarget } from './hosted-contract';
import type { ManuscriptItem } from './manuscript-contract';
import { referenceCopy } from './manuscript-reference-copy';
import type { VersionNavigation } from './version-navigation';

export type Place = {
  query: string;
  offset: number;
  position: number;
  count: number;
  anchor: number | undefined;
};
export type Consultation = { id: string; item: ManuscriptItem; place: Place | undefined };
export type RecentReference = Consultation & { chapters: VersionNavigation; filter: string };

// Stepping through many matches updates this consultation. A new visit to the same
// revision can keep a different occurrence, but the same destination only needs one row.
export function rememberReference(previous: RecentReference[], next: RecentReference) {
  const others = previous.filter(
    (row) =>
      row.id !== next.id &&
      (!sameHostedTarget(row.item, next.item) ||
        row.place?.query !== next.place?.query ||
        row.place?.offset !== next.place?.offset),
  );
  return [next, ...others.slice(0, 5)];
}

export function RecentReferences({
  entries,
  locale,
  choose,
}: {
  entries: RecentReference[];
  locale: Locale;
  choose: (row: RecentReference) => void;
}) {
  const [open, setOpen] = useState(false);
  const copy = referenceCopy[locale];
  const options = { locale };
  const documents = entries.map(({ item }) => item.documentId);
  const revisions = entries.map(({ item }) => item.revisionId);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger render={<Button type="button" variant="ghost" size="sm" className="ui-control-sm gap-1.5" />}>
        <History aria-hidden />
        {copy.recent}
      </PopoverTrigger>
      <PopoverContent
        className="max-h-[var(--available-height)] w-88 max-w-[calc(100vw-2rem)] gap-2 overflow-y-auto overscroll-contain"
        onKeyDown={(event) => {
          if (event.key === 'Escape') event.stopPropagation();
        }}
      >
        <PopoverTitle>{copy.recent}</PopoverTitle>
        <PopoverDescription>{copy.returnTo}</PopoverDescription>
        <ol className="-mx-2 divide-y">
          {entries.map((row) => {
            const { item, place } = row;
            return (
              <li key={row.id}>
                <Button
                  type="button"
                  variant="ghost"
                  className="h-auto w-full flex-col items-stretch gap-1 rounded-lg px-2 py-2 text-start whitespace-normal wrap-anywhere"
                  onClick={() => {
                    setOpen(false);
                    choose(row);
                  }}
                >
                  <bdi className="font-semibold text-base">{item.title}</bdi>
                  {place && (
                    <span className="flex flex-wrap items-baseline gap-x-2">
                      <bdi>{place.query}</bdi>
                      <span className="font-normal">
                        {m.reader_find_position({ position: place.position, count: place.count }, options)}
                      </span>
                    </span>
                  )}
                  <time className="font-normal text-muted-foreground" dateTime={item.updatedAt}>
                    {new Date(item.updatedAt).toLocaleString(locale)}
                  </time>
                  <span className="flex flex-wrap gap-x-3 text-xs font-normal text-muted-foreground">
                    <span>
                      {m.knowledge_private_document_id({}, options)}{' '}
                      <bdi className="font-mono">{shortenIdentifier(item.documentId, documents)}</bdi>
                    </span>
                    <span>
                      {m.studio_revision_id({}, options)}{' '}
                      <bdi className="font-mono">{shortenIdentifier(item.revisionId, revisions)}</bdi>
                    </span>
                  </span>
                </Button>
              </li>
            );
          })}
        </ol>
      </PopoverContent>
    </Popover>
  );
}
