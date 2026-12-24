import { cn } from '@rezics/ui/utils';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { savedQueryRuleReturn } from './saved-query-results';

/** A confirmed create leaves the new-rule address through an explicit saved-resource link. */
export function CollectionRuleControls({
  creating,
  pending,
  conflict,
  uncertain = false,
  hasFilter,
  savedId,
  collectionId,
  resultsHref,
  navigateAfterSave = false,
  refresh,
}: {
  creating: boolean;
  pending: boolean;
  conflict: boolean;
  uncertain?: boolean;
  hasFilter: boolean;
  savedId: string | null;
  collectionId: string | null;
  resultsHref?: string | undefined;
  navigateAfterSave?: boolean;
  refresh(): void;
}) {
  const id = savedId ?? collectionId;
  const href = id ? savedQueryRuleReturn(resultsHref, id, getLocale(), !!savedId) : null;
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-2">
      {savedId && href && (
        <a className={cn(buttonVariants(), 'ui-control')} href={href}>
          {m.library_rule_members()}
        </a>
      )}
      {!savedId && (
        <Button type="submit" className="ui-control" aria-busy={pending} disabled={pending || conflict || !hasFilter}>
          {pending
            ? m.library_collection_save_pending()
            : uncertain
              ? creating
                ? m.library_rule_retry_create_original()
                : m.library_rule_retry_save_original()
              : creating
                ? navigateAfterSave
                  ? m.library_rule_create_and_view_results()
                  : m.library_collection_create()
                : navigateAfterSave
                  ? m.library_rule_save_and_view_results()
                  : m.library_collection_save()}
        </Button>
      )}
      {creating && savedId ? (
        <a
          className={cn(buttonVariants({ variant: 'link' }), 'ui-control')}
          href={`/${getLocale()}/collections/${encodeURIComponent(id!)}/rule`}
        >
          {m.library_rule_edit()}
        </a>
      ) : (
        <Button type="button" variant="outline" className="ui-control" disabled={pending} onClick={refresh}>
          {conflict
            ? m.library_rule_review_current_read()
            : creating
              ? m.library_rule_refresh_choices()
              : m.library_collection_reload()}
        </Button>
      )}
      {!savedId && href && (
        <a className={cn(buttonVariants({ variant: 'link' }), 'ui-control')} href={href}>
          {m.library_rule_members()}
        </a>
      )}
    </div>
  );
}
