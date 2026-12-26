import { placementLabels } from './placement-labels';
import { NotebookInformation, notebookChoices } from './notebook-identity';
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

function Continuation({
  locale,
  next,
  busy,
  onMore,
}: {
  locale: string;
  next: string | null;
  busy: boolean;
  onMore: () => void;
}) {
  const options = localeOptions(locale);
  if (busy && !next) return <p role="status">{m.knowledge_private_preparing({}, options)}</p>;
  if (!next) return null;
  return (
    <Button type="button" variant="outline" className={controlClass} disabled={busy} onClick={onMore}>
      {busy ? m.knowledge_private_preparing({}, options) : m.knowledge_private_more({}, options)}
    </Button>
  );
}

export function KnowledgeOwnedNotebookList({
  locale,
  state,
  page,
  busy,
  selectedId,
  onMore,
  onRetry,
  onSelect,
}: {
  locale: string;
  state: string;
  page: KnowledgeOwnedNotebooksPage | null;
  busy: boolean;
  selectedId: string | null;
  onMore: () => void;
  onRetry: () => void;
  onSelect: (row: KnowledgeOwnedNotebook, detail?: string) => void;
}) {
  const options = localeOptions(locale);
  const opened = state === 'ready' && !!page;
  const failed = !['idle', 'preparing', 'ready'].includes(state);
  return (
    <section className="min-w-0 space-y-4" aria-labelledby="knowledge-private-notebooks">
      <h2 id="knowledge-private-notebooks" className="text-lg font-semibold">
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
          {notebookChoices(page.notebooks, locale).map(({ row, date, reference, repeated }) => {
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
                    <p className="text-sm text-muted-foreground">
                      {m.knowledge_organization_notebook_created({}, options)} ·{' '}
                      <time dateTime={row.createdAt}>{date}</time>
                      {reference ? (
                        <>
                          {' '}
                          · <bdi>{reference}</bdi>
                        </>
                      ) : null}
                    </p>
                  </div>
                  <NotebookInformation notebookId={row.notebookId} locale={locale} />
                </div>
                <Button
                  type="button"
                  variant={selected ? 'default' : 'outline'}
                  className={controlClass}
                  aria-pressed={selected}
                  disabled={busy}
                  aria-describedby={`notebook-${row.notebookId}`}
                  onClick={() => onSelect(row, repeated ? [date, reference].filter(Boolean).join(' · ') : undefined)}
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
      <Continuation locale={locale} next={failed ? null : (page?.next ?? null)} busy={busy} onMore={onMore} />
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
  onMore,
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
  onMore: () => void;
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
      <h2 id="knowledge-private-outline" className="text-lg font-semibold">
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
        <Continuation locale={locale} next={failed ? null : (page?.next ?? null)} busy={busy} onMore={onMore} />
        {opened ? (
          <Button type="button" className={controlClass} disabled={busy} onClick={onPlaceHere}>
            {m.knowledge_private_place_here({}, options)}
          </Button>
        ) : null}
      </div>
    </section>
  );
}
