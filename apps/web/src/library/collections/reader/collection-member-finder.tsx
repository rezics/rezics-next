import { notePreview } from '../reading-schedule';
import { memberType } from '../collection-resource';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { ListStartIcon } from 'lucide-react';
import { useId, useMemo, useRef, useState } from 'react';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { useRegisterHeaderSearchPreset } from '../../../search/header-search/preset';
import { collectionComparisonFacts, type CollectionComparisonDefinitions } from '../collection-comparison/model';
import type { CollectionReadMember } from './collection-member-details';
import type { CollectionListPresentations } from '../collection-presentation';

type Destination = { position: number; title: string; member: CollectionReadMember };

/** Jump within the rendered page. This never changes the membership, selection or filter. */
export function CollectionMemberFinder({
  items,
  listPresentations,
  comparisonDefinitions,
  target,
  reading = false,
}: {
  items: readonly Destination[];
  listPresentations?: CollectionListPresentations | undefined;
  comparisonDefinitions?: CollectionComparisonDefinitions | undefined;
  reading?: boolean;
  target: (index: number) => HTMLElement | undefined;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const trigger = useRef<HTMLButtonElement>(null);
  const destination = useRef<HTMLElement | undefined>(undefined);
  const id = useId();
  const locale = getLocale();
  const fold = (value: string) => value.normalize().toLocaleLowerCase(locale);
  const needle = fold(query.trim());
  const numbered = /^#\s*(\d+)$/.exec(needle)?.[1];
  const hasNotes = items.some(({ member }) => (member.subject || member.resource) && member.note?.trim());
  const label = hasNotes ? m.rw_collections_query() : m.rw_collections_edit_query();
  const opener = useRef<HTMLElement | null>(null);
  const preset = useMemo(
    () =>
      reading
        ? {
            list: {
              label,
              scopeLabel: m.sort_page(),
              placeholder: hasNotes ? m.rw_collections_jump_note() : m.rw_collections_jump_title(),
              // This is a local jump. Keep the field mounted for Escape and commit no list filter.
              query: '',
              onSubmit(text: string) {
                opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
                destination.current = undefined;
                setQuery(text);
                setOpen(!!text);
              },
            },
          }
        : null,
    [reading, label, hasNotes, locale],
  );
  const header = useRegisterHeaderSearchPreset(preset);
  // Only disclose the current page's released labels and facts. Reuse them while the query changes.
  const rows = useMemo(
    () =>
      open
        ? items.map(({ title, position, member }, index) => {
            const note = member.subject || member.resource ? member.note : null;
            const facts = collectionComparisonFacts(member, listPresentations, comparisonDefinitions, locale);
            const details = [memberType(member)?.label, ...facts.map(({ text }) => text)].filter(
              (value): value is string => !!value,
            );
            return { title, position, index, note: note ? notePreview(note) : null, details };
          })
        : [],
    [open, items, listPresentations, comparisonDefinitions, locale],
  );
  const results = rows.filter(({ title, position, note, details }) =>
    numbered
      ? String(position) === numbered
      : !needle ||
        String(position) === needle ||
        fold(title).includes(needle) ||
        fold(note ?? '').includes(needle) ||
        details.some((value) => fold(value).includes(needle)),
  );
  function jump(index: number) {
    const row = target(index);
    if (!row?.isConnected) return;
    destination.current = row;
    setOpen(false);
  }
  return (
    <>
      {!header && (
        <Button
          ref={trigger}
          type="button"
          size="sm"
          variant="ghost"
          aria-haspopup="dialog"
          aria-expanded={open}
          aria-controls={open ? id : undefined}
          className="ui-control-sm"
          onClick={() => {
            setQuery('');
            destination.current = undefined;
            setOpen(true);
          }}
        >
          <ListStartIcon aria-hidden="true" />
          {m.rw_collections_jump()}
        </Button>
      )}
      <ResponsiveDialog
        id={id}
        open={open}
        onOpenChange={setOpen}
        title={m.rw_collections_jump()}
        description={label}
        closeLabel={m.library_collection_cancel()}
        finalFocus={() =>
          destination.current?.isConnected
            ? false
            : (trigger.current ?? (opener.current?.isConnected ? opener.current : false))
        }
        onOpenChangeComplete={(visible) => {
          const row = destination.current;
          if (!visible && row?.isConnected) {
            // The dialog can restore to the first link inside a negative-tabindex row.
            row.focus({ preventScroll: true });
            row.scrollIntoView?.({ block: 'center' });
          }
        }}
      >
        <Input
          type="search"
          aria-label={label}
          autoComplete="off"
          value={query}
          onChange={(event) => setQuery(event.currentTarget.value)}
          onKeyDown={(event) => {
            if (event.key !== 'Enter' || event.nativeEvent.isComposing || !results[0]) return;
            event.preventDefault();
            const match = results.find(({ position }) => String(position) === needle) ?? results[0];
            jump(match.index);
          }}
        />
        <ul className="mt-2 max-h-[45dvh] min-w-0 divide-y overflow-y-auto overscroll-contain">
          {results.map(({ index, title, position, note, details }) => (
            <li key={position}>
              <Button
                size="sm"
                type="button"
                variant="ghost"
                className="ui-control h-auto w-full items-start justify-start gap-3 py-2 text-start whitespace-normal"
                onClick={() => jump(index)}
              >
                <span className="min-w-7 shrink-0 text-end text-muted-foreground tabular-nums">{position}</span>
                <span className="min-w-0 wrap-anywhere">
                  <bdi>{title}</bdi>
                  {!!details.length && (
                    <span className="block text-sm font-normal text-muted-foreground">
                      {details.filter((value, i) => i < 3 || (needle && fold(value).includes(needle))).join(' · ')}
                    </span>
                  )}
                  {note?.trim() && (
                    <span
                      className={
                        needle && fold(note).includes(needle)
                          ? 'block font-normal'
                          : 'line-clamp-2 font-normal text-muted-foreground'
                      }
                    >
                      {note}
                    </span>
                  )}
                </span>
              </Button>
            </li>
          ))}
        </ul>
        {!results.length && (
          <p role="status" className="py-4 text-sm text-muted-foreground">
            {m.search_no_results()}
          </p>
        )}
      </ResponsiveDialog>
    </>
  );
}
