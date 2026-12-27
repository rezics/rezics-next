import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowUpRightIcon } from 'lucide-react';
import { subjectHref } from '../../subject/subject-href';
import { getLocale } from '../../paraglide/runtime.js';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { ImportAction as Button } from '../../features/import-review/controls';
import { CataloguePageNavigation } from '../../search/catalogue-page-navigation';
import { m } from '../../paraglide/messages.js';
import { dispositionLabel } from './row';
import type { Decisions } from './decisions';
import { GOODREADS_PAGE_SIZE } from './limits';

export function TransferProgress({
  decisions,
  remaining,
  added,
  busy,
  onLocate,
}: {
  decisions: Decisions;
  remaining: number;
  added: number;
  busy: boolean;
  onLocate: (ordinal: number) => void;
}) {
  const [position, setPosition] = useState(1);
  const list = useRef<HTMLOListElement>(null);
  const moveFocus = useRef(false);
  useEffect(() => {
    if (!moveFocus.current) return;
    moveFocus.current = false;
    const first = list.current?.querySelector('button');
    first?.focus({ preventScroll: true });
    first?.scrollIntoView?.({ block: 'center' });
  }, [position]);
  const pages = Math.ceil(decisions.size / GOODREADS_PAGE_SIZE);
  const current = Math.min(position, pages);
  const items = useMemo(() => [...decisions.values()].sort((a, b) => a.ordinal - b.ordinal), [decisions]);
  if (!items.length) return null;
  return (
    <NativeDisclosure label={m.library_goodreads_progress({ remaining, added })}>
      <ol ref={list} className="min-w-0 divide-y">
        {items.slice((current - 1) * GOODREADS_PAGE_SIZE, current * GOODREADS_PAGE_SIZE).map((item) => (
          <li key={item.ordinal} className="flex min-w-0 items-center gap-1">
            <Button
              type="button"
              variant="ghost"
              disabled={busy}
              onClick={() => onLocate(item.ordinal)}
              className="ui-control flex h-auto min-w-0 flex-1 flex-wrap justify-start gap-x-3 gap-y-1 px-2 py-2 text-start text-sm whitespace-normal"
            >
              <span className="tabular-nums text-muted-foreground">
                {m.rwimportjump_position({ position: item.ordinal + 1 })}
              </span>
              <bdi className="min-w-0 flex-1 basis-36 wrap-anywhere">{item.title}</bdi>
              <span className="text-muted-foreground">
                {item.kind === 'reviewed'
                  ? m.library_goodreads_reviewed()
                  : item.kind === 'draft'
                    ? m.library_goodreads_unfinished()
                    : dispositionLabel(item)}
              </span>
            </Button>
            {'edition' in item && (
              <a
                className="ui-control inline-flex shrink-0 items-center justify-center gap-2 rounded-md px-2 text-xs hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring"
                href={subjectHref({ id: item.targetId, label: item.edition.label }, getLocale()).href}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={[
                  m.rwimportjump_position({ position: item.ordinal + 1 }),
                  item.edition.label,
                  item.edition.preview?.text,
                  m.books_catalogue_new_tab(),
                ]
                  .filter(Boolean)
                  .join(' · ')}
              >
                {item.edition.preview && <span className="font-mono">{item.edition.preview.text}</span>}
                <ArrowUpRightIcon aria-hidden className="size-4" />
              </a>
            )}
          </li>
        ))}
      </ol>
      <CataloguePageNavigation
        page={current}
        pages={pages}
        onPageChange={(page) => {
          if (page === current) return;
          moveFocus.current = true;
          setPosition(page);
        }}
        disabled={busy}
        labels={{
          navigation: m.library_goodreads_decisions(),
          previous: m.library_import_previous_page(),
          next: m.library_next_page(),
          page: (number) => m.library_import_numbered_page({ number }),
        }}
      />
    </NativeDisclosure>
  );
}
