import type { EditionVisit } from './edition-chapters';
import { SelectionBar } from '@rezics/ui/selection-bar';
import { Cover, type CoverSummary } from '@rezics/ui/cover';
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from '@rezics/ui/shadcn/dialog';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { SubjectListSlot } from '../../pages/subject-list-heading';
import { coverSrc } from '../../../media/cover-src';
import { useRouter } from '@tanstack/react-router';
import { rememberHistoryReturnTarget, restoreHistoryReturnFocus } from '../../../shell/history-return-focus';
import { citeComparedEditions } from '../cite/edition-visit';
import { browserSessionOwner } from '../../../session/browser-state';
import { Button } from '@rezics/ui/shadcn/button';
import {
  createContext,
  type Dispatch,
  type SetStateAction,
  type MouseEvent,
  type ReactNode,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react';
import { ArrowLeft, ChevronUp, ScanBarcode, X } from 'lucide-react';
import { m } from '../../../paraglide/messages.js';
import type { LiteraryRow } from './model';
import type { Locale } from '../../../paraglide/runtime.js';
import { comparisonLimit, type EditionPick } from './edition-filter-visit';
import { EditionIsbn } from './edition-isbn';
import { EditionComparison, ManageEditions, type Candidate, type EditionScope } from './edition-comparison';

type Verification = { id: string; pending: boolean };
export const EditionCommands = createContext<{
  verification: Verification | undefined;
  verify: Dispatch<SetStateAction<Verification | undefined>>;
  add(pick: EditionPick, opener: HTMLElement | null, cover?: CoverSummary): void;
  remove(id: string, opener: HTMLElement | null): void;
} | null>(null);

type EditionChoiceProps = EditionScope & {
  children: ReactNode;
  title: string;
  searchEditions: boolean;
  previews: [Map<string, CoverSummary>, Dispatch<SetStateAction<Map<string, CoverSummary>>>];
  picks: EditionPick[];
  setPicks(picks: EditionPick[]): void;
  remember(event?: MouseEvent, returnTo?: string): void;
  rows: readonly LiteraryRow[];
  notes: (row: LiteraryRow) => string[];
  returnToFor: (focus: string) => string;
  node: string;
};

type Panel = 'isbn' | 'manage' | 'replace' | 'compare';

export function EditionChoice({
  searchEditions,
  title,
  rows,
  notes,
  returnToFor,
  node,
  picks,
  previews: [covers, preview],
  setPicks,
  remember,
  children,
  ...scope
}: EditionChoiceProps) {
  const { locale, context, realm, work } = scope;
  const o = { locale: locale as Locale };
  const instance = useId();
  const router = useRouter({ warn: false });
  const [panel, show] = useState<Panel>();
  const [visit, setVisit] = useState<EditionVisit>();
  const [replacement, replace] = useState<EditionPick>();
  const [verification, verify] = useState<Verification>();
  const region = useRef<HTMLDivElement>(null);
  const manage = useRef<HTMLButtonElement>(null);
  const compare = useRef<HTMLButtonElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const lookup = useRef<HTMLButtonElement>(null);
  const candidates = new Map(rows.map((row) => [row.id, row]));
  function candidate(pick: EditionPick): Candidate {
    const row = candidates.get(pick.id);
    return { ...pick, source: row?.statement.id === pick.membership && row.type === pick.type ? row : undefined };
  }
  const chosen = picks.map(candidate);
  const owner = JSON.stringify([
    'edition-chapters',
    work,
    node,
    context?.id,
    realm,
    locale,
    scope.viewer,
    scope.digest,
    scope.reader.spoilerLevel,
    scope.reader.suitability,
    browserSessionOwner.getSnapshot().revision,
    rows.map((row) => [row.id, row.statement.id]),
  ]);
  useEffect(() => {
    if (!region.current || !router) return;
    restoreHistoryReturnFocus(router, 'book-directory', region.current, owner, (key) => {
      const previous = JSON.parse(key) as EditionVisit | { cite: true; editions: string[] };
      const ordered = previous.editions.flatMap((id) => {
        const retained = picks.find((pick) => pick.id === id);
        if (retained) return [retained];
        const row = candidates.get(id);
        return row
          ? [{ id, type: row.type, membership: row.statement.id, returnTo: returnToFor(node + ':' + row.statement.id) }]
          : [];
      });
      if (ordered.length !== previous.editions.length || ordered.length < 2 || ordered.length > comparisonLimit)
        return region.current ?? undefined;
      setPicks(ordered);
      if (!('cite' in previous)) setVisit(previous);
      show('compare');
      return undefined;
    });
  }, [router, owner]);
  const order = (row: Candidate) => chosen.findIndex((item) => item.id === row.id) + 1;
  function close() {
    show(undefined);
    replace(undefined);
    setVisit(undefined);
  }
  function add(pick: EditionPick, trigger: HTMLElement | null, cover?: CoverSummary) {
    verify(undefined);
    if (pick.id === work || picks.some((item) => item.id === pick.id)) return;
    preview((previous) => {
      const next = new Map([...previous].filter(([id]) => picks.some((chosen) => chosen.id === id)));
      if (cover && (!cover.withheld || scope.reader.suitability === 'show')) next.set(pick.id, cover);
      return next;
    });
    if (picks.length >= comparisonLimit) {
      opener.current = trigger;
      replace(pick);
      show('replace');
      return;
    }
    setPicks([...picks, pick]);
    if (panel === 'isbn' || panel === 'manage') close();
  }
  function remove(id: string, trigger: HTMLElement | null) {
    verify(undefined);
    setPicks(picks.filter((pick) => pick.id !== id));
    if (picks.length === 1) {
      close();
      trigger?.focus({ preventScroll: true });
    }
  }
  // The primary action's localized width and the browser scrollbar both reduce the space for picks.
  // Reserve four rem for the count and 2.75 rem per independently removable cover.
  const coverLayout =
    chosen.length === 1
      ? '@min-[6.75rem]/picks:flex'
      : chosen.length === 2
        ? '@min-[9.5rem]/picks:flex'
        : '@min-[12.25rem]/picks:flex';
  const canCompare = chosen.length >= 2;
  const selection = m.literary_edition_selection({ count: chosen.length, maximum: comparisonLimit }, o);
  const compareLabel = m.literary_reader_editions({}, o);
  const back = m.literary_edition_back_to_list({}, o);
  const picker = panel === 'manage' || panel === 'replace' || panel === 'isbn';
  return (
    <EditionCommands value={{ add, remove, verification, verify }}>
      <div ref={region} tabIndex={-1} data-slot="edition-list" className="min-w-0 scroll-mt-20">
        {searchEditions && !chosen.length && (
          <SubjectListSlot at="tools">
            <Button
              ref={lookup}
              type="button"
              variant="ghost"
              className="ui-control gap-2"
              onClick={() => {
                const disclosure = lookup.current?.closest('details');
                if (disclosure) disclosure.open = false;
                verify(undefined);
                opener.current = disclosure?.querySelector('summary') ?? lookup.current;
                show('isbn');
              }}
            >
              <ScanBarcode aria-hidden />
              {m.books_catalogue_isbn({}, o)}
            </Button>
          </SubjectListSlot>
        )}
        {children}
        {chosen.length > 0 && (
          <SelectionBar
            floating
            count={chosen.length}
            ariaLabel={compareLabel}
            cancelLabel={m.collection_workbench_clear_selection({}, o)}
            moreLabel={m.report_more({}, o)}
            actions={null}
            onCancel={() => {
              verify(undefined);
              preview(new Map());
              setPicks([]);
              close();
              region.current?.focus({ preventScroll: true });
            }}
            label={() => (
              <span className="flex min-w-0 items-center gap-0.5 max-md:@container/picks">
                <span className={`hidden shrink-0 md:flex ${coverLayout}`}>
                  {chosen.map(({ id, type, source }, index) => {
                    const cover = source?.cover ?? covers.get(id);
                    const name = m.literary_edition_remove_position({ number: index + 1 }, o);
                    return (
                      <button
                        key={id}
                        type="button"
                        aria-label={name}
                        title={name}
                        className="ui-touch-target relative flex size-11 items-center justify-center rounded-md outline-offset-1 hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring"
                        onClick={() => {
                          remove(id, region.current);
                          if (chosen.length > 1) manage.current?.focus({ preventScroll: true });
                        }}
                      >
                        {cover && (!cover.withheld || scope.reader.suitability === 'show') ? (
                          <Cover
                            subject={{ id, title: source?.label.text ?? title, types: [type] }}
                            size="xs"
                            cover={cover}
                            suitability={scope.reader.suitability}
                            src={coverSrc}
                            className="pointer-events-none max-w-5 rounded-sm"
                            decorative
                          />
                        ) : (
                          <span className="grid h-7 w-5 place-items-center rounded-sm bg-muted text-xs" aria-hidden>
                            {index + 1}
                          </span>
                        )}
                        <span className="absolute end-0 top-0.5 rounded-full border bg-background p-0.5">
                          <X className="size-2.5" aria-hidden />
                        </span>
                      </button>
                    );
                  })}
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  ref={manage}
                  aria-label={selection}
                  aria-haspopup="dialog"
                  className="ui-control max-w-full min-w-0 justify-start gap-1.5 rounded-md px-1 text-start whitespace-normal max-md:flex-1 max-md:@container/choice-count"
                  onClick={() => {
                    verify(undefined);
                    opener.current = manage.current;
                    show('manage');
                  }}
                >
                  <span className="hidden min-w-0 text-balance @min-[5.25rem]/choice-count:inline md:inline">
                    {selection}
                  </span>
                  <span className="whitespace-nowrap @min-[5.25rem]/choice-count:hidden md:hidden">
                    {chosen.length}/{comparisonLimit}
                  </span>
                  <ChevronUp aria-hidden />
                  {!canCompare && (
                    <span className="ms-2 hidden font-normal text-muted-foreground md:inline">
                      {m.literary_edition_pick_one_more({}, o)}
                    </span>
                  )}
                </Button>
              </span>
            )}
            primaryAction={
              <Button
                ref={compare}
                className="ui-control max-w-full rounded-md px-2.5 whitespace-normal"
                type="button"
                disabled={!canCompare}
                aria-haspopup="dialog"
                onClick={() => {
                  verify(undefined);
                  opener.current = compare.current;
                  show('compare');
                }}
              >
                {m.literary_edition_view_compare({}, o)}
              </Button>
            }
          />
        )}
      </div>
      <ResponsiveDialog
        open={picker}
        onOpenChange={(open) => {
          if (!open) close();
        }}
        title={
          panel === 'replace'
            ? m.literary_edition_replace({}, o)
            : panel === 'isbn'
              ? m.books_catalogue_isbn({}, o)
              : selection
        }
        description={title}
        closeLabel={back}
        finalFocus={() => (opener.current?.isConnected ? opener.current : (manage.current ?? region.current ?? false))}
      >
        {picker && (
          <div className="space-y-4">
            {panel !== 'isbn' && (
              <ManageEditions
                chosen={chosen}
                scope={scope}
                incoming={replacement && candidate(replacement)}
                update={(index) => {
                  if (replacement) {
                    setPicks(picks.map((pick, position) => (position === index ? replacement : pick)));
                    close();
                  } else remove(picks[index]!.id, null);
                }}
              />
            )}
            {searchEditions && !replacement && (
              <EditionIsbn
                scope={scope}
                picks={picks}
                keep={(edition) => {
                  const row = candidates.get(edition.id);
                  const returnTo = returnToFor(
                    row?.statement.id === edition.membership && row.type === edition.type
                      ? node + ':' + edition.membership
                      : '',
                  );
                  add({ ...edition, returnTo }, manage.current);
                }}
              />
            )}
          </div>
        )}
      </ResponsiveDialog>
      <Dialog
        open={panel === 'compare' && canCompare}
        onOpenChange={(open) => {
          if (!open) close();
        }}
      >
        <DialogContent
          initialFocus={!visit}
          showCloseButton
          className="flex h-dvh max-h-dvh min-w-0 max-w-full flex-col gap-0 rounded-none p-0 sm:h-auto sm:max-h-[90dvh] sm:max-w-[min(62rem,94vw)] sm:rounded-2xl"
          finalFocus={() => compare.current ?? region.current ?? false}
        >
          <div className="min-w-0 border-b p-4 pe-14">
            <DialogTitle className="text-lg font-semibold">{compareLabel}</DialogTitle>
            <DialogDescription className="mt-1 wrap-anywhere">{title}</DialogDescription>
          </div>
          <div
            data-slot="literary-edition-comparison"
            className="min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain p-3 sm:flex-auto sm:p-5"
          >
            {panel === 'compare' && canCompare && (
              <EditionComparison
                rows={chosen}
                cite={
                  router && searchEditions && scope.viewer === null
                    ? () => {
                        const editions = chosen.map(({ id }) => id);
                        rememberHistoryReturnTarget(
                          router,
                          'book-directory',
                          JSON.stringify({ cite: true, editions }),
                          owner,
                        );
                        remember();
                        citeComparedEditions(router, locale as Locale, editions);
                      }
                    : undefined
                }
                notes={notes}
                scope={scope}
                instance={instance}
                owner={owner}
                visit={visit}
                ordinal={order}
                remember={remember}
              />
            )}
          </div>
          <div className="flex justify-end border-t p-3 pb-[max(.75rem,env(safe-area-inset-bottom))]">
            <DialogClose render={<Button type="button" variant="secondary" className="ui-control w-full sm:w-auto" />}>
              <ArrowLeft aria-hidden className="rtl:rotate-180" />
              {back}
            </DialogClose>
          </div>
        </DialogContent>
      </Dialog>
    </EditionCommands>
  );
}
