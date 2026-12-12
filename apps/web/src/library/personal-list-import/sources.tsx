import { ListRow, ListRowLink } from '@rezics/ui/list-row';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { ChevronRightIcon } from 'lucide-react';
import { createContext, type ReactNode } from 'react';
import { m } from '../../paraglide/messages.js';
import { localizeHref } from '../../paraglide/runtime.js';

const sources = [
  { id: 'goodreads', name: 'Goodreads', format: 'CSV' },
  { id: 'anilist', name: 'AniList', format: 'JSON' },
  { id: 'bangumi', name: 'Bangumi', format: 'JSON' },
  { id: 'mal', name: 'MyAnimeList', format: 'XML' },
  { id: 'vndb', name: 'VNDB', format: 'XML' },
] as const;

export type ImportSource = (typeof sources)[number]['id'];
export const ImportSourceContext = createContext<ReactNode>(null);

export function ImportSourceChoices({
  current,
  admitted,
}: {
  current: ImportSource;
  admitted: Record<ImportSource, boolean>;
}) {
  const alternatives = sources.filter(({ id }) => id !== current && admitted[id]);
  if (!alternatives.length) return null;
  return (
    <NativeDisclosure label={m.rw_portability_change_source()} className="min-w-0">
      <nav aria-label={m.rw_portability_change_source()}>
        <ul className="grid min-w-0 gap-x-6 sm:grid-cols-2">
          {alternatives.map(({ id, name, format }) => (
            <ListRow key={id} className="flex min-h-11 min-w-0 items-center gap-3 px-2">
              <span aria-hidden className="flex-1 font-medium">
                {name}
              </span>
              <span aria-hidden className="text-xs text-muted-foreground">
                {format}
              </span>
              <ChevronRightIcon className="size-4 text-muted-foreground" aria-hidden />
              <ListRowLink href={localizeHref(`/library/import-${id}`)}>
                {name} · {format}
              </ListRowLink>
            </ListRow>
          ))}
        </ul>
      </nav>
    </NativeDisclosure>
  );
}
