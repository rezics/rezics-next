import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { Label } from '@rezics/ui/shadcn/label';
import { useId, useState } from 'react';
import { m } from '../../paraglide/messages.js';
import { discussionQueryLimit } from '../../threads/discussion-filter-values';
import { managedHref, managedQuery, type ManagedFilters } from './managed-address';

/** Search the committed selection. Editing a draft never changes the current page or its share link. */
export function ManagedSearch({
  path,
  filters,
  submit,
}: {
  path: string;
  filters: ManagedFilters;
  submit: (href: string, document: Document) => void;
}) {
  const id = useId();
  const { query, cursor, ...selection } = filters;
  const [draft, setDraft] = useState(query ?? '');
  const term = managedQuery(draft);
  const invalid = !term && (draft.trim() !== '' || /\p{Cc}/u.test(draft));
  const label = m.rcm_search();
  return (
    <form
      role="search"
      aria-label={label}
      className="min-w-0 space-y-1"
      onSubmit={(event) => {
        event.preventDefault();
        if (invalid) return;
        const href = managedHref(path, term ? { ...selection, query: term } : selection);
        submit(href, event.currentTarget.ownerDocument);
      }}
    >
      <Label htmlFor={id} className="wrap-anywhere">
        {label}
      </Label>
      <div className="flex min-w-0 items-center gap-2">
        <Input
          id={id}
          type="search"
          name="query"
          dir="auto"
          className="min-w-0 flex-1"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          maxLength={discussionQueryLimit}
          aria-invalid={invalid}
          aria-describedby={invalid ? id + '-error' : undefined}
          value={draft}
          onChange={(event) => setDraft(event.currentTarget.value)}
        />
        <Button type="submit" className="ui-control" disabled={invalid}>
          {m.search_submit()}
        </Button>
      </div>
      {invalid ? (
        <p id={id + '-error'} role="alert" className="text-sm text-destructive">
          {m.rcm_search_invalid()}
        </p>
      ) : null}
    </form>
  );
}
