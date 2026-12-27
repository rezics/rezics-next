import { useId, useLayoutEffect, useRef, useState } from 'react';
import { ArrowUpRightIcon } from 'lucide-react';
import { parseFilter, type FilterDocument } from '@rezics/filter';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../../../../paraglide/messages.js';
import { getLocale } from '../../../../paraglide/runtime.js';
import { subjectHref } from '../../../../subject/subject-href';
import { displayLibraryTitle, LibraryTitle } from '../../../title';
import { rowRatio, SubjectCover } from '../../../subject-row';
import type { LibraryMatchPage, LibraryMatchRequest } from '../../../library-match-page';

export type ReadRulePreview = (request: LibraryMatchRequest) => Promise<LibraryMatchPage>;
type Mode = 'matches' | 'added' | 'removed';
type Address = { mode: Mode; cursor?: string; collectionId?: string };
const start: Address = { mode: 'matches' };

// Ask for the difference itself. Subtracting two pages of results would misclassify unseen works.
function criteria(mode: Mode, draft: FilterDocument, loaded: FilterDocument | undefined) {
  if (mode === 'matches' || !loaded) return parseFilter(draft);
  const [include, exclude] = mode === 'added' ? [draft, loaded] : [loaded, draft];
  return parseFilter({ and: [include, { not: exclude }] });
}

export function CollectionRulePreview({
  read,
  draft,
  loaded,
  differentRelease,
}: {
  read: ReadRulePreview;
  draft: FilterDocument;
  loaded: FilterDocument | undefined;
  differentRelease: boolean;
}) {
  const trigger = useRef<HTMLButtonElement>(null);
  const id = useId();
  const [open, setOpen] = useState(false);
  const compare = loaded && !differentRelease;
  return (
    <>
      <Button
        ref={trigger}
        type="button"
        variant="outline"
        className="ui-control"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => setOpen(true)}
      >
        {m.library_rule_preview()}
      </Button>
      <ResponsiveDialog
        id={id}
        title={m.library_rule_preview_title()}
        open={open}
        onOpenChange={setOpen}
        closeLabel={m.library_destination_close()}
        finalFocus={() => trigger.current ?? false}
        description={
          differentRelease
            ? m.library_rule_preview_changed()
            : compare
              ? m.library_rule_preview_compare()
              : m.library_rule_preview_private()
        }
      >
        {open && <PreviewPages read={read} draft={draft} loaded={compare ? loaded : undefined} />}
      </ResponsiveDialog>
    </>
  );
}

function PreviewPages({
  read,
  draft,
  loaded,
}: {
  read: ReadRulePreview;
  draft: FilterDocument;
  loaded: FilterDocument | undefined;
}) {
  const [address, setAddress] = useState(start);
  const [previous, setPrevious] = useState<Address[]>([]);
  const [page, setPage] = useState<LibraryMatchPage | null>(null);
  const [attempt, setAttempt] = useState(0);
  const top = useRef<HTMLDivElement>(null);
  const loader = useRef(read);
  loader.current = read;
  const mode = address.mode;
  const labels = {
    matches: m.library_rule_preview_matches(),
    added: m.library_rule_preview_add(),
    removed: m.library_rule_preview_remove(),
  };
  useLayoutEffect(() => {
    let current = true;
    const { mode, ...position } = address;
    async function load() {
      let filter: FilterDocument;
      try {
        filter = criteria(mode, draft, loaded);
      } catch {
        setPage({ state: 'unsupported' });
        return;
      }
      try {
        const result = await loader.current({ filter, ...position });
        if (!current) return;
        if (result.state === 'ready' && result.reset) setPrevious([]);
        setPage(result);
      } catch {
        if (current) setPage({ state: 'unavailable' });
      }
    }
    void load();
    return () => {
      current = false;
    };
  }, [address, attempt, draft, loaded]);
  function changePage(next: Address, history: Address[]) {
    setPage(null);
    setPrevious(history);
    setAddress(next);
    top.current?.focus({ preventScroll: true });
    top.current?.scrollTo(0, 0);
  }
  const ready = page?.state === 'ready' ? page : null;
  const canRestart = address.cursor && !ready?.reset && previous.length === 0;
  const ratio = rowRatio(ready?.subjects ?? []);
  const locale = getLocale();
  return (
    <div className="min-w-0 space-y-3">
      {loaded && (
        <div className="flex flex-wrap gap-1" role="group" aria-label={m.library_rule_preview_title()}>
          {(['matches', 'added', 'removed'] as const).map((choice) => (
            <Button
              type="button"
              key={choice}
              size="sm"
              className="ui-control-sm"
              aria-pressed={mode === choice}
              variant={mode === choice ? 'default' : 'ghost'}
              onClick={() => {
                if (mode === choice) return;
                setPrevious([]);
                setPage(null);
                top.current?.scrollTo(0, 0);
                setAddress({ mode: choice });
              }}
            >
              {labels[choice]}
            </Button>
          ))}
        </div>
      )}
      <div
        ref={top}
        tabIndex={-1}
        role="region"
        aria-label={labels[mode]}
        className="max-h-[min(48dvh,26rem)] min-h-[min(40dvh,20rem)] min-w-0 space-y-3 overflow-y-auto overscroll-contain pe-1 focus-visible:outline-none"
      >
        {!page ? (
          <p role="status">{m.library_collection_preview_preparing()}</p>
        ) : !ready ? (
          <div className="space-y-2">
            <p role="status">
              {page.state === 'unsupported'
                ? m.library_rule_preview_unsupported()
                : page.state === 'preparing'
                  ? m.library_dynamic_preparing()
                  : page.state === 'denied'
                    ? m.library_rule_denied()
                    : m.library_rule_unavailable()}
            </p>
            {page.state !== 'unsupported' && page.state !== 'denied' && (
              <Button
                type="button"
                variant="outline"
                className="ui-control"
                onClick={() => {
                  setPage(null);
                  setAttempt((n) => n + 1);
                  top.current?.focus();
                }}
              >
                {m.library_follow_retry()}
              </Button>
            )}
          </div>
        ) : (
          <>
            {ready.reset && <p role="status">{m.library_rule_preview_restart()}</p>}
            {ready.subjects.length ? (
              <ul className="divide-y" aria-label={labels[mode]}>
                {ready.subjects.map((subject, index) => {
                  if (!subject)
                    return (
                      <li key={index} className="py-3 text-muted-foreground">
                        {m.library_subject_unavailable()}
                      </li>
                    );
                  const label = displayLibraryTitle(subject.label, locale).text;
                  return (
                    <li key={subject.id} className="flex min-w-0 items-center gap-3 py-2">
                      <SubjectCover subject={subject} ratio={ratio} size="xs" />
                      <a
                        className="flex min-w-0 flex-1 items-center justify-between gap-2 py-3 font-medium wrap-anywhere hover:text-primary"
                        href={subjectHref({ id: subject.id, label }, locale).href}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        <LibraryTitle label={subject.label} locale={locale} />
                        <ArrowUpRightIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                        <span className="sr-only"> {m.guide_new_tab()}</span>
                      </a>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p role="status">
                {ready.next || (address.cursor && !ready.reset)
                  ? m.library_dynamic_page_reader_empty()
                  : m.library_rule_preview_empty()}
              </p>
            )}
          </>
        )}
        {(canRestart || previous.length > 0 || ready?.next) && (
          <div className="flex flex-wrap items-center justify-between gap-2">
            {canRestart && (
              <Button type="button" variant="outline" className="ui-control" onClick={() => changePage({ mode }, [])}>
                {m.library_collections_first_page()}
              </Button>
            )}
            {previous.length > 0 && (
              <Button
                type="button"
                variant="outline"
                className="ui-control"
                onClick={() => changePage(previous.at(-1)!, previous.slice(0, -1))}
              >
                {m.library_collection_move_previous()}
              </Button>
            )}
            {ready?.next && (
              <Button
                type="button"
                variant="outline"
                className="ui-control ms-auto"
                onClick={() =>
                  changePage(
                    { mode, collectionId: ready.collectionId, cursor: ready.next! },
                    [...previous, ready.reset ? { mode } : address].slice(-8),
                  )
                }
              >
                {m.library_next_page()}
              </Button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
