import { Cover } from '@rezics/ui/cover';
import { LibraryRailItem } from '@rezics/ui/library-rail';
import { dismissMenuForNavigation } from '@rezics/ui/menu';
import { m } from '../../../paraglide/messages.js';
import { shelfCover } from '../shelf-cover';
import type { ShelfRow } from '../shelf-rows';
import { displayLibraryTitle } from '../../title';
import { recordEdition } from './edition';

export function ShelfSourceList({
  rows,
  current,
  choose,
  locale,
  peers,
}: {
  rows: readonly ShelfRow[];
  current: ShelfRow;
  choose: (index: number) => void;
  locale: string;
  peers: ReadonlyMap<string, readonly string[]>;
}) {
  return (
    <section className="mt-3 space-y-0.5 border-t pt-2">
      <h3 className="flex items-center justify-between gap-2 px-2 py-1.5 text-xs font-semibold text-muted-foreground">
        {m.library_workspace_current()}
        <span className="font-normal tabular-nums">{rows.length}</span>
      </h3>
      {rows.map(({ entry }, index) => {
        const title = entry.subject ? displayLibraryTitle(entry.subject.label, locale) : null;
        const edition = recordEdition(entry, locale, peers.get(entry.subjectId));
        const cover = shelfCover(entry.subject);
        const selected = current.entry.subjectId === entry.subjectId;
        return (
          <LibraryRailItem
            key={entry.subjectId}
            current={selected}
            thumbnail={
              <Cover {...cover} inline decorative size="fill" cover={cover.cover?.withheld ? null : cover.cover} />
            }
            label={
              <bdi className="line-clamp-2" lang={title?.lang}>
                {edition?.name ?? title?.text ?? m.library_subject_unavailable()}
              </bdi>
            }
            render={(content) => (
              <button
                type="button"
                aria-current={selected ? 'true' : undefined}
                data-menu-navigation-selection=""
                onClick={(event) => {
                  choose(index);
                  dismissMenuForNavigation(event.currentTarget);
                }}
              >
                {content}
              </button>
            )}
          />
        );
      })}
    </section>
  );
}
