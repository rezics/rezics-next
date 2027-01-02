import { VisitedPageNavigation } from '../search/visited-page-navigation';
import { cursorPageNavigation, type CursorPage } from '../search/visited-pages';
import { placementLabels } from './placement-labels';
import { NotebookClue, NotebookInformation, notebookChoices } from './notebook-identity';
import { knowledgeControl } from './workspace';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../paraglide/messages.js';
import type {
  KnowledgeBreadcrumb,
  KnowledgeOutlinePage,
  KnowledgeOutlinePlacement,
  KnowledgeOwnedNotebook,
  KnowledgeOwnedNotebooksPage,
} from './navigation.ts';

const controlClass = knowledgeControl;

function localeOptions(locale: string) {
  return { locale: locale as never };
}

function NavigationNotice({
  state,
  locale,
  retry,
}: {
  state: string;
  locale: string;
  retry?: (() => void) | undefined;
}) {
  const options = localeOptions(locale);
  const message =
    state === 'preparing' || state === 'unknown'
      ? m.knowledge_private_preparing({}, options)
      : state === 'denied'
        ? m.knowledge_private_denied({}, options)
        : state === 'not-found'
          ? m.knowledge_private_not_found({}, options)
          : state === 'stale'
            ? m.knowledge_private_structure_changed({}, options)
            : state === 'signed-out'
              ? m.knowledge_private_signed_out({}, options)
              : state === 'retired'
                ? m.knowledge_private_retired({}, options)
                : m.knowledge_private_unavailable({}, options);
  const isUnavailable = state === 'unavailable' || state === 'preparing';
  return (
    <section
      role={isUnavailable ? 'status' : 'alert'}
      className="min-w-0 space-y-4 border-t border-border pt-4 text-foreground"
      aria-live="polite"
    >
      <p className="min-w-0 break-words">{message}</p>
      {retry ? (
        <Button type="button" variant="outline" className={controlClass} onClick={retry}>
          {m.knowledge_private_retry({}, options)}
        </Button>
      ) : null}
    </section>
  );
}

function PageChoices({
  locale,
  section,
  next,
  busy,
  positions,
  onPage,
}: {
  locale: string;
  section: string;
  next: string | null;
  busy: boolean;
  positions: readonly CursorPage[];
  onPage: (pages: CursorPage[]) => void;
}) {
  if (busy) return <p role="status">{m.knowledge_private_preparing({}, localeOptions(locale))}</p>;
  return (
    <VisitedPageNavigation
      locale={locale}
      section={section}
      {...cursorPageNavigation(positions, next, (pages, trigger) => {
        trigger.closest('section')?.querySelector('h2')?.focus();
        onPage(pages);
      })}
    />
  );
}

export function KnowledgeOwnedNotebookList({
  locale,
  state,
  page,
  busy,
  selectedId,
  positions,
  onPage,
  onRetry,
  onSelect,
}: {
  locale: string;
  state: string;
  page: KnowledgeOwnedNotebooksPage | null;
  busy: boolean;
  selectedId: string | null;
  positions: readonly CursorPage[];
  onPage: (pages: CursorPage[]) => void;
  onRetry: () => void;
  onSelect: (row: KnowledgeOwnedNotebook, detail?: string) => void;
}) {
  const options = localeOptions(locale);
  const opened = state === 'ready' && !!page;
  const failed = !['idle', 'preparing', 'ready'].includes(state);
  return (
    <section className="min-w-0 space-y-4" aria-labelledby="knowledge-private-notebooks">
      <h2 tabIndex={-1} id="knowledge-private-notebooks" className="text-lg font-semibold">
        {m.knowledge_private_choose_notebook({}, options)}
      </h2>
      {failed ? (
        <NavigationNotice state={state} locale={locale} retry={state !== 'preparing' ? onRetry : undefined} />
      ) : null}
      {opened && page.notebooks.length === 0 ? (
        <p role="status" className="break-words text-sm text-muted-foreground">
          {m.knowledge_private_notebooks_empty({}, options)}
        </p>
      ) : null}
      {opened ? (
        <ul className="min-w-0 space-y-3">
          {notebookChoices(page.notebooks, locale).map((choice) => {
            const { row, detail } = choice;
            const selected = selectedId === row.notebookId;
            return (
              <li
                key={row.notebookId}
                className="flex min-w-0 flex-col gap-3 border-t border-border pt-3 sm:flex-row sm:items-start sm:justify-between"
              >
                <div className="flex min-w-0 items-center gap-2">
                  <div id={`notebook-${row.notebookId}`} className="min-w-0 space-y-1">
                    <p className="min-w-0 wrap-anywhere font-medium" dir="auto">
                      {row.title}
                    </p>
                    <NotebookClue choice={choice} locale={locale} />
                  </div>
                  <NotebookInformation notebookId={row.notebookId} choice={choice} locale={locale} />
                </div>
                <Button
                  type="button"
                  variant={selected ? 'default' : 'outline'}
                  className={controlClass}
                  aria-pressed={selected}
                  disabled={busy}
                  aria-describedby={`notebook-${row.notebookId}`}
                  onClick={() => onSelect(row, detail || undefined)}
                >
                  {selected
                    ? m.knowledge_private_selected_notebook({}, options)
                    : m.knowledge_private_select_notebook({}, options)}
                </Button>
              </li>
            );
          })}
        </ul>
      ) : null}
      {!failed && (
        <PageChoices
          locale={locale}
          section={m.knowledge_private_choose_notebook({}, options)}
          next={page?.next ?? null}
          busy={busy}
          positions={positions}
          onPage={onPage}
        />
      )}
    </section>
  );
}

export function KnowledgeVisitedTrail({ locale, trail }: { locale: string; trail: readonly KnowledgeBreadcrumb[] }) {
  const options = localeOptions(locale);
  return (
    <nav aria-label={m.knowledge_private_breadcrumb({}, options)} className="min-w-0">
      <ol className="flex min-w-0 flex-wrap gap-2 text-sm">
        <li className="min-w-0 break-words text-muted-foreground">
          {m.knowledge_private_destination_root({}, options)}
        </li>
        {trail.map((crumb) => (
          <li key={crumb.placementId} className="min-w-0 break-words">
            <span aria-hidden="true" className="pr-2 text-muted-foreground">
              /
            </span>
            {crumb.title}
          </li>
        ))}
      </ol>
    </nav>
  );
}

export function KnowledgeOutlineList({
  locale,
  state,
  page,
  busy,
  trail,
  positions,
  onPage,
  onRetry,
  onOpenParent,
  onReturn,
  onPlaceHere,
}: {
  locale: string;
  state: string;
  page: KnowledgeOutlinePage | null;
  busy: boolean;
  trail: readonly KnowledgeBreadcrumb[];
  positions: readonly CursorPage[];
  onPage: (pages: CursorPage[]) => void;
  onRetry: () => void;
  onOpenParent: (placement: KnowledgeOutlinePlacement) => void;
  onReturn: () => void;
  onPlaceHere: () => void;
}) {
  const options = localeOptions(locale);
  const opened = state === 'ready' && !!page;
  const failed = !['idle', 'preparing', 'ready'].includes(state);
  const label = placementLabels(page?.placements ?? []);
  return (
    <section className="min-w-0 space-y-4" aria-labelledby="knowledge-private-outline">
      <h2 tabIndex={-1} id="knowledge-private-outline" className="text-lg font-semibold">
        {m.knowledge_private_destination({}, options)}
      </h2>
      <KnowledgeVisitedTrail locale={locale} trail={trail} />
      {trail.length > 0 ? (
        <Button type="button" variant="outline" className={controlClass} disabled={busy} onClick={onReturn}>
          {m.knowledge_private_return_destination({}, options)}
        </Button>
      ) : null}
      {failed ? (
        <NavigationNotice state={state} locale={locale} retry={state !== 'preparing' ? onRetry : undefined} />
      ) : null}
      {opened && page.placements.length === 0 ? (
        <p role="status" className="break-words text-sm text-muted-foreground">
          {m.knowledge_private_outline_empty({}, options)}
        </p>
      ) : null}
      {opened ? (
        <ul className="min-w-0 space-y-3">
          {page.placements.map((row) => (
            <li
              key={row.placementId}
              className="flex min-w-0 flex-col gap-3 border-t border-border pt-3 sm:flex-row sm:items-start sm:justify-between"
            >
              <p id={`parent-${row.placementId}`} className="min-w-0 break-words font-medium">
                {label(row)}
              </p>
              <Button
                type="button"
                variant="outline"
                className={controlClass}
                disabled={busy}
                aria-describedby={`parent-${row.placementId}`}
                onClick={() => onOpenParent(row)}
              >
                {m.knowledge_private_open_parent({}, options)}
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
      <div className="flex min-w-0 flex-wrap gap-3">
        {!failed && (
          <PageChoices
            locale={locale}
            section={m.knowledge_private_destination({}, options)}
            next={page?.next ?? null}
            busy={busy}
            positions={positions}
            onPage={onPage}
          />
        )}
        {opened ? (
          <Button type="button" className={controlClass} disabled={busy} onClick={onPlaceHere}>
            {m.knowledge_private_place_here({}, options)}
          </Button>
        ) : null}
      </div>
    </section>
  );
}
