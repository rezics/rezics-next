import { Button } from '@rezics/ui/shadcn/button';
import { useId, useState } from 'react';
import { m } from '../paraglide/messages.js';
import type { ShelfWorkContext } from './shelf-work-context/context';

type Item = Readonly<{ subjectId: string; title: string }>;

function titleFor({ subjectId, title }: Item) {
  return title.trim() && title !== subjectId ? title : m.subject_value_unlabelled();
}

export function useSelectionIdentity(items: readonly Item[]) {
  const id = useId();
  const [expanded, setExpanded] = useState(false);
  // Resolve ambiguity across review pages and outcome groups, including equivalent rendered names.
  const key = (title: string) => title.normalize().trim().replace(/\s+/gu, ' ').toLowerCase();
  const seen = new Set<string>();
  const alwaysIdentify = new Set([m.library_subject_unavailable(), m.subject_value_unlabelled()].map(key));
  for (const item of items) {
    const name = key(titleFor(item));
    if (seen.has(name)) alwaysIdentify.add(name);
    seen.add(name);
  }
  const showId = (item: Item) => expanded || alwaysIdentify.has(key(titleFor(item)));
  const toggle = items.some((item) => !alwaysIdentify.has(key(titleFor(item)))) ? (
    <Button
      type="button"
      variant="link"
      size="sm"
      aria-controls={id}
      aria-expanded={expanded}
      className="ui-control-sm ms-auto px-0 text-sm underline underline-offset-4"
      onClick={() => setExpanded((value) => !value)}
    >
      {expanded ? m.library_selection_hide_ids() : m.library_selection_show_ids()}
    </Button>
  ) : null;
  return { id, toggle, titleFor, showId };
}

export function SelectionIdentityFacts({ context }: { context: ShelfWorkContext | null | undefined }) {
  if (!context?.facts.length) return null;
  return (
    <div className="mt-1 flex flex-wrap gap-x-3 text-xs wrap-anywhere text-muted-foreground">
      {context.facts.slice(0, 2).map((fact, index) => (
        <span key={index}>
          <span lang={fact.roleLang}>{fact.role}</span>
          {' · '}
          <bdi lang={fact.lang}>{fact.text}</bdi>
        </span>
      ))}
    </div>
  );
}
