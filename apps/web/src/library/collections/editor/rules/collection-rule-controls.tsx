import type { ReactNode } from 'react';
import { ArrowLeftIcon, RefreshCwIcon } from 'lucide-react';
import { personalToolLink } from '../../../personal-tool-return';
import { cn } from '@rezics/ui/utils';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { m } from '../../../../paraglide/messages.js';
import { getLocale } from '../../../../paraglide/runtime.js';
import { savedQueryRuleReturn } from '../../reader/saved-query-results';

export function CollectionRuleReturn({ id, resultsHref }: { id: string; resultsHref?: string | undefined }) {
  return (
    <a
      href={savedQueryRuleReturn(resultsHref, id, getLocale())}
      className={`${personalToolLink} text-muted-foreground hover:text-foreground`}
    >
      <ArrowLeftIcon className="size-4 shrink-0" aria-hidden="true" />
      {m.library_rule_members()}
    </a>
  );
}

/** A confirmed create leaves the new-rule address through an explicit saved-resource link. */
export function CollectionRuleControls({
  preview,
  creating,
  pending,
  conflict,
  uncertain = false,
  comparing = false,
  reading = false,
  hasFilter,
  savedId,
  resultsHref,
  navigateAfterSave = false,
  refresh,
}: {
  preview?: ReactNode;
  creating: boolean;
  pending: boolean;
  conflict: boolean;
  uncertain?: boolean;
  comparing?: boolean;
  reading?: boolean;
  hasFilter: boolean;
  savedId: string | null;
  resultsHref?: string | undefined;
  navigateAfterSave?: boolean;
  refresh(): void;
}) {
  const href = savedId ? savedQueryRuleReturn(resultsHref, savedId, getLocale(), true) : null;
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-2">
      {savedId && href && (
        <a className={cn(buttonVariants(), 'ui-control')} href={href}>
          {m.library_rule_members()}
        </a>
      )}
      {!savedId && (
        <Button type="submit" className="ui-control" aria-busy={pending} disabled={pending || conflict || !hasFilter}>
          {reading
            ? m.library_rule_results_loading()
            : pending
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
      {preview}
      {creating && savedId ? (
        <a
          className={cn(buttonVariants({ variant: 'link' }), 'ui-control')}
          href={`/${getLocale()}/collections/${encodeURIComponent(savedId)}/rule`}
        >
          {m.library_rule_edit()}
        </a>
      ) : !conflict && (!uncertain || comparing) && !savedId ? (
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="ui-control ms-auto"
          title={creating ? m.library_rule_refresh_choices() : m.library_collection_reload()}
          aria-label={creating ? m.library_rule_refresh_choices() : m.library_collection_reload()}
          disabled={pending}
          onClick={refresh}
        >
          <RefreshCwIcon aria-hidden="true" />
        </Button>
      ) : (
        <Button type="button" variant="outline" className="ui-control" disabled={pending} onClick={refresh}>
          {conflict
            ? m.library_rule_review_current_read()
            : creating
              ? m.library_rule_refresh_choices()
              : m.library_collection_reload()}
        </Button>
      )}
    </div>
  );
}
